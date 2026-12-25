import crypto from 'crypto';
import type {
  Bracket,
  BracketSlot,
  Category,
  Court,
  DisciplinaryEvent,
  DrawingMethod,
  Match,
  MatchRulesConfig,
  MatchSet,
  MatchStage,
  Pool,
  QualificationPreview,
  ScheduleConflict,
  SchedulingStrategy,
  StandingRow,
  Team,
  TieBreakCriterion,
} from '../../src/types/volley.ts';

// ---------------------------------------------------------------------------
// Seeded PRNG (Mulberry32) for traceable, deterministic Drawing Engine
// ---------------------------------------------------------------------------
function hashSeedToUint32(seed: string): number {
  const digest = crypto.createHash('sha256').update(seed).digest();
  return digest.readUInt32BE(0);
}

function createPrng(seed: string): () => number {
  let state = hashSeedToUint32(seed) || 1;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithPrng<T>(items: T[], rand: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function poolLabel(index: number): string {
  // Supports up to 26+ pools: Pool A .. Pool Z, Pool AA ...
  if (index < 26) {
    return `Pool ${String.fromCharCode(65 + index)}`;
  }
  const first = String.fromCharCode(65 + Math.floor(index / 26) - 1);
  const second = String.fromCharCode(65 + (index % 26));
  return `Pool ${first}${second}`;
}

// ---------------------------------------------------------------------------
// MODULE 06 — DRAWING ENGINE (Random, Seeded Pots, Snake, Manual)
// ---------------------------------------------------------------------------
export function runDrawingEngine(params: {
  categoryId: string;
  drawId: string;
  teams: Team[];
  poolCount: number;
  method: DrawingMethod;
  randomSeed?: string;
  manualAssignments?: Record<string, number>; // teamId -> poolIndex
}): { pools: Pool[]; randomSeed: string } {
  const { categoryId, drawId, teams, method, manualAssignments } = params;
  const poolCount = Math.max(1, Math.min(params.poolCount, Math.max(1, teams.length)));
  const randomSeed =
    params.randomSeed?.trim() || `AV-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const rand = createPrng(randomSeed);

  const buckets: string[][] = Array.from({ length: poolCount }, () => []);

  if (method === 'MANUAL' && manualAssignments) {
    const assigned = new Set<string>();
    for (const team of teams) {
      const idx = manualAssignments[team.id];
      if (typeof idx === 'number' && idx >= 0 && idx < poolCount) {
        buckets[idx].push(team.id);
        assigned.add(team.id);
      }
    }
    // Any unassigned teams get balanced into smallest pools
    for (const team of teams) {
      if (!assigned.has(team.id)) {
        let minIdx = 0;
        for (let i = 1; i < poolCount; i++) {
          if (buckets[i].length < buckets[minIdx].length) minIdx = i;
        }
        buckets[minIdx].push(team.id);
      }
    }
  } else if (method === 'SEEDED') {
    // Sort by seedNumber ascending (unseeded shuffled at end)
    const seeded = [...teams]
      .filter((t) => t.seedNumber !== null && t.seedNumber > 0)
      .sort((a, b) => (a.seedNumber ?? 9999) - (b.seedNumber ?? 9999));
    const unseeded = shuffleWithPrng(
      teams.filter((t) => t.seedNumber === null || t.seedNumber <= 0),
      rand
    );
    const ordered = [...seeded, ...unseeded];

    // Divide into pots of size `poolCount`, shuffle each pot, distribute 1 per pool
    for (let offset = 0; offset < ordered.length; offset += poolCount) {
      const pot = ordered.slice(offset, offset + poolCount);
      const shuffledPot = shuffleWithPrng(pot, rand);
      const poolIndices = shuffleWithPrng(
        Array.from({ length: poolCount }, (_, i) => i),
        rand
      );
      shuffledPot.forEach((team, idx) => {
        buckets[poolIndices[idx]].push(team.id);
      });
    }
  } else if (method === 'SNAKE') {
    // Sort by seedNumber ascending, unseeded shuffled
    const seeded = [...teams]
      .filter((t) => t.seedNumber !== null && t.seedNumber > 0)
      .sort((a, b) => (a.seedNumber ?? 9999) - (b.seedNumber ?? 9999));
    const unseeded = shuffleWithPrng(
      teams.filter((t) => t.seedNumber === null || t.seedNumber <= 0),
      rand
    );
    const ordered = [...seeded, ...unseeded];
    ordered.forEach((team, idx) => {
      const row = Math.floor(idx / poolCount);
      const col = idx % poolCount;
      const poolIdx = row % 2 === 0 ? col : poolCount - 1 - col;
      buckets[poolIdx].push(team.id);
    });
  } else {
    // RANDOM
    const shuffled = shuffleWithPrng(teams, rand);
    shuffled.forEach((team, idx) => {
      buckets[idx % poolCount].push(team.id);
    });
  }

  // Integrity check: no duplicate teams, no missing teams
  const seen = new Set<string>();
  for (const b of buckets) {
    for (const id of b) {
      if (seen.has(id)) {
        throw new Error(`Integrity error: duplicate team ${id} in drawing`);
      }
      seen.add(id);
    }
  }
  if (seen.size !== teams.length) {
    throw new Error(`Integrity error: expected ${teams.length} teams, allocated ${seen.size}`);
  }

  const pools: Pool[] = buckets.map((teamIds, idx) => ({
    id: crypto.randomUUID(),
    categoryId,
    drawId,
    name: poolLabel(idx),
    teamIds,
  }));

  return { pools, randomSeed };
}

// ---------------------------------------------------------------------------
// MODULE 07 — FIXTURE GENERATOR (Circle Method Round Robin + Multi-Court)
// ---------------------------------------------------------------------------
export interface RawPairing {
  poolId: string | null;
  poolName: string | null;
  roundNumber: number;
  teamAId: string;
  teamBId: string;
}

export function generateRoundRobinPairs(
  pools: Pool[],
  isDouble: boolean
): RawPairing[] {
  const allPairs: RawPairing[] = [];

  for (const pool of pools) {
    const ids = [...pool.teamIds];
    if (ids.length < 2) continue;

    const hasBye = ids.length % 2 === 1;
    const list: Array<string | null> = hasBye ? [...ids, null] : [...ids];
    const n = list.length;
    const rounds = n - 1;
    const half = n / 2;

    const firstLeg: RawPairing[] = [];
    const rotating = list.slice(1);

    for (let r = 0; r < rounds; r++) {
      const roundList = [list[0], ...rotating];
      for (let i = 0; i < half; i++) {
        const home = roundList[i];
        const away = roundList[n - 1 - i];
        if (home !== null && away !== null) {
          // Alternate home/away for balance
          const swap = r % 2 === 1 && i === 0;
          firstLeg.push({
            poolId: pool.id,
            poolName: pool.name,
            roundNumber: r + 1,
            teamAId: swap ? away : home,
            teamBId: swap ? home : away,
          });
        }
      }
      // Rotate clockwise
      const last = rotating.pop()!;
      rotating.unshift(last);
    }

    allPairs.push(...firstLeg);

    if (isDouble) {
      for (const p of firstLeg) {
        allPairs.push({
          poolId: p.poolId,
          poolName: p.poolName,
          roundNumber: p.roundNumber + rounds,
          teamAId: p.teamBId,
          teamBId: p.teamAId,
        });
      }
    }
  }

  // Interleave by roundNumber across pools so pools play evenly
  allPairs.sort((a, b) => {
    if (a.roundNumber !== b.roundNumber) return a.roundNumber - b.roundNumber;
    return (a.poolName ?? '').localeCompare(b.poolName ?? '');
  });

  return allPairs;
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function formatMinutes(total: number): string {
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function addDays(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export interface FixtureScheduleConfig {
  tournamentId: string;
  categoryId: string;
  courts: Court[];
  startDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm daily close
  matchDurationMinutes: number;
  intervalMinutes: number;
  minRestMinutes: number;
  breakStart?: string; // HH:mm
  breakEnd?: string; // HH:mm
  strategy: SchedulingStrategy;
  startingMatchNumber?: number;
}

export function scheduleFixtures(
  pairings: RawPairing[],
  config: FixtureScheduleConfig
): { matches: Match[]; conflicts: ScheduleConflict[] } {
  const activeCourts = config.courts.filter((c) => c.available);
  if (activeCourts.length === 0) {
    return {
      matches: [],
      conflicts: [
        {
          type: 'COURT_CONFLICT',
          matchNumber: 1,
          message: 'Tidak ada lapangan aktif yang tersedia untuk penjadwalan.',
        },
      ],
    };
  }

  const slotStep = config.matchDurationMinutes + config.intervalMinutes;
  const dayStartMin = parseMinutes(config.startTime);
  const dayEndMin = parseMinutes(config.endTime);
  const breakStartMin = config.breakStart ? parseMinutes(config.breakStart) : null;
  const breakEndMin = config.breakEnd ? parseMinutes(config.breakEnd) : null;

  if (dayEndMin - dayStartMin < config.matchDurationMinutes) {
    return {
      matches: [],
      conflicts: [
        {
          type: 'OUTSIDE_HOURS',
          matchNumber: 1,
          message: 'Jam operasional harian lebih pendek daripada durasi satu pertandingan.',
        },
      ],
    };
  }

  // Track when each team last finished (in absolute minutes from startDate 00:00)
  const teamLastEnd = new Map<string, number>();
  // Track occupied slots per court: `${dayOffset}-${startMin}-${courtId}`
  const courtBusy = new Map<string, Array<{ start: number; end: number }>>();

  const remaining = [...pairings];
  const scheduled: Match[] = [];
  const conflicts: ScheduleConflict[] = [];
  let matchNum = config.startingMatchNumber ?? 1;

  // Build candidate time slots day by day up to 60 days
  let dayOffset = 0;
  let safetyCounter = 0;

  while (remaining.length > 0 && dayOffset < 60 && safetyCounter < 5000) {
    safetyCounter++;
    const currentDate = addDays(config.startDate, dayOffset);
    let cursor = dayStartMin;

    while (cursor + config.matchDurationMinutes <= dayEndMin && remaining.length > 0) {
      // Skip break window if match overlaps break
      if (
        breakStartMin !== null &&
        breakEndMin !== null &&
        cursor < breakEndMin &&
        cursor + config.matchDurationMinutes > breakStartMin
      ) {
        cursor = breakEndMin;
        continue;
      }

      const absStart = dayOffset * 1440 + cursor;
      const absEnd = absStart + config.matchDurationMinutes;

      // Try to assign up to activeCourts.length matches at this time slot
      const usedTeamsInSlot = new Set<string>();

      for (const court of activeCourts) {
        if (remaining.length === 0) break;
        const courtOpen = parseMinutes(court.openTime);
        const courtClose = parseMinutes(court.closeTime);
        if (cursor < courtOpen || cursor + config.matchDurationMinutes > courtClose) {
          continue;
        }

        const cBusy = courtBusy.get(court.id) ?? [];
        const isCourtTaken = cBusy.some((b) => absStart < b.end && absEnd > b.start);
        if (isCourtTaken) continue;

        // Pick best eligible match according to strategy
        let chosenIdx = -1;
        let bestRestScore = -1;

        for (let i = 0; i < remaining.length; i++) {
          const p = remaining[i];
          if (usedTeamsInSlot.has(p.teamAId) || usedTeamsInSlot.has(p.teamBId)) continue;

          const lastA = teamLastEnd.get(p.teamAId);
          const lastB = teamLastEnd.get(p.teamBId);
          const restA = lastA === undefined ? 999999 : absStart - lastA;
          const restB = lastB === undefined ? 999999 : absStart - lastB;

          if (restA < config.minRestMinutes || restB < config.minRestMinutes) {
            continue;
          }

          if (config.strategy === 'BALANCED_REST') {
            const minTeamRest = Math.min(restA, restB);
            if (minTeamRest > bestRestScore) {
              bestRestScore = minTeamRest;
              chosenIdx = i;
            }
          } else {
            // MINIMIZE_DURATION or MAXIMIZE_COURTS picks earliest valid match
            chosenIdx = i;
            break;
          }
        }

        if (chosenIdx !== -1) {
          const picked = remaining.splice(chosenIdx, 1)[0];
          usedTeamsInSlot.add(picked.teamAId);
          usedTeamsInSlot.add(picked.teamBId);
          teamLastEnd.set(picked.teamAId, absEnd);
          teamLastEnd.set(picked.teamBId, absEnd);
          cBusy.push({ start: absStart, end: absEnd + config.intervalMinutes });
          courtBusy.set(court.id, cBusy);

          scheduled.push({
            id: crypto.randomUUID(),
            tournamentId: config.tournamentId,
            categoryId: config.categoryId,
            poolId: picked.poolId,
            poolName: picked.poolName,
            bracketSlotId: null,
            matchNumber: matchNum++,
            roundNumber: picked.roundNumber,
            stage: 'POOL',
            teamAId: picked.teamAId,
            teamBId: picked.teamBId,
            date: currentDate,
            startTime: formatMinutes(cursor),
            endTime: formatMinutes(cursor + config.matchDurationMinutes),
            courtId: court.id,
            courtName: court.name,
            refereeId: null,
            refereeName: null,
            status: 'SCHEDULED',
            sets: [],
            setsWonA: 0,
            setsWonB: 0,
            winnerId: null,
            isWalkover: false,
          });
        }
      }

      cursor += slotStep;
    }

    dayOffset++;
  }

  if (remaining.length > 0) {
    conflicts.push({
      type: 'OUTSIDE_HOURS',
      matchNumber: matchNum,
      message: `${remaining.length} pertandingan tidak dapat dijadwalkan dalam batas 60 hari dengan konfigurasi jam operasional dan jeda saat ini.`,
    });
  }

  const verifiedConflicts = detectScheduleConflicts(scheduled, config.minRestMinutes);
  return { matches: scheduled, conflicts: [...conflicts, ...verifiedConflicts] };
}

export function detectScheduleConflicts(
  matches: Match[],
  minRestMinutes: number
): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];
  const active = matches.filter(
    (m) => m.status !== 'CANCELLED' && m.status !== 'POSTPONED' && m.date && m.startTime && m.endTime
  );

  const toAbs = (date: string, time: string) => {
    const dayNum = Math.floor(new Date(`${date}T00:00:00Z`).getTime() / 86400000);
    return dayNum * 1440 + parseMinutes(time);
  };

  for (let i = 0; i < active.length; i++) {
    const a = active[i];
    const aStart = toAbs(a.date, a.startTime);
    const aEnd = toAbs(a.date, a.endTime);

    for (let j = i + 1; j < active.length; j++) {
      const b = active[j];
      const bStart = toAbs(b.date, b.startTime);
      const bEnd = toAbs(b.date, b.endTime);
      const overlaps = aStart < bEnd && bStart < aEnd;

      // Court overlap
      if (overlaps && a.courtId && b.courtId && a.courtId === b.courtId) {
        conflicts.push({
          type: 'COURT_CONFLICT',
          matchNumber: b.matchNumber,
          message: `Bentrok lapangan ${a.courtName ?? a.courtId} antara Match #${a.matchNumber} dan #${b.matchNumber} (${a.date} ${a.startTime}).`,
        });
      }

      // Referee overlap
      if (overlaps && a.refereeId && b.refereeId && a.refereeId === b.refereeId) {
        conflicts.push({
          type: 'REFEREE_CONFLICT',
          matchNumber: b.matchNumber,
          message: `Wasit ${a.refereeName ?? a.refereeId} ditugaskan bersamaan pada Match #${a.matchNumber} dan #${b.matchNumber}.`,
        });
      }

      // Team overlap or rest violation
      const aTeams = [a.teamAId, a.teamBId].filter(Boolean);
      const bTeams = [b.teamAId, b.teamBId].filter(Boolean);
      const sharedTeam = aTeams.find((id) => bTeams.includes(id));

      if (sharedTeam) {
        if (overlaps) {
          conflicts.push({
            type: 'TEAM_CONFLICT',
            matchNumber: b.matchNumber,
            message: `Tim bermain bersamaan pada Match #${a.matchNumber} dan #${b.matchNumber}.`,
          });
        } else {
          const gap = aEnd <= bStart ? bStart - aEnd : aStart - bEnd;
          if (gap < minRestMinutes) {
            conflicts.push({
              type: 'REST_VIOLATION',
              matchNumber: b.matchNumber,
              message: `Jeda istirahat tim kurang dari ${minRestMinutes} menit antara Match #${a.matchNumber} dan #${b.matchNumber} (${gap} menit).`,
            });
          }
        }
      }
    }
  }

  return conflicts;
}

