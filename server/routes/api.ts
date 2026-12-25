import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type {
  Category,
  Court,
  DashboardSummary,
  DrawRecord,
  Match,
  Organization,
  Referee,
  RoleType,
  Team,
  Tournament,
  Venue,
} from '../../src/types/volley.ts';
import {
  applyWinnerProgression,
  computePoolStandings,
  computeQualificationPreview,
  detectScheduleConflicts,
  generateKnockoutBracket,
  generateRoundRobinPairs,
  runDrawingEngine,
  scheduleFixtures,
  validateVolleyballScore,
} from '../engines/competitionEngine.ts';
import {
  db,
  generateSessionToken,
  hashPassword,
  hasPermission,
  verifyPassword,
  type PermissionAction,
  type PermissionModule,
  type StoredUser,
  type UserSession,
} from '../store/db.ts';
import { DEFAULT_FIVB_BO3_RULES, DEFAULT_FIVB_BO5_RULES } from '../store/seedData.ts';

interface AuthContext {
  user: StoredUser;
  session: UserSession;
  orgId: string;
  role: RoleType;
}

interface AuthedRequest extends Request {
  auth?: AuthContext;
}

export const apiRouter = express.Router();

// Simple in-memory rate limiter for auth endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxReqs: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'local'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxReqs) {
      return res.status(429).json({ error: 'Terlalu banyak permintaan. Coba lagi sebentar lagi.' });
    }
    bucket.count++;
    next();
  };
}

// ---------------------------------------------------------------------------
// Auth & RBAC Middleware
// ---------------------------------------------------------------------------
function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Autentikasi diperlukan (Bearer token tidak ditemukan).' });
  }
  const token = authHeader.slice(7).trim();
  const session = db.data.sessions.find((s) => s.token === token);
  if (!session) {
    return res.status(401).json({ error: 'Sesi tidak valid atau telah dicabut. Silakan login kembali.' });
  }
  const user = db.data.users.find((u) => u.id === session.userId);
  if (!user) {
    return res.status(401).json({ error: 'Akun pengguna tidak ditemukan.' });
  }

  // Check active organization membership
  const requestedOrg = (req.headers['x-organization-id'] as string | undefined) || session.activeOrganizationId;
  const membership = db.data.organizationMembers.find(
    (m) => m.organizationId === requestedOrg && m.userId === user.id
  );
  if (!membership && user.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Akses ditolak: Anda bukan anggota organisasi ini.' });
  }

  session.lastActiveAt = new Date().toISOString();
  const effectiveRole: RoleType =
    session.effectiveRole || membership?.role || user.role;

  req.auth = {
    user,
    session,
    orgId: requestedOrg,
    role: effectiveRole,
  };
  next();
}

function requirePermission(module: PermissionModule, action: PermissionAction) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return res.status(401).json({ error: 'Autentikasi diperlukan.' });
    }
    if (!hasPermission(req.auth.role, module, action)) {
      return res.status(403).json({
        error: `Izin tidak mencukupi: peran ${req.auth.role} tidak memiliki akses ${action} pada modul ${module}.`,
      });
    }
    next();
  };
}

function assertTournamentInOrg(tournamentId: string, orgId: string): Tournament | null {
  const t = db.data.tournaments.find((x) => x.id === tournamentId);
  if (!t || t.organizationId !== orgId) return null;
  return t;
}

function assertCategoryInOrg(categoryId: string, orgId: string): { category: Category; tournament: Tournament } | null {
  const category = db.data.categories.find((c) => c.id === categoryId);
  if (!category) return null;
  const tournament = assertTournamentInOrg(category.tournamentId, orgId);
  if (!tournament) return null;
  return { category, tournament };
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || `turnamen-${Date.now()}`;
}

function getLatestDrawForCategory(categoryId: string): DrawRecord | undefined {
  const draws = db.data.draws
    .filter((d) => d.categoryId === categoryId)
    .sort((a, b) => b.version - a.version);
  return draws[0];
}

// ===========================================================================
// MODULE 01 — AUTHENTICATION & SESSIONS
// ===========================================================================
apiRouter.post('/auth/demo-session', rateLimit(60, 60_000), (req, res) => {
  // Issues a real server-verified Bearer token for the seeded ARDEV Sports owner workspace
  const owner = db.data.users.find((u) => u.id === 'usr-owner-01') ?? db.data.users[0];
  if (!owner) {
    return res.status(500).json({ error: 'Seed user tidak tersedia.' });
  }
  const org = db.data.organizations[0];
  const token = generateSessionToken();
  const session: UserSession = {
    token,
    userId: owner.id,
    activeOrganizationId: org.id,
    createdAt: new Date().toISOString(),
    lastActiveAt: new Date().toISOString(),
    userAgent: String(req.headers['user-agent'] || 'Web Browser').slice(0, 120),
  };
  db.data.sessions.push(session);
  db.save();

  const orgs = getUserOrganizations(owner);
  res.json({
    token,
    user: db.sanitizeUser(owner),
    activeOrganizationId: org.id,
    activeRole: 'ORG_OWNER' as RoleType,
    organizations: orgs,
  });
});

function getUserOrganizations(user: StoredUser): Array<Organization & { memberRole: RoleType }> {
  if (user.role === 'SUPER_ADMIN') {
    return db.data.organizations.map((o) => ({ ...o, memberRole: 'SUPER_ADMIN' as RoleType }));
  }
  const memberships = db.data.organizationMembers.filter((m) => m.userId === user.id);
  return memberships
    .map((m) => {
      const org = db.data.organizations.find((o) => o.id === m.organizationId);
      if (!org) return null;
      return { ...org, memberRole: m.role };
    })
    .filter((x): x is Organization & { memberRole: RoleType } => x !== null);
}

const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(6).max(128),
  organizationName: z.string().min(2).max(120),
  phone: z.string().max(30).optional().default(''),
});

apiRouter.post('/auth/register', rateLimit(20, 60_000), (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Data registrasi tidak valid.', details: parsed.error.flatten() });
  }
  const { name, email, password, organizationName, phone } = parsed.data;
  const normalizedEmail = email.trim().toLowerCase();
  if (db.data.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    return res.status(409).json({ error: 'Email sudah terdaftar.' });
  }

  const now = new Date().toISOString();
  const { hash, salt } = hashPassword(password);
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'AV';

  const newUser: StoredUser = {
    id: crypto.randomUUID(),
    name: name.trim(),
    email: normalizedEmail,
    phone,
    role: 'ORG_OWNER',
    avatarInitials: initials,
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: now,
  };

  const newOrg: Organization = {
    id: crypto.randomUUID(),
    name: organizationName.trim(),
    shortName: organizationName.trim().slice(0, 18),
    address: 'Indonesia',
    phone,
    email: normalizedEmail,
    website: '',
    description: 'Organisasi penyelenggara turnamen bola voli.',
    socialMedia: '',
    ownerId: newUser.id,
    createdAt: now,
  };

  db.data.users.push(newUser);
  db.data.organizations.push(newOrg);
  db.data.organizationMembers.push({
    id: crypto.randomUUID(),
    organizationId: newOrg.id,
    userId: newUser.id,
    userName: newUser.name,
    userEmail: newUser.email,
    role: 'ORG_OWNER',
    joinedAt: now,
  });

  // Add a default venue & court for immediate readiness
  const venueId = crypto.randomUUID();
  db.data.venues.push({
    id: venueId,
    organizationId: newOrg.id,
    name: 'GOR Utama',
    address: 'Jl. Olahraga No. 1',
    city: 'Indonesia',
  });
  db.data.courts.push(
    { id: crypto.randomUUID(), venueId, organizationId: newOrg.id, name: 'Lapangan 1', surface: 'Indoor Vinyl', available: true, openTime: '08:00', closeTime: '21:00' },
    { id: crypto.randomUUID(), venueId, organizationId: newOrg.id, name: 'Lapangan 2', surface: 'Indoor Vinyl', available: true, openTime: '08:00', closeTime: '21:00' }
  );

  const token = generateSessionToken();
  db.data.sessions.push({
    token,
    userId: newUser.id,
    activeOrganizationId: newOrg.id,
    createdAt: now,
    lastActiveAt: now,
    userAgent: String(req.headers['user-agent'] || 'Web Browser').slice(0, 120),
  });

  db.addAuditLog({
    organizationId: newOrg.id,
    userId: newUser.id,
    userName: newUser.name,
    role: 'ORG_OWNER',
    action: 'ORG_REGISTERED',
    entityType: 'Organization',
    entityId: newOrg.id,
    details: `Mendaftarkan organisasi baru "${newOrg.name}".`,
  });
  db.save();

  res.status(201).json({
    token,
    user: db.sanitizeUser(newUser),
    activeOrganizationId: newOrg.id,
    activeRole: 'ORG_OWNER' as RoleType,
    organizations: getUserOrganizations(newUser),
  });
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

apiRouter.post('/auth/login', rateLimit(25, 60_000), (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
  }
  const email = parsed.data.email.trim().toLowerCase();
  const user = db.data.users.find((u) => u.email.toLowerCase() === email);
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash, user.passwordSalt)) {
    return res.status(401).json({ error: 'Email atau kata sandi salah.' });
  }

  const orgs = getUserOrganizations(user);
  if (orgs.length === 0) {
    return res.status(403).json({ error: 'Akun belum terhubung dengan organisasi mana pun.' });
  }

  const token = generateSessionToken();
  const now = new Date().toISOString();
  db.data.sessions.push({
    token,
    userId: user.id,
    activeOrganizationId: orgs[0].id,
    createdAt: now,
    lastActiveAt: now,
    userAgent: String(req.headers['user-agent'] || 'Web Browser').slice(0, 120),
  });
  db.save();

  res.json({
    token,
    user: db.sanitizeUser(user),
    activeOrganizationId: orgs[0].id,
    activeRole: orgs[0].memberRole,
    organizations: orgs,
  });
});

apiRouter.post('/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  const token = req.auth!.session.token;
  db.data.sessions = db.data.sessions.filter((s) => s.token !== token);
  db.save();
  res.json({ ok: true });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const { user, orgId, role } = req.auth!;
  res.json({
    user: db.sanitizeUser(user),
    activeOrganizationId: orgId,
    activeRole: role,
    organizations: getUserOrganizations(user),
  });
});

