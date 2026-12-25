export type RoleType =
  | 'SUPER_ADMIN'
  | 'ORG_OWNER'
  | 'TOURNAMENT_ADMIN'
  | 'TOURNAMENT_OPERATOR'
  | 'SCORE_OPERATOR'
  | 'REFEREE';

export type TournamentStatus =
  | 'DRAFT'
  | 'REGISTRATION_OPEN'
  | 'REGISTRATION_CLOSED'
  | 'PREPARATION'
  | 'READY'
  | 'ONGOING'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'ARCHIVED';

export type CompetitionFormat =
  | 'SINGLE_ROUND_ROBIN'
  | 'DOUBLE_ROUND_ROBIN'
  | 'SINGLE_ELIMINATION'
  | 'DOUBLE_ELIMINATION'
  | 'POOL_KNOCKOUT'
  | 'CUSTOM';

export type MatchFormat = 'BEST_OF_3' | 'BEST_OF_5' | 'CUSTOM';

export type RegistrationStatus = 'PENDING' | 'VERIFIED' | 'REJECTED' | 'WITHDRAWN';

export type DrawingMethod = 'RANDOM' | 'SEEDED' | 'SNAKE' | 'MANUAL';

export type MatchStatus =
  | 'SCHEDULED'
  | 'READY'
  | 'LIVE'
  | 'COMPLETED'
  | 'APPROVED'
  | 'POSTPONED'
  | 'CANCELLED'
  | 'WALKOVER';

export type MatchStage =
  | 'POOL'
  | 'ROUND_OF_64'
  | 'ROUND_OF_32'
  | 'ROUND_OF_16'
  | 'QUARTER_FINAL'
  | 'SEMI_FINAL'
  | 'THIRD_PLACE'
  | 'FINAL';

export type TieBreakCriterion =
  | 'MATCH_POINTS'
  | 'MATCHES_WON'
  | 'SET_RATIO'
  | 'POINTS_RATIO'
  | 'HEAD_TO_HEAD';

export type QualificationMode =
  | 'TOP_1'
  | 'TOP_2'
  | 'TOP_3'
  | 'TOP_4'
  | 'TOP_2_PLUS_BEST_THIRD'
  | 'TOP_1_PLUS_BEST_RUNNER_UP'
  | 'CUSTOM';

export type SchedulingStrategy =
  | 'MINIMIZE_DURATION'
  | 'MAXIMIZE_COURTS'
  | 'BALANCED_REST';

export type DisciplinaryEventType =
  | 'YELLOW_CARD'
  | 'RED_CARD'
  | 'YELLOW_RED_CARD'
  | 'DISQUALIFICATION'
  | 'TEAM_SANCTION'
  | 'PROTEST'
  | 'WALKOVER'
  | 'MATCH_INCIDENT';

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: RoleType;
  avatarInitials: string;
  createdAt: string;
}

export interface OrganizationMember {
  id: string;
  organizationId: string;
  userId: string;
  userName: string;
  userEmail: string;
  role: RoleType;
  joinedAt: string;
}

export interface Organization {
  id: string;
  name: string;
  shortName: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  description: string;
  socialMedia: string;
  ownerId: string;
  createdAt: string;
}

export interface PointRules {
  win30: number;
  win31: number;
  win32: number;
  loss23: number;
  loss13: number;
  loss03: number;
  win20: number;
  win21: number;
  loss12: number;
  loss02: number;
}

export interface MatchRulesConfig {
  matchFormat: MatchFormat;
  regularSetTarget: number;
  decidingSetTarget: number;
  minPointDiff: number;
  pointRules: PointRules;
  tieBreakOrder: TieBreakCriterion[];
}

export interface Tournament {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description: string;
  organizerName: string;
  location: string;
  startDate: string;
  endDate: string;
  registrationDate: string;
  status: TournamentStatus;
  publicEnabled: boolean;
  createdAt: string;
}

export interface Category {
  id: string;
  tournamentId: string;
  name: string;
  gender: 'PUTRA' | 'PUTRI' | 'CAMPURAN';
  ageGroup: string;
  competitionFormat: CompetitionFormat;
  maxTeams: number;
  poolCount: number;
  qualificationMode: QualificationMode;
  qualifiersPerPool: number;
  bestThirdCount: number;
  rules: MatchRulesConfig;
  drawingLocked: boolean;
  qualificationApproved: boolean;
  createdAt: string;
}

export interface Athlete {
  id: string;
  teamId: string;
  fullName: string;
  dateOfBirth: string;
  gender: 'L' | 'P';
  jerseyNumber: number;
  position: 'Setter' | 'Outside Hitter' | 'Opposite' | 'Middle Blocker' | 'Libero';
  isCaptain: boolean;
  registrationStatus: RegistrationStatus;
}

export interface Team {
  id: string;
  categoryId: string;
  tournamentId: string;
  name: string;
  shortName: string;
  clubOrigin: string;
  managerName: string;
  managerPhone: string;
  coachName: string;
  seedNumber: number | null;
  registrationStatus: RegistrationStatus;
  rosterLocked: boolean;
  createdAt: string;
}

export interface Pool {
  id: string;
  categoryId: string;
  drawId: string;
  name: string; // Pool A, Pool B...
  teamIds: string[];
}