// ---------------------------------------------------------------------------
// MODULE 09 & 10 — SCORE VALIDATION & POINT ENGINE
// ---------------------------------------------------------------------------
export interface ScoreValidationResult {
  valid: boolean;
  errors: string[];
  setsWonA: number;
  setsWonB: number;
  winnerSide: 'A' | 'B' | null;
  matchComplete: boolean;
}

export function validateVolleyballScore(
  sets: MatchSet[],
  rules: MatchRulesConfig,
  requireComplete = true
): ScoreValidationResult {
  const errors: string[] = [];
  const maxSets = rules.matchFormat === 'BEST_OF_3' ? 3 : 5;
  const setsToWin = rules.matchFormat === 'BEST_OF_3' ? 2 : 3;

  if (sets.length === 0) {
    return {
      valid: false,
      errors: ['Minimal 1 set harus diisi.'],
      setsWonA: 0,
      setsWonB: 0,
      winnerSide: null,
      matchComplete: false,
    };
  }

  if (sets.length > maxSets) {
    errors.push(`Jumlah set melebihi batas maksimal (${maxSets} set untuk ${rules.matchFormat}).`);
  }

  let setsWonA = 0;
  let setsWonB = 0;
  let decidedEarly = false;

  for (let i = 0; i < sets.length; i++) {
    const s = sets[i];
    const setNum = i + 1;
    const isDeciding = setNum === maxSets;
    const target = isDeciding ? rules.decidingSetTarget : rules.regularSetTarget;
    const minDiff = rules.minPointDiff;

    if (decidedEarly) {
      errors.push(`Set ${setNum} tidak valid karena pertandingan sudah selesai di set sebelumnya.`);
      continue;
    }

    if (s.scoreA < 0 || s.scoreB < 0 || !Number.isInteger(s.scoreA) || !Number.isInteger(s.scoreB)) {
      errors.push(`Skor Set ${setNum} harus berupa bilangan bulat non-negatif.`);
      continue;
    }

    const high = Math.max(s.scoreA, s.scoreB);
    const low = Math.min(s.scoreA, s.scoreB);
    const diff = high - low;

    // For live partial set (only allowed if requireComplete is false and it's the last set)
    const isLastSet = i === sets.length - 1;
    const setFinished =
      high >= target && diff >= minDiff && (high === target || diff === minDiff);

    if (!setFinished) {
      if (!requireComplete && isLastSet) {
        // Live in-progress set is acceptable when saving LIVE score
        continue;
      }
      if (high < target) {
        errors.push(`Set ${setNum} (${s.scoreA}-${s.scoreB}): pemenang harus mencapai minimal ${target} poin.`);
      } else if (diff < minDiff) {
        errors.push(`Set ${setNum} (${s.scoreA}-${s.scoreB}): kemenangan wajib selisih minimal ${minDiff} poin (deuce).`);
      } else if (high > target && diff > minDiff) {
        errors.push(`Set ${setNum} (${s.scoreA}-${s.scoreB}): skor deuce di atas ${target} harus berakhir dengan selisih tepat ${minDiff} poin.`);
      }
      continue;
    }

    if (s.scoreA > s.scoreB) setsWonA++;
    else setsWonB++;

    if (setsWonA === setsToWin || setsWonB === setsToWin) {
      decidedEarly = true;
    }
  }

  const matchComplete = setsWonA === setsToWin || setsWonB === setsToWin;
  if (requireComplete && !matchComplete) {
    errors.push(`Pertandingan belum selesai: pemenang harus memenangkan ${setsToWin} set.`);
  }

  const winnerSide: 'A' | 'B' | null =
    setsWonA === setsToWin ? 'A' : setsWonB === setsToWin ? 'B' : null;

  return {
    valid: errors.length === 0,
    errors,
    setsWonA,
    setsWonB,
    winnerSide,
    matchComplete,
  };
}