apiRouter.post('/auth/switch-org', requireAuth, (req: AuthedRequest, res) => {
  const orgId = z.string().min(1).safeParse(req.body?.organizationId);
  if (!orgId.success) return res.status(400).json({ error: 'ID organisasi tidak valid.' });

  const { user, session } = req.auth!;
  const membership = db.data.organizationMembers.find(
    (m) => m.organizationId === orgId.data && m.userId === user.id
  );
  if (!membership && user.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Anda tidak memiliki akses ke organisasi tersebut.' });
  }
  session.activeOrganizationId = orgId.data;
  session.effectiveRole = undefined;
  db.save();
  res.json({
    activeOrganizationId: orgId.data,
    activeRole: membership?.role ?? user.role,
  });
});

apiRouter.post('/auth/simulate-role', requireAuth, (req: AuthedRequest, res) => {
  const roleParsed = z
    .enum(['SUPER_ADMIN', 'ORG_OWNER', 'TOURNAMENT_ADMIN', 'TOURNAMENT_OPERATOR', 'SCORE_OPERATOR', 'REFEREE'])
    .safeParse(req.body?.role);
  if (!roleParsed.success) return res.status(400).json({ error: 'Role tidak valid.' });

  const { user, session } = req.auth!;
  if (user.role !== 'ORG_OWNER' && user.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Hanya Organization Owner / Super Admin yang dapat menguji peran.' });
  }
  session.effectiveRole = roleParsed.data;
  db.save();
  res.json({ activeRole: roleParsed.data });
});

apiRouter.put('/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(100),
    phone: z.string().max(30).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Profil tidak valid.' });

  const { user } = req.auth!;
  user.name = parsed.data.name.trim();
  if (parsed.data.phone !== undefined) user.phone = parsed.data.phone.trim();
  db.data.organizationMembers
    .filter((m) => m.userId === user.id)
    .forEach((m) => (m.userName = user.name));
  db.save();
  res.json({ user: db.sanitizeUser(user) });
});

apiRouter.post('/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
  const schema = z.object({
    newPassword: z.string().min(6).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter.' });

  const { user, orgId, role } = req.auth!;
  const { hash, salt } = hashPassword(parsed.data.newPassword);
  user.passwordHash = hash;
  user.passwordSalt = salt;
  db.addAuditLog({
    organizationId: orgId,
    userId: user.id,
    userName: user.name,
    role,
    action: 'PASSWORD_CHANGED',
    entityType: 'User',
    entityId: user.id,
    details: 'Memperbarui kata sandi akun.',
  });
  db.save();
  res.json({ ok: true });
});

apiRouter.get('/auth/sessions', requireAuth, (req: AuthedRequest, res) => {
  const { user, session } = req.auth!;
  const list = db.data.sessions
    .filter((s) => s.userId === user.id)
    .map((s) => ({
      id: s.token.slice(0, 12),
      isCurrent: s.token === session.token,
      createdAt: s.createdAt,
      lastActiveAt: s.lastActiveAt,
      userAgent: s.userAgent,
    }));
  res.json({ sessions: list });
});

apiRouter.delete('/auth/sessions/:prefix', requireAuth, (req: AuthedRequest, res) => {
  const { user } = req.auth!;
  const prefix = req.params.prefix;
  db.data.sessions = db.data.sessions.filter(
    (s) => !(s.userId === user.id && s.token.startsWith(prefix))
  );
  db.save();
  res.json({ ok: true });
});

// ===========================================================================
// DASHBOARD SUMMARY (PRD Bab 9)
// ===========================================================================
apiRouter.get('/dashboard', requireAuth, (req: AuthedRequest, res) => {
  const { orgId, user } = req.auth!;
  const orgTournaments = db.data.tournaments.filter((t) => t.organizationId === orgId);
  const tIds = new Set(orgTournaments.map((t) => t.id));
  const orgCategories = db.data.categories.filter((c) => tIds.has(c.tournamentId));
  const orgTeams = db.data.teams.filter((tm) => tIds.has(tm.tournamentId));
  const orgMatches = db.data.matches.filter((m) => tIds.has(m.tournamentId));
  const teamMap = new Map(orgTeams.map((t) => [t.id, t]));
  const catMap = new Map(orgCategories.map((c) => [c.id, c]));
  const tournMap = new Map(orgTournaments.map((t) => [t.id, t]));

  const completedMatches = orgMatches.filter(
    (m) => m.status === 'APPROVED' || m.status === 'COMPLETED' || m.status === 'WALKOVER'
  );
  const liveMatches = orgMatches.filter((m) => m.status === 'LIVE');
  const upcomingMatches = orgMatches.filter((m) => m.status === 'SCHEDULED' || m.status === 'READY');

  const todayStr = new Date().toISOString().slice(0, 10);
  let todayMatches = orgMatches
    .filter((m) => m.date === todayStr || m.status === 'LIVE' || m.status === 'READY' || m.status === 'COMPLETED')
    .sort((a, b) => {
      const rankStatus = (s: Match['status']) =>
        s === 'LIVE' ? 0 : s === 'COMPLETED' ? 1 : s === 'READY' ? 2 : s === 'SCHEDULED' ? 3 : 4;
      const diff = rankStatus(a.status) - rankStatus(b.status);
      if (diff !== 0) return diff;
      return a.startTime.localeCompare(b.startTime);
    })
    .slice(0, 10)
    .map((m) => ({
      ...m,
      categoryName: catMap.get(m.categoryId)?.name ?? '-',
      tournamentName: tournMap.get(m.tournamentId)?.name ?? '-',
      teamAName: (m.teamAId && teamMap.get(m.teamAId)?.name) || m.teamALabel || 'TBD',
      teamBName: (m.teamBId && teamMap.get(m.teamBId)?.name) || m.teamBLabel || 'TBD',
    }));

  if (todayMatches.length === 0) {
    todayMatches = orgMatches.slice(0, 8).map((m) => ({
      ...m,
      categoryName: catMap.get(m.categoryId)?.name ?? '-',
      tournamentName: tournMap.get(m.tournamentId)?.name ?? '-',
      teamAName: (m.teamAId && teamMap.get(m.teamAId)?.name) || m.teamALabel || 'TBD',
      teamBName: (m.teamBId && teamMap.get(m.teamBId)?.name) || m.teamBLabel || 'TBD',
    }));
  }

  const summary: DashboardSummary = {
    totalOrganizations: getUserOrganizations(user).length,
    totalTournaments: orgTournaments.length,
    activeTournaments: orgTournaments.filter((t) =>
      ['REGISTRATION_OPEN', 'PREPARATION', 'READY', 'ONGOING'].includes(t.status)
    ).length,
    totalTeams: orgTeams.length,
    totalMatches: orgMatches.length,
    completedMatches: completedMatches.length,
    liveMatches: liveMatches.length,
    upcomingMatches: upcomingMatches.length,
    tournamentOverviews: orgTournaments.map((t) => {
      const cats = orgCategories.filter((c) => c.tournamentId === t.id);
      const tms = orgTeams.filter((tm) => tm.tournamentId === t.id);
      const ms = orgMatches.filter((m) => m.tournamentId === t.id);
      const done = ms.filter((m) => m.status === 'APPROVED' || m.status === 'WALKOVER').length;
      return {
        id: t.id,
        name: t.name,
        slug: t.slug,
        status: t.status,
        location: t.location,
        startDate: t.startDate,
        endDate: t.endDate,
        categoriesCount: cats.length,
        teamsCount: tms.length,
        totalMatches: ms.length,
        completedMatches: done,
        completionPct: ms.length > 0 ? Math.round((done / ms.length) * 100) : 0,
      };
    }),
    todayMatches,
    recentActivities: db.data.auditLogs.filter((l) => l.organizationId === orgId).slice(0, 12),
  };

  res.json(summary);
});

// ===========================================================================
// MODULE 02 — ORGANIZATIONS & MEMBERS
// ===========================================================================
apiRouter.get('/organizations', requireAuth, (req: AuthedRequest, res) => {
  res.json({ organizations: getUserOrganizations(req.auth!.user) });
});

apiRouter.post('/organizations', requireAuth, requirePermission('organizations', 'full'), (req: AuthedRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(120),
    shortName: z.string().min(2).max(30).optional(),
    address: z.string().max(250).optional().default(''),
    phone: z.string().max(30).optional().default(''),
    email: z.string().email().optional().or(z.literal('')).default(''),
    website: z.string().max(200).optional().default(''),
    description: z.string().max(500).optional().default(''),
    socialMedia: z.string().max(100).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Data organisasi tidak valid.' });

  const now = new Date().toISOString();
  const org: Organization = {
    id: crypto.randomUUID(),
    name: parsed.data.name.trim(),
    shortName: (parsed.data.shortName || parsed.data.name).trim().slice(0, 24),
    address: parsed.data.address,
    phone: parsed.data.phone,
    email: parsed.data.email,
    website: parsed.data.website,
    description: parsed.data.description,
    socialMedia: parsed.data.socialMedia,
    ownerId: req.auth!.user.id,
    createdAt: now,
  };
  db.data.organizations.push(org);
  db.data.organizationMembers.push({
    id: crypto.randomUUID(),
    organizationId: org.id,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    userEmail: req.auth!.user.email,
    role: 'ORG_OWNER',
    joinedAt: now,
  });
  db.addAuditLog({
    organizationId: org.id,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'ORG_CREATED',
    entityType: 'Organization',
    entityId: org.id,
    details: `Membuat organisasi "${org.name}".`,
  });
  db.save();
  res.status(201).json({ organization: org });
});

apiRouter.put('/organizations/:id', requireAuth, requirePermission('organizations', 'full'), (req: AuthedRequest, res) => {
  if (req.params.id !== req.auth!.orgId && req.auth!.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Akses ditolak untuk mengubah organisasi lain.' });
  }
  const org = db.data.organizations.find((o) => o.id === req.params.id);
  if (!org) return res.status(404).json({ error: 'Organisasi tidak ditemukan.' });

  const schema = z.object({
    name: z.string().min(2).max(120).optional(),
    shortName: z.string().min(2).max(30).optional(),
    address: z.string().max(250).optional(),
    phone: z.string().max(30).optional(),
    email: z.string().max(120).optional(),
    website: z.string().max(200).optional(),
    description: z.string().max(500).optional(),
    socialMedia: z.string().max(100).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Input tidak valid.' });

  Object.assign(org, parsed.data);
  db.addAuditLog({
    organizationId: org.id,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'ORG_UPDATED',
    entityType: 'Organization',
    entityId: org.id,
    details: `Memperbarui profil organisasi "${org.name}".`,
  });
  db.save();
  res.json({ organization: org });
});

apiRouter.get('/organizations/:id/members', requireAuth, (req: AuthedRequest, res) => {
  if (req.params.id !== req.auth!.orgId && req.auth!.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Akses organisasi ditolak.' });
  }
  const members = db.data.organizationMembers.filter((m) => m.organizationId === req.params.id);
  res.json({ members });
});

apiRouter.post('/organizations/:id/members', requireAuth, requirePermission('user_access', 'edit'), (req: AuthedRequest, res) => {
  if (req.params.id !== req.auth!.orgId && req.auth!.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Akses organisasi ditolak.' });
  }
  const schema = z.object({
    name: z.string().min(2).max(100),
    email: z.string().email(),
    role: z.enum(['ORG_OWNER', 'TOURNAMENT_ADMIN', 'TOURNAMENT_OPERATOR', 'SCORE_OPERATOR', 'REFEREE']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Data anggota tidak valid.' });

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  let user = db.data.users.find((u) => u.email.toLowerCase() === normalizedEmail);
  const now = new Date().toISOString();

  if (!user) {
    const tempSecret = crypto.randomBytes(16).toString('hex');
    const { hash, salt } = hashPassword(tempSecret);
    user = {
      id: crypto.randomUUID(),
      name: parsed.data.name.trim(),
      email: normalizedEmail,
      role: parsed.data.role,
      avatarInitials: parsed.data.name.trim().slice(0, 2).toUpperCase(),
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: now,
    };
    db.data.users.push(user);
  }

  const existing = db.data.organizationMembers.find(
    (m) => m.organizationId === req.params.id && m.userId === user!.id
  );
  if (existing) {
    existing.role = parsed.data.role;
    db.save();
    return res.json({ member: existing });
  }

  const member = {
    id: crypto.randomUUID(),
    organizationId: req.params.id,
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    role: parsed.data.role as RoleType,
    joinedAt: now,
  };
  db.data.organizationMembers.push(member);
  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'MEMBER_INVITED',
    entityType: 'OrganizationMember',
    entityId: member.id,
    details: `Menambahkan ${member.userName} (${member.userEmail}) sebagai ${member.role}.`,
  });
  db.save();
  res.status(201).json({ member });
});

apiRouter.delete('/organizations/:id/members/:memberId', requireAuth, requirePermission('user_access', 'full'), (req: AuthedRequest, res) => {
  if (req.params.id !== req.auth!.orgId && req.auth!.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Akses organisasi ditolak.' });
  }
  const target = db.data.organizationMembers.find(
    (m) => m.id === req.params.memberId && m.organizationId === req.params.id
  );
  if (!target) return res.status(404).json({ error: 'Anggota tidak ditemukan.' });
  if (target.userId === req.auth!.user.id) {
    return res.status(400).json({ error: 'Tidak dapat menghapus diri sendiri dari organisasi.' });
  }
  db.data.organizationMembers = db.data.organizationMembers.filter((m) => m.id !== target.id);
  db.save();
  res.json({ ok: true });
});

// ===========================================================================
// MODULE 03 — TOURNAMENTS
// ===========================================================================
apiRouter.get('/tournaments', requireAuth, requirePermission('tournament', 'view'), (req: AuthedRequest, res) => {
  const list = db.data.tournaments.filter((t) => t.organizationId === req.auth!.orgId);
  const enriched = list.map((t) => {
    const categories = db.data.categories.filter((c) => c.tournamentId === t.id);
    const teamsCount = db.data.teams.filter((tm) => tm.tournamentId === t.id).length;
    const matches = db.data.matches.filter((m) => m.tournamentId === t.id);
    const completedCount = matches.filter((m) => m.status === 'APPROVED' || m.status === 'WALKOVER').length;
    return { ...t, categories, teamsCount, matchesCount: matches.length, completedCount };
  });
  res.json({ tournaments: enriched });
});

const createTournamentSchema = z.object({
  name: z.string().min(3).max(150),
  description: z.string().max(1000).optional().default(''),
  location: z.string().min(2).max(180),
  startDate: z.string().min(8),
  endDate: z.string().min(8),
  registrationDate: z.string().optional(),
  status: z
    .enum(['DRAFT', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'PREPARATION', 'READY', 'ONGOING', 'COMPLETED', 'CANCELLED', 'ARCHIVED'])
    .optional()
    .default('DRAFT'),
  publicEnabled: z.boolean().optional().default(true),
});

apiRouter.post('/tournaments', requireAuth, requirePermission('tournament', 'full'), (req: AuthedRequest, res) => {
  const parsed = createTournamentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Data turnamen tidak valid.', details: parsed.error.flatten() });

  const org = db.data.organizations.find((o) => o.id === req.auth!.orgId)!;
  let slug = slugify(parsed.data.name);
  if (db.data.tournaments.some((t) => t.slug === slug)) {
    slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
  }

  const t: Tournament = {
    id: crypto.randomUUID(),
    organizationId: req.auth!.orgId,
    name: parsed.data.name.trim(),
    slug,
    description: parsed.data.description,
    organizerName: org.name,
    location: parsed.data.location.trim(),
    startDate: parsed.data.startDate,
    endDate: parsed.data.endDate,
    registrationDate: parsed.data.registrationDate || new Date().toISOString().slice(0, 10),
    status: parsed.data.status,
    publicEnabled: parsed.data.publicEnabled,
    createdAt: new Date().toISOString(),
  };

  db.data.tournaments.unshift(t);
  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'TOURNAMENT_CREATED',
    entityType: 'Tournament',
    entityId: t.id,
    details: `Membuat turnamen "${t.name}" di ${t.location}.`,
  });
  db.save();
  res.status(201).json({ tournament: t });
});

apiRouter.put('/tournaments/:id', requireAuth, requirePermission('tournament', 'full'), (req: AuthedRequest, res) => {
  const t = assertTournamentInOrg(req.params.id, req.auth!.orgId);
  if (!t) return res.status(404).json({ error: 'Turnamen tidak ditemukan di organisasi ini.' });

  const parsed = createTournamentSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Data pembaruan turnamen tidak valid.' });

  Object.assign(t, parsed.data);
  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'TOURNAMENT_UPDATED',
    entityType: 'Tournament',
    entityId: t.id,
    details: `Memperbarui turnamen "${t.name}" (Status: ${t.status}).`,
  });
  db.save();
  res.json({ tournament: t });
});

