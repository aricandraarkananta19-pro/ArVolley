import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AppNotification,
  Athlete,
  AuditLog,
  Bracket,
  Category,
  Court,
  DisciplinaryEvent,
  DrawRecord,
  Match,
  MatchResultHistory,
  Organization,
  OrganizationMember,
  Referee,
  RoleType,
  Team,
  Tournament,
  User,
  Venue,
} from '../../src/types/volley.ts';
import { createInitialSeedState } from './seedData.ts';

export interface StoredUser extends User {
  passwordHash: string;
  passwordSalt: string;
}

export interface UserSession {
  token: string;
  userId: string;
  activeOrganizationId: string;
  effectiveRole?: RoleType; // Optional role override for Super Admin/Owner previewing RBAC
  createdAt: string;
  lastActiveAt: string;
  userAgent: string;
}

export interface DatabaseState {
  users: StoredUser[];
  sessions: UserSession[];
  organizations: Organization[];
  organizationMembers: OrganizationMember[];
  tournaments: Tournament[];
  categories: Category[];
  teams: Team[];
  athletes: Athlete[];
  draws: DrawRecord[];
  venues: Venue[];
  courts: Court[];
  referees: Referee[];
  matches: Match[];
  matchResultHistory: MatchResultHistory[];
  brackets: Bracket[];
  disciplinaryEvents: DisciplinaryEvent[];
  notifications: AppNotification[];
  auditLogs: AuditLog[];
}

// ---------------------------------------------------------------------------
// Password Hashing (scrypt + timingSafeEqual)
// ---------------------------------------------------------------------------
export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const stored = Buffer.from(hash, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

// ---------------------------------------------------------------------------
// RBAC Permission Matrix (PRD Bab 4.2)
// ---------------------------------------------------------------------------
export type PermissionModule =
  | 'organizations'
  | 'tournament'
  | 'teams'
  | 'drawing'
  | 'schedule'
  | 'score'
  | 'standings'
  | 'bracket'
  | 'reports'
  | 'user_access'
  | 'operations';

export type PermissionAction = 'view' | 'edit' | 'full';

const ROLE_MATRIX: Record<RoleType, Record<PermissionModule, PermissionAction | 'none'>> = {
  SUPER_ADMIN: {
    organizations: 'full',
    tournament: 'full',
    teams: 'full',
    drawing: 'full',
    schedule: 'full',
    score: 'full',
    standings: 'full',
    bracket: 'full',
    reports: 'full',
    user_access: 'full',
    operations: 'full',
  },
  ORG_OWNER: {
    organizations: 'full',
    tournament: 'full',
    teams: 'full',
    drawing: 'full',
    schedule: 'full',
    score: 'full',
    standings: 'full',
    bracket: 'full',
    reports: 'full',
    user_access: 'full',
    operations: 'full',
  },
  TOURNAMENT_ADMIN: {
    organizations: 'view',
    tournament: 'full',
    teams: 'full',
    drawing: 'full',
    schedule: 'full',
    score: 'full',
    standings: 'full',
    bracket: 'full',
    reports: 'full',
    user_access: 'edit',
    operations: 'full',
  },
  TOURNAMENT_OPERATOR: {
    organizations: 'view',
    tournament: 'view',
    teams: 'edit',
    drawing: 'view',
    schedule: 'edit',
    score: 'edit',
    standings: 'view',
    bracket: 'view',
    reports: 'view',
    user_access: 'none',
    operations: 'edit',
  },
  SCORE_OPERATOR: {
    organizations: 'none',
    tournament: 'view',
    teams: 'view',
    drawing: 'none',
    schedule: 'view',
    score: 'edit',
    standings: 'view',
    bracket: 'view',
    reports: 'none',
    user_access: 'none',
    operations: 'view',
  },
  REFEREE: {
    organizations: 'none',
    tournament: 'view',
    teams: 'view',
    drawing: 'none',
    schedule: 'view',
    score: 'edit',
    standings: 'view',
    bracket: 'view',
    reports: 'none',
    user_access: 'none',
    operations: 'view',
  },
};

const LEVEL_RANK: Record<PermissionAction | 'none', number> = {
  none: 0,
  view: 1,
  edit: 2,
  full: 3,
};

export function hasPermission(
  role: RoleType,
  module: PermissionModule,
  required: PermissionAction
): boolean {
  const granted = ROLE_MATRIX[role]?.[module] ?? 'none';
  return LEVEL_RANK[granted] >= LEVEL_RANK[required];
}

// ---------------------------------------------------------------------------
// Persistent Relational Store for ArVolley by ARDEV (JSON file backed in /tmp)
// ---------------------------------------------------------------------------
const DATA_FILE = path.resolve('/tmp', 'volley_manager_db_v2.json');

class VolleyStore {
  private state: DatabaseState;

  constructor() {
    this.state = this.loadOrSeed();
  }

  private applyEnvAdminPasscode(state: DatabaseState): boolean {
    const passcode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
    if (!passcode || passcode.length < 6) return false;
    const targets = state.users.filter(
      (u) => u.id === 'usr-owner-01' || u.id === 'usr-admin-02'
    );
    if (targets.length === 0) return false;
    for (const u of targets) {
      const { hash, salt } = hashPassword(passcode);
      u.passwordHash = hash;
      u.passwordSalt = salt;
    }
    return true;
  }

  private loadOrSeed(): DatabaseState {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as DatabaseState;
        if (parsed && Array.isArray(parsed.organizations) && parsed.organizations.length > 0) {
          if (this.applyEnvAdminPasscode(parsed)) {
            this.persist(parsed);
          }
          return parsed;
        }
      }
    } catch {
      // Fall back to fresh seed on corrupt state
    }
    const seeded = createInitialSeedState();
    this.applyEnvAdminPasscode(seeded);
    this.persist(seeded);
    return seeded;
  }

  public get data(): DatabaseState {
    return this.state;
  }

  public save(): void {
    this.persist(this.state);
  }

  public resetToSeed(): void {
    this.state = createInitialSeedState();
    this.applyEnvAdminPasscode(this.state);
    this.persist(this.state);
  }

  private persist(state: DatabaseState): void {
    try {
      const tmp = `${DATA_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state), 'utf-8');
      fs.renameSync(tmp, DATA_FILE);
    } catch {
      // Keep running in memory if /tmp write fails
    }
  }

  public addAuditLog(entry: Omit<AuditLog, 'id' | 'createdAt'>): void {
    this.state.auditLogs.unshift({
      ...entry,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    });
    if (this.state.auditLogs.length > 500) {
      this.state.auditLogs.length = 500;
    }
  }

  public addNotification(entry: Omit<AppNotification, 'id' | 'createdAt' | 'read'>): void {
    this.state.notifications.unshift({
      ...entry,
      id: crypto.randomUUID(),
      read: false,
      createdAt: new Date().toISOString(),
    });
    if (this.state.notifications.length > 200) {
      this.state.notifications.length = 200;
    }
  }

  public sanitizeUser(u: StoredUser): User {
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      avatarInitials: u.avatarInitials,
      createdAt: u.createdAt,
    };
  }
}

export const db = new VolleyStore();