export function calculateMatchPoints(
  setsWonA: number,
  setsWonB: number,
  rules: MatchRulesConfig
): { pointsA: number; pointsB: number } {
  const p = rules.pointRules;
  if (rules.matchFormat === 'BEST_OF_3') {
    if (setsWonA === 2 && setsWonB === 0) return { pointsA: p.win20, pointsB: p.loss02 };
    if (setsWonA === 2 && setsWonB === 1) return { pointsA: p.win21, pointsB: p.loss12 };
    if (setsWonB === 2 && setsWonA === 0) return { pointsA: p.loss02, pointsB: p.win20 };
    if (setsWonB === 2 && setsWonA === 1) return { pointsA: p.loss12, pointsB: p.win21 };
    return { pointsA: 0, pointsB: 0 };
  }

  // Default Best of 5 (FIVB standard: 3-0 / 3-1 => 3/0, 3-2 => 2/1)
  if (setsWonA === 3 && setsWonB === 0) return { pointsA: p.win30, pointsB: p.loss03 };
  if (setsWonA === 3 && setsWonB === 1) return { pointsA: p.win31, pointsB: p.loss13 };
  if (setsWonA === 3 && setsWonB === 2) return { pointsA: p.win32, pointsB: p.loss23 };
  if (setsWonB === 3 && setsWonA === 0) return { pointsA: p.loss03, pointsB: p.win30 };
  if (setsWonB === 3 && setsWonA === 1) return { pointsA: p.loss13, pointsB: p.win31 };
  if (setsWonB === 3 && setsWonA === 2) return { pointsA: p.loss23, pointsB: p.win32 };
  return { pointsA: 0, pointsB: 0 };
}