apiRouter.post('/tournaments/:id/duplicate', requireAuth, requirePermission('tournament', 'full'), (req: AuthedRequest, res) => {
  const src = assertTournamentInOrg(req.params.id, req.auth!.orgId);
  if (!src) return res.status(404).json({ error: 'Turnamen tidak ditemukan.' });

  const now = new Date().toISOString();
  const copy: Tournament = {
    ...src,
    id: crypto.randomUUID(),
    name: `${src.name} (Salinan)`,
    slug: `${src.slug}-${Date.now().toString(36).slice(-4)}`,
    status: 'DRAFT',
    createdAt: now,
  };
  db.data.tournaments.unshift(copy);

  const srcCats = db.data.categories.filter((c) => c.tournamentId === src.id);
  for (const c of srcCats) {
    db.data.categories.push({
      ...c,
      id: crypto.randomUUID(),
      tournamentId: copy.id,
      drawingLocked: false,
      qualificationApproved: false,
      createdAt: now,
    });
  }

  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'TOURNAMENT_DUPLICATED',
    entityType: 'Tournament',
    entityId: copy.id,
    details: `Menduplikasi konfigurasi turnamen "${src.name}" menjadi "${copy.name}".`,
  });
  db.save();
  res.status(201).json({ tournament: copy });
});

apiRouter.delete('/tournaments/:id', requireAuth, requirePermission('tournament', 'full'), (req: AuthedRequest, res) => {
  const t = assertTournamentInOrg(req.params.id, req.auth!.orgId);
  if (!t) return res.status(404).json({ error: 'Turnamen tidak ditemukan.' });

  const hasApproved = db.data.matches.some((m) => m.tournamentId === t.id && m.status === 'APPROVED');
  if (hasApproved) {
    t.status = 'ARCHIVED';
    db.save();
    return res.json({ archived: true, tournament: t });
  }

  db.data.tournaments = db.data.tournaments.filter((x) => x.id !== t.id);
  db.data.categories = db.data.categories.filter((c) => c.tournamentId !== t.id);
  db.data.teams = db.data.teams.filter((tm) => tm.tournamentId !== t.id);
  db.data.matches = db.data.matches.filter((m) => m.tournamentId !== t.id);
  db.save();
  res.json({ deleted: true });
});

// ===========================================================================
// MODULE 04 — CATEGORIES
// ===========================================================================
apiRouter.get('/tournaments/:id/categories', requireAuth, (req: AuthedRequest, res) => {
  const t = assertTournamentInOrg(req.params.id, req.auth!.orgId);
  if (!t) return res.status(404).json({ error: 'Turnamen tidak ditemukan.' });
  const categories = db.data.categories.filter((c) => c.tournamentId === t.id);
  res.json({ categories });
});

const categorySchema = z.object({
  name: z.string().min(2).max(100),
  gender: z.enum(['PUTRA', 'PUTRI', 'CAMPURAN']).default('PUTRA'),
  ageGroup: z.string().max(40).default('Senior'),
  competitionFormat: z
    .enum(['SINGLE_ROUND_ROBIN', 'DOUBLE_ROUND_ROBIN', 'SINGLE_ELIMINATION', 'DOUBLE_ELIMINATION', 'POOL_KNOCKOUT', 'CUSTOM'])
    .default('POOL_KNOCKOUT'),
  maxTeams: z.number().int().min(2).max(128).default(16),
  poolCount: z.number().int().min(1).max(32).default(4),
  qualificationMode: z
    .enum(['TOP_1', 'TOP_2', 'TOP_3', 'TOP_4', 'TOP_2_PLUS_BEST_THIRD', 'TOP_1_PLUS_BEST_RUNNER_UP', 'CUSTOM'])
    .default('TOP_2'),
  qualifiersPerPool: z.number().int().min(1).max(8).default(2),
  bestThirdCount: z.number().int().min(0).max(8).default(0),
  matchFormat: z.enum(['BEST_OF_3', 'BEST_OF_5', 'CUSTOM']).optional().default('BEST_OF_5'),
  regularSetTarget: z.number().int().min(11).max(50).optional().default(25),
  decidingSetTarget: z.number().int().min(10).max(30).optional().default(15),
  minPointDiff: z.number().int().min(1).max(5).optional().default(2),
});

