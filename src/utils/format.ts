import type {
  MatchStage,
  MatchStatus,
  RegistrationStatus,
  RoleType,
  TournamentStatus,
} from '../types/volley';

export function formatRatio(ratio: number | null): string {
  if (ratio === null) return 'MAX';
  return ratio.toFixed(3);
}

export function formatDateId(dateStr: string): string {
  if (!dateStr) return '-';
  try {
    const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
    return d.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

export function formatDateTimeId(iso: string): string {
  if (!iso) return '-';
  try {
    const d = new Date(iso);
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const TOURNAMENT_STATUS_META: Record<
  TournamentStatus,
  { label: string; colorClass: string }
> = {
  DRAFT: { label: 'Draft', colorClass: 'text-slate-600' },
  REGISTRATION_OPEN: { label: 'Pendaftaran Dibuka', colorClass: 'text-blue-700' },
  REGISTRATION_CLOSED: { label: 'Pendaftaran Ditutup', colorClass: 'text-amber-700' },
  PREPARATION: { label: 'Persiapan & Drawing', colorClass: 'text-amber-700' },
  READY: { label: 'Siap Bertanding', colorClass: 'text-blue-700' },
  ONGOING: { label: 'Sedang Berlangsung', colorClass: 'text-emerald-700' },
  COMPLETED: { label: 'Selesai', colorClass: 'text-slate-700' },
  CANCELLED: { label: 'Dibatalkan', colorClass: 'text-red-700' },
  ARCHIVED: { label: 'Diarsipkan', colorClass: 'text-slate-500' },
};

export const MATCH_STATUS_META: Record<MatchStatus, { label: string; colorClass: string }> = {
  SCHEDULED: { label: 'Terjadwal', colorClass: 'text-slate-600' },
  READY: { label: 'Siap Main', colorClass: 'text-blue-700' },
  LIVE: { label: 'LIVE', colorClass: 'text-red-600 font-semibold' },
  COMPLETED: { label: 'Menunggu Pengesahan', colorClass: 'text-amber-700 font-medium' },
  APPROVED: { label: 'Resmi (Approved)', colorClass: 'text-emerald-700 font-medium' },
  POSTPONED: { label: 'Ditunda', colorClass: 'text-amber-700' },
  CANCELLED: { label: 'Dibatalkan', colorClass: 'text-red-700' },
  WALKOVER: { label: 'Walkover (WO)', colorClass: 'text-slate-700 font-medium' },
};

export const STAGE_LABEL: Record<MatchStage, string> = {
  POOL: 'Babak Pool',
  ROUND_OF_64: '64 Besar',
  ROUND_OF_32: '32 Besar',
  ROUND_OF_16: '16 Besar',
  QUARTER_FINAL: 'Perempat Final',
  SEMI_FINAL: 'Semi Final',
  THIRD_PLACE: 'Perebutan Juara 3',
  FINAL: 'Final',
};

export const ROLE_LABEL: Record<RoleType, string> = {
  SUPER_ADMIN: 'Super Admin',
  ORG_OWNER: 'Organization Owner',
  TOURNAMENT_ADMIN: 'Tournament Admin',
  TOURNAMENT_OPERATOR: 'Tournament Operator',
  SCORE_OPERATOR: 'Score Operator',
  REFEREE: 'Referee',
};

export const REG_STATUS_LABEL: Record<RegistrationStatus, { label: string; colorClass: string }> = {
  PENDING: { label: 'Menunggu Verifikasi', colorClass: 'text-amber-700' },
  VERIFIED: { label: 'Terverifikasi', colorClass: 'text-emerald-700' },
  REJECTED: { label: 'Ditolak', colorClass: 'text-red-700' },
  WITHDRAWN: { label: 'Mundur', colorClass: 'text-slate-500' },
};