// ---------------------------------------------------------------------------
// MODULE 11 — STANDINGS & RANKING ENGINE (Source of Truth from Approved Matches)
// ---------------------------------------------------------------------------
function safeRatio(numerator: number, denominator: number): number | null {
  if (denominator === 0) {
    return numerator > 0 ? null : 0; // null = MAX (infinite ratio per FIVB)
  }
  return Number((numerator / denominator).toFixed(4));
}

function compareRatio(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1; // MAX beats any finite number
  if (b === null) return -1;
  return a - b;
}

export function computePoolStandings(params: {
  category: Category;
  pools: Pool[];
  teams: Team[];
  matches: Match[];
}): Record<string, StandingRow[]> {
  const { category, pools, teams, matches } = params;
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const result: Record<string, StandingRow[]> = {};

  // Only APPROVED or WALKOVER official pool matches affect standings
  const officialPoolMatches = matches.filter(
    (m) =>
      m.categoryId === category.id &&
      m.stage === 'POOL' &&
      (m.status === 'APPROVED' || m.status === 'WALKOVER') &&
      m.teamAId &&
      m.teamBId &&
      m.winnerId
  );

  for (const pool of pools) {
    const poolMatches = officialPoolMatches.filter((m) => m.poolId === pool.id);
    const stats = new Map<string, StandingRow>();

    for (const tid of pool.teamIds) {
      const team = teamMap.get(tid);
      if (!team) continue;
      stats.set(tid, {
        rank: 1,
        teamId: tid,
        teamName: team.name,
        teamShortName: team.shortName,
        poolId: pool.id,
        poolName: pool.name,
        played: 0,
        won: 0,
        lost: 0,
        setsWon: 0,
        setsLost: 0,
        setRatio: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        pointsRatio: 0,
        matchPoints: 0,
        qualified: false,
      });
    }

    for (const m of poolMatches) {
      const rowA = stats.get(m.teamAId!);
      const rowB = stats.get(m.teamBId!);
      if (!rowA || !rowB) continue;

      const ptsA = m.sets.reduce((acc, s) => acc + s.scoreA, 0);
      const ptsB = m.sets.reduce((acc, s) => acc + s.scoreB, 0);
      const { pointsA, pointsB } = calculateMatchPoints(m.setsWonA, m.setsWonB, category.rules);

      rowA.played++;
      rowB.played++;
      if (m.winnerId === rowA.teamId) {
        rowA.won++;
        rowB.lost++;
      } else {
        rowB.won++;
        rowA.lost++;
      }

      rowA.setsWon += m.setsWonA;
      rowA.setsLost += m.setsWonB;
      rowB.setsWon += m.setsWonB;
      rowB.setsLost += m.setsWonA;

      rowA.pointsFor += ptsA;
      rowA.pointsAgainst += ptsB;
      rowB.pointsFor += ptsB;
      rowB.pointsAgainst += ptsA;

      rowA.matchPoints += pointsA;
      rowB.matchPoints += pointsB;
    }

    const rows = Array.from(stats.values()).map((r) => ({
      ...r,
      setRatio: safeRatio(r.setsWon, r.setsLost),
      pointsRatio: safeRatio(r.pointsFor, r.pointsAgainst),
    }));

    // Head-to-head helper (supports 2-team or mini-table for 3+ tied teams)
    const getHeadToHeadScore = (teamA: string, teamB: string): number => {
      let winsA = 0;
      let winsB = 0;
      for (const m of poolMatches) {
        if (
          (m.teamAId === teamA && m.teamBId === teamB) ||
          (m.teamAId === teamB && m.teamBId === teamA)
        ) {
          if (m.winnerId === teamA) winsA++;
          else if (m.winnerId === teamB) winsB++;
        }
      }
      return winsA - winsB;
    };

    const criteria: TieBreakCriterion[] =
      category.rules.tieBreakOrder.length > 0
        ? category.rules.tieBreakOrder
        : ['MATCH_POINTS', 'MATCHES_WON', 'SET_RATIO', 'POINTS_RATIO', 'HEAD_TO_HEAD'];

    rows.sort((a, b) => {
      for (const c of criteria) {
        let diff = 0;
        if (c === 'MATCH_POINTS') diff = b.matchPoints - a.matchPoints;
        else if (c === 'MATCHES_WON') diff = b.won - a.won;
        else if (c === 'SET_RATIO') diff = compareRatio(b.setRatio, a.setRatio);
        else if (c === 'POINTS_RATIO') diff = compareRatio(b.pointsRatio, a.pointsRatio);
        else if (c === 'HEAD_TO_HEAD') diff = getHeadToHeadScore(b.teamId, a.teamId);
        if (diff !== 0) return diff;
      }
      return a.teamName.localeCompare(b.teamName);
    });

    const directQuota =
      category.qualificationMode === 'TOP_1' || category.qualificationMode === 'TOP_1_PLUS_BEST_RUNNER_UP'
        ? 1
        : category.qualificationMode === 'TOP_3'
        ? 3
        : category.qualificationMode === 'TOP_4'
        ? 4
        : category.qualifiersPerPool || 2;

    rows.forEach((r, idx) => {
      r.rank = idx + 1;
      r.qualified = r.rank <= directQuota;
      if (r.qualified) {
        r.qualificationNote = `Lolos Langsung (Peringkat ${r.rank})`;
      }
    });

    result[pool.id] = rows;
  }

  return result;
}