apiRouter.post('/tournaments/:id/categories', requireAuth, requirePermission('tournament', 'full'), (req: AuthedRequest, res) => {
  const t = assertTournamentInOrg(req.params.id, req.auth!.orgId);
  if (!t) return res.status(404).json({ error: 'Turnamen tidak ditemukan.' });

  const parsed = categorySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Konfigurasi kategori tidak valid.', details: parsed.error.flatten() });

  const d = parsed.data;
  const baseRules = d.matchFormat === 'BEST_OF_3' ? DEFAULT_FIVB_BO3_RULES : DEFAULT_FIVB_BO5_RULES;
  const cat: Category = {
    id: crypto.randomUUID(),
    tournamentId: t.id,
    name: d.name.trim(),
    gender: d.gender,
    ageGroup: d.ageGroup,
    competitionFormat: d.competitionFormat,
    maxTeams: d.maxTeams,
    poolCount: d.poolCount,
    qualificationMode: d.qualificationMode,
    qualifiersPerPool: d.qualifiersPerPool,
    bestThirdCount: d.bestThirdCount,
    rules: {
      ...baseRules,
      matchFormat: d.matchFormat,
      regularSetTarget: d.regularSetTarget,
      decidingSetTarget: d.decidingSetTarget,
      minPointDiff: d.minPointDiff,
    },
    drawingLocked: false,
    qualificationApproved: false,
    createdAt: new Date().toISOString(),
  };

  db.data.categories.push(cat);
  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'CATEGORY_CREATED',
    entityType: 'Category',
    entityId: cat.id,
    details: `Menambahkan kategori "${cat.name}" (${cat.competitionFormat}, ${cat.maxTeams} tim) pada ${t.name}.`,
  });
  db.save();
  res.status(201).json({ category: cat });
});

apiRouter.put('/categories/:id', requireAuth, requirePermission('tournament', 'full'), (req: AuthedRequest, res) => {
  const found = assertCategoryInOrg(req.params.id, req.auth!.orgId);
  if (!found) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });
  const { category } = found;

  const { rules, ...rest } = req.body || {};
  const allowedKeys: Array<keyof Category> = [
    'name', 'gender', 'ageGroup', 'competitionFormat', 'maxTeams', 'poolCount',
    'qualificationMode', 'qualifiersPerPool', 'bestThirdCount',
  ];
  for (const k of allowedKeys) {
    if (rest[k] !== undefined) {
      (category as unknown as Record<string, unknown>)[k] = rest[k];
    }
  }
  if (rules && typeof rules === 'object') {
    category.rules = {
      ...category.rules,
      ...rules,
      pointRules: {
        ...category.rules.pointRules,
        ...(rules.pointRules || {}),
      },
    };
  }
  db.save();
  res.json({ category });
});

// ===========================================================================
// MODULE 05 — TEAMS & ATHLETES
// ===========================================================================
apiRouter.get('/categories/:id/teams', requireAuth, requirePermission('teams', 'view'), (req: AuthedRequest, res) => {
  const found = assertCategoryInOrg(req.params.id, req.auth!.orgId);
  if (!found) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });

  const teams = db.data.teams
    .filter((t) => t.categoryId === found.category.id)
    .map((t) => ({
      ...t,
      athletes: db.data.athletes.filter((a) => a.teamId === t.id),
    }));
  res.json({ teams });
});

const teamSchema = z.object({
  name: z.string().min(2).max(120),
  shortName: z.string().min(2).max(12).optional(),
  clubOrigin: z.string().max(100).optional().default(''),
  managerName: z.string().max(100).optional().default(''),
  managerPhone: z.string().max(30).optional().default(''),
  coachName: z.string().max(100).optional().default(''),
  seedNumber: z.number().int().min(1).max(128).nullable().optional().default(null),
  registrationStatus: z.enum(['PENDING', 'VERIFIED', 'REJECTED', 'WITHDRAWN']).optional().default('VERIFIED'),
});

apiRouter.post('/categories/:id/teams', requireAuth, requirePermission('teams', 'edit'), (req: AuthedRequest, res) => {
  const found = assertCategoryInOrg(req.params.id, req.auth!.orgId);
  if (!found) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });

  const parsed = teamSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Data tim tidak valid.', details: parsed.error.flatten() });

  const nameLower = parsed.data.name.trim().toLowerCase();
  const duplicate = db.data.teams.some(
    (t) => t.categoryId === found.category.id && t.name.trim().toLowerCase() === nameLower
  );
  if (duplicate) {
    return res.status(409).json({ error: `Nama tim "${parsed.data.name}" sudah terdaftar pada kategori ini.` });
  }

  const team: Team = {
    id: crypto.randomUUID(),
    categoryId: found.category.id,
    tournamentId: found.tournament.id,
    name: parsed.data.name.trim(),
    shortName: (parsed.data.shortName || parsed.data.name.replace(/[^A-Za-z]/g, '').slice(0, 3)).toUpperCase(),
    clubOrigin: parsed.data.clubOrigin,
    managerName: parsed.data.managerName,
    managerPhone: parsed.data.managerPhone,
    coachName: parsed.data.coachName,
    seedNumber: parsed.data.seedNumber,
    registrationStatus: parsed.data.registrationStatus,
    rosterLocked: false,
    createdAt: new Date().toISOString(),
  };

  db.data.teams.push(team);
  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'TEAM_CREATED',
    entityType: 'Team',
    entityId: team.id,
    details: `Mendaftarkan tim "${team.name}" ke kategori ${found.category.name}.`,
  });
  db.save();
  res.status(201).json({ team: { ...team, athletes: [] } });
});

apiRouter.post('/categories/:id/teams/import', requireAuth, requirePermission('teams', 'edit'), (req: AuthedRequest, res) => {
  const found = assertCategoryInOrg(req.params.id, req.auth!.orgId);
  if (!found) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });

  const schema = z.object({
    teams: z.array(teamSchema).min(1).max(64),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Format import tim tidak valid.' });

  const existingNames = new Set(
    db.data.teams
      .filter((t) => t.categoryId === found.category.id)
      .map((t) => t.name.trim().toLowerCase())
  );

  const created: Team[] = [];
  const skipped: string[] = [];

  for (const item of parsed.data.teams) {
    const key = item.name.trim().toLowerCase();
    if (existingNames.has(key)) {
      skipped.push(item.name);
      continue;
    }
    existingNames.add(key);
    const team: Team = {
      id: crypto.randomUUID(),
      categoryId: found.category.id,
      tournamentId: found.tournament.id,
      name: item.name.trim(),
      shortName: (item.shortName || item.name.replace(/[^A-Za-z]/g, '').slice(0, 3) || 'TIM').toUpperCase(),
      clubOrigin: item.clubOrigin || 'Klub Peserta',
      managerName: item.managerName || '-',
      managerPhone: item.managerPhone || '-',
      coachName: item.coachName || '-',
      seedNumber: item.seedNumber ?? null,
      registrationStatus: item.registrationStatus ?? 'VERIFIED',
      rosterLocked: false,
      createdAt: new Date().toISOString(),
    };
    db.data.teams.push(team);
    created.push(team);
  }

  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'TEAMS_IMPORTED',
    entityType: 'Category',
    entityId: found.category.id,
    details: `Mengimpor ${created.length} tim ke kategori ${found.category.name} (${skipped.length} duplikat dilewati).`,
  });
  db.save();
  res.status(201).json({ createdCount: created.length, skipped, teams: created });
});

apiRouter.put('/teams/:id', requireAuth, requirePermission('teams', 'edit'), (req: AuthedRequest, res) => {
  const team = db.data.teams.find((t) => t.id === req.params.id);
  if (!team || !assertTournamentInOrg(team.tournamentId, req.auth!.orgId)) {
    return res.status(404).json({ error: 'Tim tidak ditemukan.' });
  }
  const parsed = teamSchema.partial().extend({ rosterLocked: z.boolean().optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Data pembaruan tim tidak valid.' });

  if (parsed.data.name) {
    const dup = db.data.teams.some(
      (t) =>
        t.id !== team.id &&
        t.categoryId === team.categoryId &&
        t.name.trim().toLowerCase() === parsed.data.name!.trim().toLowerCase()
    );
    if (dup) return res.status(409).json({ error: 'Nama tim duplikat di kategori yang sama.' });
  }

  Object.assign(team, parsed.data);
  db.save();
  res.json({ team });
});

apiRouter.delete('/teams/:id', requireAuth, requirePermission('teams', 'full'), (req: AuthedRequest, res) => {
  const team = db.data.teams.find((t) => t.id === req.params.id);
  if (!team || !assertTournamentInOrg(team.tournamentId, req.auth!.orgId)) {
    return res.status(404).json({ error: 'Tim tidak ditemukan.' });
  }
  const played = db.data.matches.some(
    (m) => (m.teamAId === team.id || m.teamBId === team.id) && m.status !== 'SCHEDULED'
  );
  if (played) {
    return res.status(400).json({ error: 'Tim yang sudah bermain tidak dapat dihapus. Ubah status menjadi Withdrawn.' });
  }
  db.data.teams = db.data.teams.filter((t) => t.id !== team.id);
  db.data.athletes = db.data.athletes.filter((a) => a.teamId !== team.id);
  db.save();
  res.json({ ok: true });
});

// Athletes CRUD
const athleteSchema = z.object({
  fullName: z.string().min(2).max(120),
  dateOfBirth: z.string().min(8),
  gender: z.enum(['L', 'P']),
  jerseyNumber: z.number().int().min(1).max(99),
  position: z.enum(['Setter', 'Outside Hitter', 'Opposite', 'Middle Blocker', 'Libero']),
  isCaptain: z.boolean().optional().default(false),
});

apiRouter.post('/teams/:id/athletes', requireAuth, requirePermission('teams', 'edit'), (req: AuthedRequest, res) => {
  const team = db.data.teams.find((t) => t.id === req.params.id);
  if (!team || !assertTournamentInOrg(team.tournamentId, req.auth!.orgId)) {
    return res.status(404).json({ error: 'Tim tidak ditemukan.' });
  }
  if (team.rosterLocked && !hasPermission(req.auth!.role, 'teams', 'full')) {
    return res.status(403).json({ error: 'Roster tim sudah dikunci. Hanya Admin yang dapat mengubah.' });
  }
  const parsed = athleteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Data atlet tidak valid.' });

  const jerseyTaken = db.data.athletes.some(
    (a) => a.teamId === team.id && a.jerseyNumber === parsed.data.jerseyNumber
  );
  if (jerseyTaken) {
    return res.status(409).json({ error: `Nomor punggung #${parsed.data.jerseyNumber} sudah digunakan pada roster tim ini.` });
  }

  if (parsed.data.isCaptain) {
    db.data.athletes.filter((a) => a.teamId === team.id).forEach((a) => (a.isCaptain = false));
  }

  const athlete = {
    id: crypto.randomUUID(),
    teamId: team.id,
    ...parsed.data,
    registrationStatus: 'VERIFIED' as const,
  };
  db.data.athletes.push(athlete);
  db.save();
  res.status(201).json({ athlete });
});

apiRouter.delete('/athletes/:id', requireAuth, requirePermission('teams', 'edit'), (req: AuthedRequest, res) => {
  const athlete = db.data.athletes.find((a) => a.id === req.params.id);
  if (!athlete) return res.status(404).json({ error: 'Atlet tidak ditemukan.' });
  const team = db.data.teams.find((t) => t.id === athlete.teamId);
  if (!team || !assertTournamentInOrg(team.tournamentId, req.auth!.orgId)) {
    return res.status(404).json({ error: 'Tim tidak ditemukan.' });
  }
  if (team.rosterLocked && !hasPermission(req.auth!.role, 'teams', 'full')) {
    return res.status(403).json({ error: 'Roster sudah dikunci.' });
  }
  db.data.athletes = db.data.athletes.filter((a) => a.id !== athlete.id);
  db.save();
  res.json({ ok: true });
});

// ===========================================================================
// MODULE 06 — DRAWING ENGINE
// ===========================================================================
apiRouter.get('/categories/:id/draws', requireAuth, requirePermission('drawing', 'view'), (req: AuthedRequest, res) => {
  const found = assertCategoryInOrg(req.params.id, req.auth!.orgId);
  if (!found) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });

  const draws = db.data.draws
    .filter((d) => d.categoryId === found.category.id)
    .sort((a, b) => b.version - a.version);
  res.json({ draws });
});