export interface DrawRecord {
  id: string;
  categoryId: string;
  version: number;
  method: DrawingMethod;
  poolCount: number;
  randomSeed: string;
  locked: boolean;
  lockedBy?: string;
  lockedAt?: string;
  pools: Pool[];
  createdBy: string;
  createdAt: string;
}

export interface Venue {
  id: string;
  organizationId: string;
  name: string;
  address: string;
  city: string;
}

export interface Court {
  id: string;
  venueId: string;
  organizationId: string;
  name: string;
  surface: string;
  available: boolean;
  openTime: string; // HH:mm
  closeTime: string; // HH:mm
}

export interface Referee {
  id: string;
  organizationId: string;
  name: string;
  phone: string;
  certification: 'FIVB' | 'Nasional A' | 'Nasional B' | 'Nasional C' | 'Daerah';
  origin: string;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface MatchSet {
  setNumber: number;
  scoreA: number;
  scoreB: number;
}

export interface MatchResultHistory {
  id: string;
  matchId: string;
  previousSets: MatchSet[];
  newSets: MatchSet[];
  previousWinnerId: string | null;
  newWinnerId: string | null;
  reason: string;
  changedBy: string;
  changedAt: string;
}

export interface Match {
  id: string;
  tournamentId: string;
  categoryId: string;
  poolId: string | null;
  poolName: string | null;
  bracketSlotId: string | null;
  matchNumber: number;
  roundNumber: number;
  stage: MatchStage;
  teamAId: string | null;
  teamBId: string | null;
  teamALabel?: string;
  teamBLabel?: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  courtId: string | null;
  courtName: string | null;
  refereeId: string | null;
  refereeName: string | null;
  status: MatchStatus;
  sets: MatchSet[];
  setsWonA: number;
  setsWonB: number;
  winnerId: string | null;
  isWalkover: boolean;
  approvedBy?: string;
  approvedAt?: string;
  notes?: string;
}

export interface StandingRow {
  rank: number;
  teamId: string;
  teamName: string;
  teamShortName: string;
  poolId: string;
  poolName: string;
  played: number;
  won: number;
  lost: number;
  setsWon: number;
  setsLost: number;
  setRatio: number | null; // null represents infinity (MAX) when setsLost === 0 && setsWon > 0
  pointsFor: number;
  pointsAgainst: number;
  pointsRatio: number | null;
  matchPoints: number;
  qualified: boolean;
  qualificationNote?: string;
}

export interface QualificationPreview {
  categoryId: string;
  allPoolMatchesApproved: boolean;
  pendingMatchesCount: number;
  unresolvedProtestsCount: number;
  warnings: string[];
  qualifiedTeams: Array<{
    seed: number;
    teamId: string;
    teamName: string;
    teamShortName: string;
    poolName: string;
    poolRank: number;
    matchPoints: number;
    setRatio: number | null;
    pointsRatio: number | null;
    basis: string;
  }>;
}

export interface BracketSlot {
  id: string;
  bracketId: string;
  roundIndex: number;
  roundName: MatchStage;
  slotOrder: number;
  matchId: string | null;
  teamAId: string | null;
  teamBId: string | null;
  teamALabel: string;
  teamBLabel: string;
  winnerId: string | null;
  nextSlotId: string | null;
  nextSlotSide: 'A' | 'B' | null;
  loserNextSlotId?: string | null;
  loserNextSlotSide?: 'A' | 'B' | null;
  isBye: boolean;
}

export interface Bracket {
  id: string;
  categoryId: string;
  pairingMode: 'CROSS_POOL' | 'SEEDED' | 'MANUAL';
  includeThirdPlace: boolean;
  locked: boolean;
  slots: BracketSlot[];
  championId: string | null;
  runnerUpId: string | null;
  thirdPlaceId: string | null;
  createdAt: string;
}

export interface DisciplinaryEvent {
  id: string;
  tournamentId: string;
  categoryId: string;
  matchId: string;
  matchNumber: number;
  teamId: string;
  teamName: string;
  playerName: string;
  eventType: DisciplinaryEventType;
  description: string;
  resolved: boolean;
  resolutionNote?: string;
  recordedBy: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  organizationId: string;
  title: string;
  message: string;
  type: 'SCHEDULE' | 'SCORE' | 'QUALIFICATION' | 'ANNOUNCEMENT' | 'SYSTEM';
  read: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  organizationId: string;
  userId: string;
  userName: string;
  role: RoleType;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface ScheduleConflict {
  type: 'TEAM_CONFLICT' | 'COURT_CONFLICT' | 'REST_VIOLATION' | 'OUTSIDE_HOURS' | 'REFEREE_CONFLICT';
  matchNumber: number;
  message: string;
}

export interface DashboardSummary {
  totalOrganizations: number;
  totalTournaments: number;
  activeTournaments: number;
  totalTeams: number;
  totalMatches: number;
  completedMatches: number;
  liveMatches: number;
  upcomingMatches: number;
  tournamentOverviews: Array<{
    id: string;
    name: string;
    slug: string;
    status: TournamentStatus;
    location: string;
    startDate: string;
    endDate: string;
    categoriesCount: number;
    teamsCount: number;
    totalMatches: number;
    completedMatches: number;
    completionPct: number;
  }>;
  todayMatches: Array<Match & { categoryName: string; tournamentName: string; teamAName: string; teamBName: string }>;
  recentActivities: AuditLog[];
}