// ---------------------------------------------------------------------------
// MODULE 12 — QUALIFICATION ENGINE
// ---------------------------------------------------------------------------
export function computeQualificationPreview(params: {
  category: Category;
  pools: Pool[];
  teams: Team[];
  matches: Match[];
  disciplinaryEvents: DisciplinaryEvent[];
}): QualificationPreview {
  const { category, pools, teams, matches, disciplinaryEvents } = params;
  const poolMatches = matches.filter((m) => m.categoryId === category.id && m.stage === 'POOL');
  const pendingMatches = poolMatches.filter(
    (m) => m.status !== 'APPROVED' && m.status !== 'WALKOVER' && m.status !== 'CANCELLED'
  );
  const unresolvedProtests = disciplinaryEvents.filter(
    (e) => e.categoryId === category.id && e.eventType === 'PROTEST' && !e.resolved
  );

  const warnings: string[] = [];
  if (poolMatches.length === 0) {
    warnings.push('Belum ada jadwal pertandingan pool yang dibuat.');
  }
  if (pendingMatches.length > 0) {
    warnings.push(`Masih terdapat ${pendingMatches.length} pertandingan pool yang belum disahkan (Approved).`);
  }
  if (unresolvedProtests.length > 0) {
    warnings.push(`Terdapat ${unresolvedProtests.length} protes resmi yang belum diputuskan.`);
  }

  const standingsMap = computePoolStandings({ category, pools, teams, matches });

  const directQuota =
    category.qualificationMode === 'TOP_1' || category.qualificationMode === 'TOP_1_PLUS_BEST_RUNNER_UP'
      ? 1
      : category.qualificationMode === 'TOP_3'
      ? 3
      : category.qualificationMode === 'TOP_4'
      ? 4
      : category.qualifiersPerPool || 2;

  const qualified: QualificationPreview['qualifiedTeams'] = [];
  const thirdPlaceCandidates: StandingRow[] = [];
  const runnerUpCandidates: StandingRow[] = [];

  for (const pool of pools) {
    const rows = standingsMap[pool.id] ?? [];
    rows.slice(0, directQuota).forEach((r) => {
      qualified.push({
        seed: 0,
        teamId: r.teamId,
        teamName: r.teamName,
        teamShortName: r.teamShortName,
        poolName: r.poolName,
        poolRank: r.rank,
        matchPoints: r.matchPoints,
        setRatio: r.setRatio,
        pointsRatio: r.pointsRatio,
        basis: `Peringkat ${r.rank} ${r.poolName}`,
      });
    });

    if (category.qualificationMode === 'TOP_2_PLUS_BEST_THIRD' && rows[2]) {
      thirdPlaceCandidates.push(rows[2]);
    }
    if (category.qualificationMode === 'TOP_1_PLUS_BEST_RUNNER_UP' && rows[1]) {
      runnerUpCandidates.push(rows[1]);
    }
  }

  const sortWildcards = (list: StandingRow[]) =>
    [...list].sort((a, b) => {
      if (b.matchPoints !== a.matchPoints) return b.matchPoints - a.matchPoints;
      if (b.won !== a.won) return b.won - a.won;
      const sr = compareRatio(b.setRatio, a.setRatio);
      if (sr !== 0) return sr;
      return compareRatio(b.pointsRatio, a.pointsRatio);
    });

  if (category.qualificationMode === 'TOP_2_PLUS_BEST_THIRD') {
    const count = Math.max(1, category.bestThirdCount || 2);
    sortWildcards(thirdPlaceCandidates)
      .slice(0, count)
      .forEach((r, idx) => {
        qualified.push({
          seed: 0,
          teamId: r.teamId,
          teamName: r.teamName,
          teamShortName: r.teamShortName,
          poolName: r.poolName,
          poolRank: r.rank,
          matchPoints: r.matchPoints,
          setRatio: r.setRatio,
          pointsRatio: r.pointsRatio,
          basis: `Peringkat 3 Terbaik #${idx + 1} (${r.poolName})`,
        });
      });
  }

  if (category.qualificationMode === 'TOP_1_PLUS_BEST_RUNNER_UP') {
    const count = Math.max(1, category.bestThirdCount || 1);
    sortWildcards(runnerUpCandidates)
      .slice(0, count)
      .forEach((r, idx) => {
        qualified.push({
          seed: 0,
          teamId: r.teamId,
          teamName: r.teamName,
          teamShortName: r.teamShortName,
          poolName: r.poolName,
          poolRank: r.rank,
          matchPoints: r.matchPoints,
          setRatio: r.setRatio,
          pointsRatio: r.pointsRatio,
          basis: `Runner-Up Terbaik #${idx + 1} (${r.poolName})`,
        });
      });
  }

  // Assign seeds ordered by poolRank then performance
  qualified.sort((a, b) => {
    if (a.poolRank !== b.poolRank) return a.poolRank - b.poolRank;
    if (b.matchPoints !== a.matchPoints) return b.matchPoints - a.matchPoints;
    const sr = compareRatio(b.setRatio, a.setRatio);
    if (sr !== 0) return sr;
    return compareRatio(b.pointsRatio, a.pointsRatio);
  });

  qualified.forEach((q, idx) => {
    q.seed = idx + 1;
  });

  return {
    categoryId: category.id,
    allPoolMatchesApproved: poolMatches.length > 0 && pendingMatches.length === 0,
    pendingMatchesCount: pendingMatches.length,
    unresolvedProtestsCount: unresolvedProtests.length,
    warnings,
    qualifiedTeams: qualified,
  };
}