apiRouter.post('/categories/:id/draws/generate', requireAuth, requirePermission('drawing', 'full'), (req: AuthedRequest, res) => {
  const found = assertCategoryInOrg(req.params.id, req.auth!.orgId);
  if (!found) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });

  const latest = getLatestDrawForCategory(found.category.id);
  if (latest?.locked) {
    return res.status(400).json({ error: 'Drawing saat ini berstatus LOCKED. Buka kunci terlebih dahulu untuk membuat versi drawing baru.' });
  }

  const schema = z.object({
    poolCount: z.number().int().min(1).max(32),
    method: z.enum(['RANDOM', 'SEEDED', 'SNAKE', 'MANUAL']),
    randomSeed: z.string().max(80).optional(),
    manualAssignments: z.record(z.string(), z.number().int().min(0)).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Parameter drawing tidak valid.' });

  const verifiedTeams = db.data.teams.filter(
    (t) => t.categoryId === found.category.id && t.registrationStatus === 'VERIFIED'
  );
  if (verifiedTeams.length < 2) {
    return res.status(400).json({ error: 'Minimal 2 tim berstatus VERIFIED diperlukan untuk melakukan drawing.' });
  }

  const drawId = crypto.randomUUID();
  const nextVersion = (latest?.version ?? 0) + 1;
  const { pools, randomSeed } = runDrawingEngine({
    categoryId: found.category.id,
    drawId,
    teams: verifiedTeams,
    poolCount: parsed.data.poolCount,
    method: parsed.data.method,
    randomSeed: parsed.data.randomSeed,
    manualAssignments: parsed.data.manualAssignments,
  });

  const record: DrawRecord = {
    id: drawId,
    categoryId: found.category.id,
    version: nextVersion,
    method: parsed.data.method,
    poolCount: pools.length,
    randomSeed,
    locked: false,
    pools,
    createdBy: req.auth!.user.name,
    createdAt: new Date().toISOString(),
  };

  found.category.poolCount = pools.length;
  db.data.draws.push(record);
  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'DRAW_GENERATED',
    entityType: 'Draw',
    entityId: record.id,
    details: `Membuat Drawing v${record.version} (${record.method}, ${pools.length} pool, ${verifiedTeams.length} tim, seed: ${randomSeed}) untuk ${found.category.name}.`,
  });
  db.save();
  res.status(201).json({ draw: record });
});

apiRouter.put('/draws/:id/move-team', requireAuth, requirePermission('drawing', 'full'), (req: AuthedRequest, res) => {
  const draw = db.data.draws.find((d) => d.id === req.params.id);
  if (!draw) return res.status(404).json({ error: 'Drawing tidak ditemukan.' });
  const found = assertCategoryInOrg(draw.categoryId, req.auth!.orgId);
  if (!found) return res.status(403).json({ error: 'Akses ditolak.' });
  if (draw.locked) return res.status(400).json({ error: 'Drawing sudah dikunci dan tidak dapat diubah.' });

  const schema = z.object({ teamId: z.string(), targetPoolId: z.string() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Parameter pemindahan tidak valid.' });

  const target = draw.pools.find((p) => p.id === parsed.data.targetPoolId);
  if (!target) return res.status(404).json({ error: 'Pool tujuan tidak ditemukan.' });

  draw.pools.forEach((p) => {
    p.teamIds = p.teamIds.filter((id) => id !== parsed.data.teamId);
  });
  target.teamIds.push(parsed.data.teamId);
  draw.method = 'MANUAL';
  db.save();
  res.json({ draw });
});

apiRouter.post('/draws/:id/lock', requireAuth, requirePermission('drawing', 'full'), (req: AuthedRequest, res) => {
  const draw = db.data.draws.find((d) => d.id === req.params.id);
  if (!draw) return res.status(404).json({ error: 'Drawing tidak ditemukan.' });
  const found = assertCategoryInOrg(draw.categoryId, req.auth!.orgId);
  if (!found) return res.status(403).json({ error: 'Akses ditolak.' });

  draw.locked = true;
  draw.lockedBy = req.auth!.user.name;
  draw.lockedAt = new Date().toISOString();
  found.category.drawingLocked = true;

  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'DRAW_LOCKED',
    entityType: 'Draw',
    entityId: draw.id,
    details: `Mengunci hasil Drawing v${draw.version} kategori ${found.category.name}.`,
  });
  db.save();
  res.json({ draw });
});

apiRouter.post('/draws/:id/unlock', requireAuth, requirePermission('drawing', 'full'), (req: AuthedRequest, res) => {
  const draw = db.data.draws.find((d) => d.id === req.params.id);
  if (!draw) return res.status(404).json({ error: 'Drawing tidak ditemukan.' });
  const found = assertCategoryInOrg(draw.categoryId, req.auth!.orgId);
  if (!found) return res.status(403).json({ error: 'Akses ditolak.' });

  const hasApproved = db.data.matches.some(
    (m) => m.categoryId === found.category.id && m.status === 'APPROVED'
  );
  if (hasApproved) {
    return res.status(400).json({ error: 'Tidak dapat membuka kunci drawing karena sudah ada pertandingan resmi yang disahkan.' });
  }

  draw.locked = false;
  found.category.drawingLocked = false;
  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'DRAW_UNLOCKED',
    entityType: 'Draw',
    entityId: draw.id,
    details: `Membuka kunci Drawing v${draw.version} kategori ${found.category.name}.`,
  });
  db.save();
  res.json({ draw });
});

// ===========================================================================
// MODULE 07 — FIXTURE GENERATOR & SCHEDULE MANAGEMENT
// ===========================================================================
apiRouter.get('/categories/:id/fixtures', requireAuth, requirePermission('schedule', 'view'), (req: AuthedRequest, res) => {
  const found = assertCategoryInOrg(req.params.id, req.auth!.orgId);
  if (!found) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });

  const matches = db.data.matches
    .filter((m) => m.categoryId === found.category.id)
    .sort((a, b) => a.matchNumber - b.matchNumber);
  const conflicts = detectScheduleConflicts(matches, 60);
  res.json({ matches, conflicts });
});

apiRouter.post('/categories/:id/fixtures/generate', requireAuth, requirePermission('schedule', 'edit'), (req: AuthedRequest, res) => {
  const found = assertCategoryInOrg(req.params.id, req.auth!.orgId);
  if (!found) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });

  const latestDraw = getLatestDrawForCategory(found.category.id);
  if (!latestDraw) {
    return res.status(400).json({ error: 'Lakukan Drawing Pool terlebih dahulu sebelum membuat jadwal.' });
  }

  const existingApproved = db.data.matches.some(
    (m) => m.categoryId === found.category.id && m.stage === 'POOL' && m.status === 'APPROVED'
  );
  if (existingApproved) {
    return res.status(400).json({ error: 'Jadwal pool tidak dapat digenerate ulang karena sudah terdapat pertandingan yang disahkan.' });
  }

  const schema = z.object({
    courtIds: z.array(z.string()).min(1),
    startDate: z.string().min(8),
    startTime: z.string().regex(/^\d{2}:\d{2}$/),
    endTime: z.string().regex(/^\d{2}:\d{2}$/),
    matchDurationMinutes: z.number().int().min(30).max(180).default(75),
    intervalMinutes: z.number().int().min(0).max(60).default(15),
    minRestMinutes: z.number().int().min(0).max(480).default(90),
    breakStart: z.string().optional(),
    breakEnd: z.string().optional(),
    strategy: z.enum(['MINIMIZE_DURATION', 'MAXIMIZE_COURTS', 'BALANCED_REST']).default('BALANCED_REST'),
    doubleRoundRobin: z.boolean().optional().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Parameter jadwal tidak valid.', details: parsed.error.flatten() });

  const selectedCourts = db.data.courts.filter(
    (c) => c.organizationId === req.auth!.orgId && parsed.data.courtIds.includes(c.id)
  );
  if (selectedCourts.length === 0) {
    return res.status(400).json({ error: 'Pilih minimal 1 lapangan yang valid.' });
  }

  const isDouble =
    parsed.data.doubleRoundRobin || found.category.competitionFormat === 'DOUBLE_ROUND_ROBIN';
  const pairings = generateRoundRobinPairs(latestDraw.pools, isDouble);
  const { matches, conflicts } = scheduleFixtures(pairings, {
    tournamentId: found.tournament.id,
    categoryId: found.category.id,
    courts: selectedCourts,
    startDate: parsed.data.startDate,
    startTime: parsed.data.startTime,
    endTime: parsed.data.endTime,
    matchDurationMinutes: parsed.data.matchDurationMinutes,
    intervalMinutes: parsed.data.intervalMinutes,
    minRestMinutes: parsed.data.minRestMinutes,
    breakStart: parsed.data.breakStart || undefined,
    breakEnd: parsed.data.breakEnd || undefined,
    strategy: parsed.data.strategy,
    startingMatchNumber: 1,
  });

  // Replace previous unapproved pool matches in this category
  db.data.matches = db.data.matches.filter(
    (m) => !(m.categoryId === found.category.id && m.stage === 'POOL')
  );
  db.data.matches.push(...matches);

  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'FIXTURES_GENERATED',
    entityType: 'Category',
    entityId: found.category.id,
    details: `Membuat ${matches.length} jadwal pertandingan (${isDouble ? 'Double' : 'Single'} Round Robin, ${selectedCourts.length} lapangan, ${conflicts.length} konflik) untuk ${found.category.name}.`,
  });
  db.addNotification({
    organizationId: req.auth!.orgId,
    title: `Jadwal ${found.category.name} Dibuat`,
    message: `${matches.length} pertandingan berhasil dijadwalkan pada ${selectedCourts.length} lapangan mulai ${parsed.data.startDate}.`,
    type: 'SCHEDULE',
  });
  db.save();
  res.status(201).json({ matches, conflicts });
});

apiRouter.put('/matches/:id/schedule', requireAuth, requirePermission('schedule', 'edit'), (req: AuthedRequest, res) => {
  const match = db.data.matches.find((m) => m.id === req.params.id);
  if (!match || !assertTournamentInOrg(match.tournamentId, req.auth!.orgId)) {
    return res.status(404).json({ error: 'Pertandingan tidak ditemukan.' });
  }

  const schema = z.object({
    date: z.string().min(8).optional(),
    startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    courtId: z.string().nullable().optional(),
    refereeId: z.string().nullable().optional(),
    status: z.enum(['SCHEDULED', 'READY', 'POSTPONED', 'CANCELLED']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Data jadwal tidak valid.' });

  const prev = { ...match };
  if (parsed.data.date) match.date = parsed.data.date;
  if (parsed.data.startTime) match.startTime = parsed.data.startTime;
  if (parsed.data.endTime) match.endTime = parsed.data.endTime;
  if (parsed.data.status) match.status = parsed.data.status;

  if (parsed.data.courtId !== undefined) {
    const court = parsed.data.courtId
      ? db.data.courts.find((c) => c.id === parsed.data.courtId && c.organizationId === req.auth!.orgId)
      : null;
    match.courtId = court?.id ?? null;
    match.courtName = court?.name ?? null;
  }

  if (parsed.data.refereeId !== undefined) {
    const ref = parsed.data.refereeId
      ? db.data.referees.find((r) => r.id === parsed.data.refereeId && r.organizationId === req.auth!.orgId)
      : null;
    match.refereeId = ref?.id ?? null;
    match.refereeName = ref?.name ?? null;
  }

  // Validate referee & court conflicts across the organization's tournament
  const tournMatches = db.data.matches.filter((m) => m.tournamentId === match.tournamentId);
  const conflicts = detectScheduleConflicts(tournMatches, 30);
  const hardConflict = conflicts.find(
    (c) =>
      (c.type === 'REFEREE_CONFLICT' || c.type === 'COURT_CONFLICT' || c.type === 'TEAM_CONFLICT') &&
      c.message.includes(`#${match.matchNumber}`)
  );

  if (hardConflict) {
    Object.assign(match, prev);
    return res.status(409).json({ error: hardConflict.message, conflicts });
  }

  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'MATCH_RESCHEDULED',
    entityType: 'Match',
    entityId: match.id,
    details: `Memperbarui jadwal/wasit Match #${match.matchNumber} (${match.date} ${match.startTime}, ${match.courtName || '-'}, Wasit: ${match.refereeName || '-'}).`,
  });
  db.save();
  res.json({ match, conflicts });
});

// ===========================================================================
// MODULE 08 & 09 — MATCH CENTER, SCORE INPUT, APPROVAL & CORRECTION
// ===========================================================================
apiRouter.get('/matches', requireAuth, requirePermission('score', 'view'), (req: AuthedRequest, res) => {
  const orgTournaments = db.data.tournaments.filter((t) => t.organizationId === req.auth!.orgId);
  const tIds = new Set(orgTournaments.map((t) => t.id));
  let matches = db.data.matches.filter((m) => tIds.has(m.tournamentId));

  if (req.query.tournamentId) matches = matches.filter((m) => m.tournamentId === req.query.tournamentId);
  if (req.query.categoryId) matches = matches.filter((m) => m.categoryId === req.query.categoryId);
  if (req.query.status) matches = matches.filter((m) => m.status === req.query.status);

  matches.sort((a, b) => a.matchNumber - b.matchNumber);
  res.json({ matches });
});

apiRouter.get('/matches/:id', requireAuth, (req: AuthedRequest, res) => {
  const match = db.data.matches.find((m) => m.id === req.params.id);
  if (!match || !assertTournamentInOrg(match.tournamentId, req.auth!.orgId)) {
    return res.status(404).json({ error: 'Pertandingan tidak ditemukan.' });
  }
  const history = db.data.matchResultHistory.filter((h) => h.matchId === match.id);
  const category = db.data.categories.find((c) => c.id === match.categoryId);
  res.json({ match, history, rules: category?.rules ?? DEFAULT_FIVB_BO5_RULES });
});

apiRouter.post('/matches/:id/start', requireAuth, requirePermission('score', 'edit'), (req: AuthedRequest, res) => {
  const match = db.data.matches.find((m) => m.id === req.params.id);
  if (!match || !assertTournamentInOrg(match.tournamentId, req.auth!.orgId)) {
    return res.status(404).json({ error: 'Pertandingan tidak ditemukan.' });
  }
  if (!match.teamAId || !match.teamBId) {
    return res.status(400).json({ error: 'Kedua tim harus ditentukan terlebih dahulu sebelum memulai pertandingan.' });
  }
  match.status = 'LIVE';
  if (match.sets.length === 0) {
    match.sets = [{ setNumber: 1, scoreA: 0, scoreB: 0 }];
  }
  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'MATCH_STARTED',
    entityType: 'Match',
    entityId: match.id,
    details: `Memulai pertandingan Match #${match.matchNumber} (Status: LIVE).`,
  });
  db.save();
  res.json({ match });
});

const scoreBodySchema = z.object({
  sets: z.array(
    z.object({
      setNumber: z.number().int().min(1).max(5),
      scoreA: z.number().int().min(0).max(99),
      scoreB: z.number().int().min(0).max(99),
    })
  ),
  mode: z.enum(['LIVE', 'COMPLETE']).default('COMPLETE'),
});

apiRouter.post('/matches/:id/score', requireAuth, requirePermission('score', 'edit'), (req: AuthedRequest, res) => {
  const match = db.data.matches.find((m) => m.id === req.params.id);
  if (!match || !assertTournamentInOrg(match.tournamentId, req.auth!.orgId)) {
    return res.status(404).json({ error: 'Pertandingan tidak ditemukan.' });
  }
  if (match.status === 'APPROVED') {
    return res.status(400).json({ error: 'Pertandingan sudah disahkan. Gunakan fitur Koreksi Hasil Resmi untuk mengubah skor.' });
  }
  const category = db.data.categories.find((c) => c.id === match.categoryId);
  if (!category) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });

  const parsed = scoreBodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Format set skor tidak valid.' });

  const requireComplete = parsed.data.mode === 'COMPLETE';
  const check = validateVolleyballScore(parsed.data.sets, category.rules, requireComplete);
  if (!check.valid) {
    return res.status(400).json({ error: check.errors[0], errors: check.errors });
  }

  match.sets = parsed.data.sets.map((s, idx) => ({ ...s, setNumber: idx + 1 }));
  match.setsWonA = check.setsWonA;
  match.setsWonB = check.setsWonB;
  match.winnerId = check.winnerSide === 'A' ? match.teamAId : check.winnerSide === 'B' ? match.teamBId : null;
  match.status = requireComplete ? 'COMPLETED' : 'LIVE';

  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: requireComplete ? 'SCORE_SUBMITTED' : 'LIVE_SCORE_UPDATED',
    entityType: 'Match',
    entityId: match.id,
    details: `Memperbarui skor Match #${match.matchNumber}: Set ${match.setsWonA}-${match.setsWonB} (${match.sets.map((s) => `${s.scoreA}-${s.scoreB}`).join(', ')}).`,
  });
  db.save();
  res.json({ match, validation: check });
});

apiRouter.post('/matches/:id/walkover', requireAuth, requirePermission('score', 'full'), (req: AuthedRequest, res) => {
  const match = db.data.matches.find((m) => m.id === req.params.id);
  if (!match || !assertTournamentInOrg(match.tournamentId, req.auth!.orgId)) {
    return res.status(404).json({ error: 'Pertandingan tidak ditemukan.' });
  }
  const category = db.data.categories.find((c) => c.id === match.categoryId)!;
  const schema = z.object({
    winnerSide: z.enum(['A', 'B']),
    reason: z.string().min(3).max(300),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Pemenang dan alasan walkover wajib diisi.' });

  const setsToWin = category.rules.matchFormat === 'BEST_OF_3' ? 2 : 3;
  const target = category.rules.regularSetTarget;
  const isA = parsed.data.winnerSide === 'A';
  match.sets = Array.from({ length: setsToWin }, (_, i) => ({
    setNumber: i + 1,
    scoreA: isA ? target : 0,
    scoreB: isA ? 0 : target,
  }));
  match.setsWonA = isA ? setsToWin : 0;
  match.setsWonB = isA ? 0 : setsToWin;
  match.winnerId = isA ? match.teamAId : match.teamBId;
  match.isWalkover = true;
  match.status = 'WALKOVER';
  match.notes = `WO: ${parsed.data.reason}`;
  match.approvedBy = req.auth!.user.name;
  match.approvedAt = new Date().toISOString();

  advanceIfKnockout(match);
  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'MATCH_WALKOVER',
    entityType: 'Match',
    entityId: match.id,
    details: `Menetapkan Walkover Match #${match.matchNumber}: ${parsed.data.reason}`,
  });
  db.save();
  res.json({ match });
});