// ---------------------------------------------------------------------------
// MODULE 13 — KNOCKOUT BRACKET ENGINE (4 / 8 / 16 / 32 / 64 + BYE + 3rd Place)
// ---------------------------------------------------------------------------
function stageForBracketSize(remainingSlots: number): MatchStage {
  if (remainingSlots === 1) return 'FINAL';
  if (remainingSlots === 2) return 'SEMI_FINAL';
  if (remainingSlots === 4) return 'QUARTER_FINAL';
  if (remainingSlots === 8) return 'ROUND_OF_16';
  if (remainingSlots === 16) return 'ROUND_OF_32';
  return 'ROUND_OF_64';
}

function nextPowerOfTwo(n: number): number {
  let p = 2;
  while (p < n) p *= 2;
  return p;
}

export function generateKnockoutBracket(params: {
  tournamentId: string;
  categoryId: string;
  qualifiedTeams: Array<{
    teamId: string;
    teamName: string;
    poolName: string;
    poolRank: number;
    seed: number;
  }>;
  pairingMode: 'CROSS_POOL' | 'SEEDED' | 'MANUAL';
  includeThirdPlace: boolean;
  startDate: string;
  startingMatchNumber: number;
  defaultCourt?: Court | null;
}): { bracket: Bracket; matches: Match[] } {
  const {
    tournamentId,
    categoryId,
    qualifiedTeams,
    pairingMode,
    includeThirdPlace,
    startDate,
    defaultCourt,
  } = params;

  const count = Math.max(2, qualifiedTeams.length);
  const bracketSize = nextPowerOfTwo(count); // 2, 4, 8, 16, 32, 64
  const totalRounds = Math.log2(bracketSize);
  const bracketId = crypto.randomUUID();

  // Construct first-round pairings
  type PairEntry = {
    teamA: { id: string | null; label: string };
    teamB: { id: string | null; label: string };
  };
  const firstRoundPairs: PairEntry[] = [];

  if (pairingMode === 'CROSS_POOL' && bracketSize === 8 && qualifiedTeams.length === 8) {
    // Classic PRD 16-team / 4-pool Cross-Pool Quarter Final:
    // QF1: A1 vs B2, QF2: C1 vs D2, QF3: B1 vs A2, QF4: D1 vs C2
    const findByPoolRank = (poolLetter: string, rank: number) =>
      qualifiedTeams.find((q) => q.poolName === `Pool ${poolLetter}` && q.poolRank === rank);

    const classicPairs: Array<[string, number, string, number]> = [
      ['A', 1, 'B', 2],
      ['C', 1, 'D', 2],
      ['B', 1, 'A', 2],
      ['D', 1, 'C', 2],
    ];

    const allFound = classicPairs.every(
      ([pA, rA, pB, rB]) => findByPoolRank(pA, rA) && findByPoolRank(pB, rB)
    );

    if (allFound) {
      for (const [pA, rA, pB, rB] of classicPairs) {
        const a = findByPoolRank(pA, rA)!;
        const b = findByPoolRank(pB, rB)!;
        firstRoundPairs.push({
          teamA: { id: a.teamId, label: `${pA}${rA} · ${a.teamName}` },
          teamB: { id: b.teamId, label: `${pB}${rB} · ${b.teamName}` },
        });
      }
    }
  } else if (pairingMode === 'CROSS_POOL' && bracketSize === 4 && qualifiedTeams.length === 4) {
    // Classic 2-pool Cross-Pool Semi Final: A1 vs B2, B1 vs A2
    const findByPoolRank = (poolLetter: string, rank: number) =>
      qualifiedTeams.find((q) => q.poolName === `Pool ${poolLetter}` && q.poolRank === rank);
    const a1 = findByPoolRank('A', 1);
    const b2 = findByPoolRank('B', 2);
    const b1 = findByPoolRank('B', 1);
    const a2 = findByPoolRank('A', 2);
    if (a1 && b2 && b1 && a2) {
      firstRoundPairs.push(
        {
          teamA: { id: a1.teamId, label: `A1 · ${a1.teamName}` },
          teamB: { id: b2.teamId, label: `B2 · ${b2.teamName}` },
        },
        {
          teamA: { id: b1.teamId, label: `B1 · ${b1.teamName}` },
          teamB: { id: a2.teamId, label: `A2 · ${a2.teamName}` },
        }
      );
    }
  }

  // Fallback / Standard Seeded Pairing (1 vs N, 2 vs N-1, ...) with BYE support
  if (firstRoundPairs.length === 0) {
    const padded: Array<{ id: string | null; label: string }> = Array.from(
      { length: bracketSize },
      (_, idx) => {
        const q = qualifiedTeams[idx];
        return q
          ? { id: q.teamId, label: `#${q.seed} · ${q.teamName}` }
          : { id: null, label: 'BYE' };
      }
    );
    const numFirstMatches = bracketSize / 2;
    for (let i = 0; i < numFirstMatches; i++) {
      firstRoundPairs.push({
        teamA: padded[i],
        teamB: padded[bracketSize - 1 - i],
      });
    }
  }

  const slotsByRound: BracketSlot[][] = [];
  const generatedMatches: Match[] = [];
  let matchNum = params.startingMatchNumber;

  for (let r = 0; r < totalRounds; r++) {
    const slotsInRound = bracketSize / Math.pow(2, r + 1);
    const stage = stageForBracketSize(slotsInRound);
    const roundSlots: BracketSlot[] = [];

    for (let s = 0; s < slotsInRound; s++) {
      const slotId = crypto.randomUUID();
      const isFirst = r === 0;
      const pair = isFirst ? firstRoundPairs[s] : null;
      const isBye = isFirst && (!pair?.teamA.id || !pair?.teamB.id);
      const byeWinnerId = isBye ? pair?.teamA.id || pair?.teamB.id || null : null;

      let matchId: string | null = null;
      if (!isBye) {
        matchId = crypto.randomUUID();
        const hour = 10 + ((r * 3 + s) % 8);
        generatedMatches.push({
          id: matchId,
          tournamentId,
          categoryId,
          poolId: null,
          poolName: null,
          bracketSlotId: slotId,
          matchNumber: matchNum++,
          roundNumber: r + 1,
          stage,
          teamAId: pair?.teamA.id ?? null,
          teamBId: pair?.teamB.id ?? null,
          teamALabel: pair?.teamA.label ?? `Pemenang ${stage} #${s * 2 + 1}`,
          teamBLabel: pair?.teamB.label ?? `Pemenang ${stage} #${s * 2 + 2}`,
          date: addDays(startDate, r),
          startTime: `${String(hour).padStart(2, '0')}:00`,
          endTime: `${String(hour + 1).padStart(2, '0')}:30`,
          courtId: defaultCourt?.id ?? null,
          courtName: defaultCourt?.name ?? 'Lapangan 1 (Utama)',
          refereeId: null,
          refereeName: null,
          status: pair?.teamA.id && pair?.teamB.id ? 'SCHEDULED' : 'SCHEDULED',
          sets: [],
          setsWonA: 0,
          setsWonB: 0,
          winnerId: null,
          isWalkover: false,
        });
      }

      roundSlots.push({
        id: slotId,
        bracketId,
        roundIndex: r,
        roundName: stage,
        slotOrder: s,
        matchId,
        teamAId: pair?.teamA.id ?? null,
        teamBId: pair?.teamB.id ?? null,
        teamALabel: pair?.teamA.label ?? 'TBD',
        teamBLabel: pair?.teamB.label ?? 'TBD',
        winnerId: byeWinnerId,
        nextSlotId: null,
        nextSlotSide: null,
        isBye,
      });
    }

    slotsByRound.push(roundSlots);
  }

  // Link nextSlotId for winner progression
  for (let r = 0; r < totalRounds - 1; r++) {
    const current = slotsByRound[r];
    const next = slotsByRound[r + 1];
    for (let s = 0; s < current.length; s++) {
      const targetSlot = next[Math.floor(s / 2)];
      current[s].nextSlotId = targetSlot.id;
      current[s].nextSlotSide = s % 2 === 0 ? 'A' : 'B';
    }
  }

  // Add Third Place Match if requested and we have at least 4 teams (Semi-Finals exist)
  const allSlots = slotsByRound.flat();
  if (includeThirdPlace && totalRounds >= 2) {
    const sfSlots = slotsByRound[totalRounds - 2];
    const thirdSlotId = crypto.randomUUID();
    const thirdMatchId = crypto.randomUUID();
    generatedMatches.push({
      id: thirdMatchId,
      tournamentId,
      categoryId,
      poolId: null,
      poolName: null,
      bracketSlotId: thirdSlotId,
      matchNumber: matchNum++,
      roundNumber: totalRounds,
      stage: 'THIRD_PLACE',
      teamAId: null,
      teamBId: null,
      teamALabel: 'Kalah SF 1',
      teamBLabel: 'Kalah SF 2',
      date: addDays(startDate, totalRounds - 1),
      startTime: '14:00',
      endTime: '15:30',
      courtId: defaultCourt?.id ?? null,
      courtName: defaultCourt?.name ?? 'Lapangan 1 (Utama)',
      refereeId: null,
      refereeName: null,
      status: 'SCHEDULED',
      sets: [],
      setsWonA: 0,
      setsWonB: 0,
      winnerId: null,
      isWalkover: false,
    });

    if (sfSlots[0]) {
      sfSlots[0].loserNextSlotId = thirdSlotId;
      sfSlots[0].loserNextSlotSide = 'A';
    }
    if (sfSlots[1]) {
      sfSlots[1].loserNextSlotId = thirdSlotId;
      sfSlots[1].loserNextSlotSide = 'B';
    }

    allSlots.push({
      id: thirdSlotId,
      bracketId,
      roundIndex: totalRounds - 1,
      roundName: 'THIRD_PLACE',
      slotOrder: 1,
      matchId: thirdMatchId,
      teamAId: null,
      teamBId: null,
      teamALabel: 'Kalah SF 1',
      teamBLabel: 'Kalah SF 2',
      winnerId: null,
      nextSlotId: null,
      nextSlotSide: null,
      isBye: false,
    });
  }

  const bracket: Bracket = {
    id: bracketId,
    categoryId,
    pairingMode,
    includeThirdPlace,
    locked: false,
    slots: allSlots,
    championId: null,
    runnerUpId: null,
    thirdPlaceId: null,
    createdAt: new Date().toISOString(),
  };

  // Auto-advance any BYE winners into round 2
  const teamNameLookup = new Map(qualifiedTeams.map((t) => [t.teamId, t.teamName]));
  for (const slot of allSlots) {
    if (slot.isBye && slot.winnerId && slot.nextSlotId) {
      applyWinnerProgression(
        bracket,
        generatedMatches,
        slot,
        slot.winnerId,
        null,
        teamNameLookup
      );
    }
  }

  return { bracket, matches: generatedMatches };
}