function advanceIfKnockout(match: Match): void {
  if (!match.bracketSlotId || !match.winnerId) return;
  const bracket = db.data.brackets.find((b) => b.categoryId === match.categoryId);
  if (!bracket) return;
  const slot = bracket.slots.find((s) => s.id === match.bracketSlotId);
  if (!slot) return;
  const loserId = match.winnerId === match.teamAId ? match.teamBId : match.teamAId;
  const teamLookup = new Map(
    db.data.teams.filter((t) => t.categoryId === match.categoryId).map((t) => [t.id, t.name])
  );
  applyWinnerProgression(bracket, db.data.matches, slot, match.winnerId, loserId, teamLookup);
}

apiRouter.post('/matches/:id/approve', requireAuth, requirePermission('score', 'full'), (req: AuthedRequest, res) => {
  const match = db.data.matches.find((m) => m.id === req.params.id);
  if (!match || !assertTournamentInOrg(match.tournamentId, req.auth!.orgId)) {
    return res.status(404).json({ error: 'Pertandingan tidak ditemukan.' });
  }
  const category = db.data.categories.find((c) => c.id === match.categoryId)!;
  const check = validateVolleyballScore(match.sets, category.rules, true);
  if (!check.valid || !check.winnerSide) {
    return res.status(400).json({ error: 'Skor pertandingan belum lengkap atau tidak valid untuk disahkan.', errors: check.errors });
  }

  match.setsWonA = check.setsWonA;
  match.setsWonB = check.setsWonB;
  match.winnerId = check.winnerSide === 'A' ? match.teamAId : match.teamBId;
  match.status = 'APPROVED';
  match.approvedBy = req.auth!.user.name;
  match.approvedAt = new Date().toISOString();

  advanceIfKnockout(match);

  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'MATCH_APPROVED',
    entityType: 'Match',
    entityId: match.id,
    details: `Mengesahkan hasil resmi Match #${match.matchNumber} (${match.setsWonA}-${match.setsWonB}). Klasemen & bracket otomatis diperbarui.`,
  });
  db.addNotification({
    organizationId: req.auth!.orgId,
    title: `Hasil Match #${match.matchNumber} Disahkan`,
    message: `Skor resmi ${match.setsWonA}-${match.setsWonB} telah disetujui oleh ${req.auth!.user.name}.`,
    type: 'SCORE',
  });
  db.save();
  res.json({ match });
});

apiRouter.post('/matches/:id/correct', requireAuth, requirePermission('score', 'full'), (req: AuthedRequest, res) => {
  const match = db.data.matches.find((m) => m.id === req.params.id);
  if (!match || !assertTournamentInOrg(match.tournamentId, req.auth!.orgId)) {
    return res.status(404).json({ error: 'Pertandingan tidak ditemukan.' });
  }
  const category = db.data.categories.find((c) => c.id === match.categoryId)!;

  const schema = z.object({
    sets: scoreBodySchema.shape.sets,
    reason: z.string().min(5).max(400),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Koreksi hasil membutuhkan set skor lengkap dan alasan resmi (min. 5 karakter).' });
  }

  const check = validateVolleyballScore(parsed.data.sets, category.rules, true);
  if (!check.valid || !check.winnerSide) {
    return res.status(400).json({ error: check.errors[0], errors: check.errors });
  }

  const newWinnerId = check.winnerSide === 'A' ? match.teamAId : match.teamBId;
  db.data.matchResultHistory.unshift({
    id: crypto.randomUUID(),
    matchId: match.id,
    previousSets: [...match.sets],
    newSets: parsed.data.sets,
    previousWinnerId: match.winnerId,
    newWinnerId,
    reason: parsed.data.reason.trim(),
    changedBy: req.auth!.user.name,
    changedAt: new Date().toISOString(),
  });

  match.sets = parsed.data.sets.map((s, idx) => ({ ...s, setNumber: idx + 1 }));
  match.setsWonA = check.setsWonA;
  match.setsWonB = check.setsWonB;
  match.winnerId = newWinnerId;
  match.status = 'APPROVED';
  match.approvedBy = req.auth!.user.name;
  match.approvedAt = new Date().toISOString();

  advanceIfKnockout(match);

  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'SCORE_CORRECTED',
    entityType: 'Match',
    entityId: match.id,
    details: `Koreksi resmi Match #${match.matchNumber}: ${parsed.data.reason.trim()} (Skor baru ${match.setsWonA}-${match.setsWonB}).`,
  });
  db.save();
  res.json({ match, history: db.data.matchResultHistory.filter((h) => h.matchId === match.id) });
});

// ===========================================================================
// MODULE 11 — STANDINGS & RANKING ENGINE
// ===========================================================================
apiRouter.get('/categories/:id/standings', requireAuth, requirePermission('standings', 'view'), (req: AuthedRequest, res) => {
  const found = assertCategoryInOrg(req.params.id, req.auth!.orgId);
  if (!found) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });

  const latestDraw = getLatestDrawForCategory(found.category.id);
  if (!latestDraw) {
    return res.json({ pools: [], standings: {} });
  }
  const teams = db.data.teams.filter((t) => t.categoryId === found.category.id);
  const standings = computePoolStandings({
    category: found.category,
    pools: latestDraw.pools,
    teams,
    matches: db.data.matches,
  });

  res.json({ pools: latestDraw.pools, standings });
});

// ===========================================================================
// MODULE 12 & 13 — QUALIFICATION & KNOCKOUT BRACKET ENGINE
// ===========================================================================
apiRouter.get('/categories/:id/qualification/preview', requireAuth, requirePermission('bracket', 'view'), (req: AuthedRequest, res) => {
  const found = assertCategoryInOrg(req.params.id, req.auth!.orgId);
  if (!found) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });

  const latestDraw = getLatestDrawForCategory(found.category.id);
  if (!latestDraw) {
    return res.json({
      preview: {
        categoryId: found.category.id,
        allPoolMatchesApproved: false,
        pendingMatchesCount: 0,
        unresolvedProtestsCount: 0,
        warnings: ['Belum ada Drawing Pool untuk kategori ini.'],
        qualifiedTeams: [],
      },
    });
  }

  const teams = db.data.teams.filter((t) => t.categoryId === found.category.id);
  const preview = computeQualificationPreview({
    category: found.category,
    pools: latestDraw.pools,
    teams,
    matches: db.data.matches,
    disciplinaryEvents: db.data.disciplinaryEvents,
  });
  res.json({ preview });
});

apiRouter.post('/categories/:id/qualification/approve', requireAuth, requirePermission('bracket', 'full'), (req: AuthedRequest, res) => {
  const found = assertCategoryInOrg(req.params.id, req.auth!.orgId);
  if (!found) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });

  found.category.qualificationApproved = true;
  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'QUALIFICATION_APPROVED',
    entityType: 'Category',
    entityId: found.category.id,
    details: `Menyetujui daftar tim lolos fase grup kategori ${found.category.name}.`,
  });
  db.save();
  res.json({ category: found.category });
});

apiRouter.get('/categories/:id/brackets', requireAuth, requirePermission('bracket', 'view'), (req: AuthedRequest, res) => {
  const found = assertCategoryInOrg(req.params.id, req.auth!.orgId);
  if (!found) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });

  const bracket = db.data.brackets.find((b) => b.categoryId === found.category.id) ?? null;
  const knockoutMatches = db.data.matches.filter(
    (m) => m.categoryId === found.category.id && m.stage !== 'POOL'
  );
  res.json({ bracket, matches: knockoutMatches });
});

apiRouter.post('/categories/:id/brackets/generate', requireAuth, requirePermission('bracket', 'full'), (req: AuthedRequest, res) => {
  const found = assertCategoryInOrg(req.params.id, req.auth!.orgId);
  if (!found) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });

  const schema = z.object({
    pairingMode: z.enum(['CROSS_POOL', 'SEEDED', 'MANUAL']).default('CROSS_POOL'),
    includeThirdPlace: z.boolean().default(true),
    startDate: z.string().min(8).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Parameter bracket tidak valid.' });

  const existingBracket = db.data.brackets.find((b) => b.categoryId === found.category.id);
  if (existingBracket?.locked) {
    return res.status(400).json({ error: 'Bracket sudah dikunci dan babak gugur sedang berjalan.' });
  }

  const latestDraw = getLatestDrawForCategory(found.category.id);
  const teams = db.data.teams.filter((t) => t.categoryId === found.category.id && t.registrationStatus === 'VERIFIED');

  let qualifiedList: Array<{ teamId: string; teamName: string; poolName: string; poolRank: number; seed: number }> = [];

  if (latestDraw && found.category.competitionFormat !== 'SINGLE_ELIMINATION') {
    const preview = computeQualificationPreview({
      category: found.category,
      pools: latestDraw.pools,
      teams,
      matches: db.data.matches,
      disciplinaryEvents: db.data.disciplinaryEvents,
    });
    qualifiedList = preview.qualifiedTeams;
  } else {
    // Direct Single Elimination seeding
    qualifiedList = [...teams]
      .sort((a, b) => (a.seedNumber ?? 999) - (b.seedNumber ?? 999))
      .map((t, idx) => ({
        teamId: t.id,
        teamName: t.name,
        poolName: 'Eliminasi',
        poolRank: idx + 1,
        seed: idx + 1,
      }));
  }

  if (qualifiedList.length < 2) {
    return res.status(400).json({ error: 'Minimal 2 tim lolos diperlukan untuk membentuk Knockout Bracket.' });
  }

  // Remove old knockout matches & bracket for this category
  db.data.brackets = db.data.brackets.filter((b) => b.categoryId !== found.category.id);
  db.data.matches = db.data.matches.filter(
    (m) => !(m.categoryId === found.category.id && m.stage !== 'POOL')
  );

  const maxMatchNum = db.data.matches
    .filter((m) => m.categoryId === found.category.id)
    .reduce((max, m) => Math.max(max, m.matchNumber), 0);

  const defaultCourt = db.data.courts.find((c) => c.organizationId === req.auth!.orgId && c.available) ?? null;

  const { bracket, matches } = generateKnockoutBracket({
    tournamentId: found.tournament.id,
    categoryId: found.category.id,
    qualifiedTeams: qualifiedList,
    pairingMode: parsed.data.pairingMode,
    includeThirdPlace: parsed.data.includeThirdPlace,
    startDate: parsed.data.startDate || new Date().toISOString().slice(0, 10),
    startingMatchNumber: maxMatchNum + 1,
    defaultCourt,
  });

  found.category.qualificationApproved = true;
  db.data.brackets.push(bracket);
  db.data.matches.push(...matches);

  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'BRACKET_GENERATED',
    entityType: 'Bracket',
    entityId: bracket.id,
    details: `Membuat Knockout Bracket (${parsed.data.pairingMode}, ${qualifiedList.length} tim) kategori ${found.category.name}.`,
  });
  db.save();
  res.status(201).json({ bracket, matches });
});