export function applyWinnerProgression(
  bracket: Bracket,
  matches: Match[],
  sourceSlot: BracketSlot,
  winnerId: string,
  loserId: string | null,
  teamNameLookup: Map<string, string>
): void {
  sourceSlot.winnerId = winnerId;
  const winnerName = teamNameLookup.get(winnerId) ?? 'Tim Lolos';

  if (sourceSlot.nextSlotId && sourceSlot.nextSlotSide) {
    const nextSlot = bracket.slots.find((s) => s.id === sourceSlot.nextSlotId);
    if (nextSlot) {
      if (sourceSlot.nextSlotSide === 'A') {
        nextSlot.teamAId = winnerId;
        nextSlot.teamALabel = winnerName;
      } else {
        nextSlot.teamBId = winnerId;
        nextSlot.teamBLabel = winnerName;
      }
      if (nextSlot.matchId) {
        const nextMatch = matches.find((m) => m.id === nextSlot.matchId);
        if (nextMatch) {
          if (sourceSlot.nextSlotSide === 'A') {
            nextMatch.teamAId = winnerId;
            nextMatch.teamALabel = winnerName;
          } else {
            nextMatch.teamBId = winnerId;
            nextMatch.teamBLabel = winnerName;
          }
        }
      }
    }
  }

  // Route SF losers to Third Place match
  if (loserId && sourceSlot.loserNextSlotId && sourceSlot.loserNextSlotSide) {
    const thirdSlot = bracket.slots.find((s) => s.id === sourceSlot.loserNextSlotId);
    const loserName = teamNameLookup.get(loserId) ?? 'Tim Kalah SF';
    if (thirdSlot) {
      if (sourceSlot.loserNextSlotSide === 'A') {
        thirdSlot.teamAId = loserId;
        thirdSlot.teamALabel = loserName;
      } else {
        thirdSlot.teamBId = loserId;
        thirdSlot.teamBLabel = loserName;
      }
      if (thirdSlot.matchId) {
        const thirdMatch = matches.find((m) => m.id === thirdSlot.matchId);
        if (thirdMatch) {
          if (sourceSlot.loserNextSlotSide === 'A') {
            thirdMatch.teamAId = loserId;
            thirdMatch.teamALabel = loserName;
          } else {
            thirdMatch.teamBId = loserId;
            thirdMatch.teamBLabel = loserName;
          }
        }
      }
    }
  }

  // Determine Champion, Runner-Up, Third Place
  if (sourceSlot.roundName === 'FINAL') {
    bracket.championId = winnerId;
    bracket.runnerUpId = loserId;
  } else if (sourceSlot.roundName === 'THIRD_PLACE') {
    bracket.thirdPlaceId = winnerId;
  }
}