// ===========================================================================
// MODULE 14 & 15 — OPERATIONS (REFEREES, VENUES, COURTS, DISCIPLINARY)
// ===========================================================================
apiRouter.get('/operations', requireAuth, requirePermission('operations', 'view'), (req: AuthedRequest, res) => {
  const orgId = req.auth!.orgId;
  const orgTournIds = new Set(
    db.data.tournaments.filter((t) => t.organizationId === orgId).map((t) => t.id)
  );
  res.json({
    venues: db.data.venues.filter((v) => v.organizationId === orgId),
    courts: db.data.courts.filter((c) => c.organizationId === orgId),
    referees: db.data.referees.filter((r) => r.organizationId === orgId),
    disciplinaryEvents: db.data.disciplinaryEvents.filter((e) => orgTournIds.has(e.tournamentId)),
  });
});

apiRouter.post('/referees', requireAuth, requirePermission('operations', 'edit'), (req: AuthedRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(120),
    phone: z.string().max(30),
    certification: z.enum(['FIVB', 'Nasional A', 'Nasional B', 'Nasional C', 'Daerah']),
    origin: z.string().max(80),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Data wasit tidak valid.' });

  const referee: Referee = {
    id: crypto.randomUUID(),
    organizationId: req.auth!.orgId,
    ...parsed.data,
    status: 'ACTIVE',
  };
  db.data.referees.push(referee);
  db.save();
  res.status(201).json({ referee });
});

apiRouter.delete('/referees/:id', requireAuth, requirePermission('operations', 'full'), (req: AuthedRequest, res) => {
  db.data.referees = db.data.referees.filter(
    (r) => !(r.id === req.params.id && r.organizationId === req.auth!.orgId)
  );
  db.save();
  res.json({ ok: true });
});

apiRouter.post('/venues', requireAuth, requirePermission('operations', 'edit'), (req: AuthedRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(120),
    address: z.string().max(200),
    city: z.string().max(80),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Data venue tidak valid.' });

  const venue: Venue = {
    id: crypto.randomUUID(),
    organizationId: req.auth!.orgId,
    ...parsed.data,
  };
  db.data.venues.push(venue);
  db.save();
  res.status(201).json({ venue });
});

apiRouter.post('/courts', requireAuth, requirePermission('operations', 'edit'), (req: AuthedRequest, res) => {
  const schema = z.object({
    venueId: z.string().min(1),
    name: z.string().min(2).max(100),
    surface: z.string().max(80).default('Vinyl Indoor'),
    openTime: z.string().regex(/^\d{2}:\d{2}$/).default('08:00'),
    closeTime: z.string().regex(/^\d{2}:\d{2}$/).default('21:00'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Data lapangan tidak valid.' });

  const court: Court = {
    id: crypto.randomUUID(),
    organizationId: req.auth!.orgId,
    available: true,
    ...parsed.data,
  };
  db.data.courts.push(court);
  db.save();
  res.status(201).json({ court });
});

apiRouter.put('/courts/:id/toggle', requireAuth, requirePermission('operations', 'edit'), (req: AuthedRequest, res) => {
  const court = db.data.courts.find((c) => c.id === req.params.id && c.organizationId === req.auth!.orgId);
  if (!court) return res.status(404).json({ error: 'Lapangan tidak ditemukan.' });
  court.available = !court.available;
  db.save();
  res.json({ court });
});

apiRouter.post('/disciplinary', requireAuth, requirePermission('operations', 'edit'), (req: AuthedRequest, res) => {
  const schema = z.object({
    matchId: z.string().min(1),
    teamId: z.string().min(1),
    playerName: z.string().min(1).max(100),
    eventType: z.enum([
      'YELLOW_CARD',
      'RED_CARD',
      'YELLOW_RED_CARD',
      'DISQUALIFICATION',
      'TEAM_SANCTION',
      'PROTEST',
      'WALKOVER',
      'MATCH_INCIDENT',
    ]),
    description: z.string().min(3).max(500),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Data kejadian disiplin tidak valid.' });

  const match = db.data.matches.find((m) => m.id === parsed.data.matchId);
  if (!match || !assertTournamentInOrg(match.tournamentId, req.auth!.orgId)) {
    return res.status(404).json({ error: 'Pertandingan tidak ditemukan.' });
  }
  const team = db.data.teams.find((t) => t.id === parsed.data.teamId);

  const event = {
    id: crypto.randomUUID(),
    tournamentId: match.tournamentId,
    categoryId: match.categoryId,
    matchId: match.id,
    matchNumber: match.matchNumber,
    teamId: parsed.data.teamId,
    teamName: team?.name ?? 'Tim Peserta',
    playerName: parsed.data.playerName.trim(),
    eventType: parsed.data.eventType,
    description: parsed.data.description.trim(),
    resolved: parsed.data.eventType !== 'PROTEST',
    recordedBy: req.auth!.user.name,
    createdAt: new Date().toISOString(),
  };

  db.data.disciplinaryEvents.unshift(event);
  db.addAuditLog({
    organizationId: req.auth!.orgId,
    userId: req.auth!.user.id,
    userName: req.auth!.user.name,
    role: req.auth!.role,
    action: 'DISCIPLINARY_LOGGED',
    entityType: 'DisciplinaryEvent',
    entityId: event.id,
    details: `Mencatat ${event.eventType} pada Match #${match.matchNumber} (${event.teamName} - ${event.playerName}).`,
  });
  db.save();
  res.status(201).json({ event });
});

apiRouter.put('/disciplinary/:id/resolve', requireAuth, requirePermission('operations', 'full'), (req: AuthedRequest, res) => {
  const event = db.data.disciplinaryEvents.find((e) => e.id === req.params.id);
  if (!event || !assertTournamentInOrg(event.tournamentId, req.auth!.orgId)) {
    return res.status(404).json({ error: 'Catatan disiplin tidak ditemukan.' });
  }
  const note = String(req.body?.resolutionNote || 'Diselesaikan oleh komite pertandingan.').slice(0, 300);
  event.resolved = true;
  event.resolutionNote = note;
  db.save();
  res.json({ event });
});

// ===========================================================================
// MODULE 17 & 18 — REPORTS DATA, NOTIFICATIONS, AUDIT LOGS
// ===========================================================================
apiRouter.get('/reports/bundle/:categoryId', requireAuth, requirePermission('reports', 'view'), (req: AuthedRequest, res) => {
  const found = assertCategoryInOrg(req.params.categoryId, req.auth!.orgId);
  if (!found) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });

  const { category, tournament } = found;
  const teams = db.data.teams.filter((t) => t.categoryId === category.id);
  const teamIds = new Set(teams.map((t) => t.id));
  const athletes = db.data.athletes.filter((a) => teamIds.has(a.teamId));
  const latestDraw = getLatestDrawForCategory(category.id) ?? null;
  const matches = db.data.matches
    .filter((m) => m.categoryId === category.id)
    .sort((a, b) => a.matchNumber - b.matchNumber);
  const standings = latestDraw
    ? computePoolStandings({ category, pools: latestDraw.pools, teams, matches })
    : {};
  const bracket = db.data.brackets.find((b) => b.categoryId === category.id) ?? null;

  res.json({
    generatedAt: new Date().toISOString(),
    tournament,
    category,
    teams,
    athletes,
    draw: latestDraw,
    matches,
    standings,
    bracket,
  });
});

apiRouter.get('/notifications', requireAuth, (req: AuthedRequest, res) => {
  const notifications = db.data.notifications.filter((n) => n.organizationId === req.auth!.orgId);
  res.json({ notifications });
});

apiRouter.post('/notifications/mark-read', requireAuth, (req: AuthedRequest, res) => {
  db.data.notifications
    .filter((n) => n.organizationId === req.auth!.orgId)
    .forEach((n) => (n.read = true));
  db.save();
  res.json({ ok: true });
});

apiRouter.get('/audit-logs', requireAuth, (req: AuthedRequest, res) => {
  const logs = db.data.auditLogs.filter((l) => l.organizationId === req.auth!.orgId);
  res.json({ logs });
});

// ===========================================================================
// MODULE 16 — PUBLIC TOURNAMENT PORTAL API (No Login, Read-Only, No Private PII)
// ===========================================================================
apiRouter.get('/public/tournaments', (_req, res) => {
  const list = db.data.tournaments
    .filter((t) => t.publicEnabled)
    .map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      organizerName: t.organizerName,
      location: t.location,
      startDate: t.startDate,
      endDate: t.endDate,
      status: t.status,
      teamsCount: db.data.teams.filter((tm) => tm.tournamentId === t.id).length,
    }));
  res.json({ tournaments: list });
});

apiRouter.get('/public/tournaments/:slug', (req, res) => {
  const tournament = db.data.tournaments.find(
    (t) => t.slug === req.params.slug && t.publicEnabled
  );
  if (!tournament) {
    return res.status(404).json({ error: 'Turnamen publik tidak ditemukan.' });
  }

  const categories = db.data.categories.filter((c) => c.tournamentId === tournament.id);
  const categoryBundles = categories.map((cat) => {
    // Strip private phone/contact details from public teams
    const teams = db.data.teams
      .filter((t) => t.categoryId === cat.id && t.registrationStatus === 'VERIFIED')
      .map((t) => ({
        id: t.id,
        name: t.name,
        shortName: t.shortName,
        clubOrigin: t.clubOrigin,
        coachName: t.coachName,
        seedNumber: t.seedNumber,
        rosterCount: db.data.athletes.filter((a) => a.teamId === t.id).length,
      }));
    const fullTeams = db.data.teams.filter((t) => t.categoryId === cat.id);
    const draw = getLatestDrawForCategory(cat.id) ?? null;
    const matches = db.data.matches
      .filter((m) => m.categoryId === cat.id)
      .sort((a, b) => a.matchNumber - b.matchNumber);
    const standings = draw
      ? computePoolStandings({ category: cat, pools: draw.pools, teams: fullTeams, matches })
      : {};
    const bracket = db.data.brackets.find((b) => b.categoryId === cat.id) ?? null;

    return {
      category: cat,
      teams,
      draw,
      matches,
      standings,
      bracket,
    };
  });

  res.json({
    updatedAt: new Date().toISOString(),
    tournament,
    categories: categoryBundles,
  });
});
