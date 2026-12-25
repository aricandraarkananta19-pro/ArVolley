import React, { useEffect, useState } from 'react';
import { ArrowRight, ExternalLink, Plus } from 'lucide-react';
import { apiRequest } from '../services/api';
import type { DashboardSummary } from '../types/volley';
import {
  formatDateId,
  formatDateTimeId,
  MATCH_STATUS_META,
  STAGE_LABEL,
  TOURNAMENT_STATUS_META,
} from '../utils/format';
import { EmptyState, LoadingRows } from '../components/UiPrimitives';
import type { NavSection } from '../components/SidebarLayout';

export function DashboardPage({
  orgId,
  onNavigate,
  onSelectTournament,
  onOpenMatchScore,
  onOpenPublicPortal,
}: {
  orgId: string;
  onNavigate: (s: NavSection) => void;
  onSelectTournament: (tId: string, goTo?: NavSection) => void;
  onOpenMatchScore: (matchId: string, tournamentId: string, categoryId: string) => void;
  onOpenPublicPortal: (slug: string) => void;
}) {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<DashboardSummary>('/dashboard')
      .then((res) => {
        if (active) setData(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orgId]);

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <LoadingRows rows={6} />
      </div>
    );
  }

  const primaryKpis = [
    {
      label: 'Turnamen Aktif',
      value: data.activeTournaments,
      sub: `dari ${data.totalTournaments} total turnamen`,
    },
    {
      label: 'Tim Terdaftar',
      value: data.totalTeams,
      sub: `${data.totalOrganizations} organisasi terhubung`,
    },
    {
      label: 'Pertandingan Selesai',
      value: data.completedMatches,
      sub: `dari ${data.totalMatches} total jadwal`,
    },
    {
      label: 'Sedang Berlangsung (Live)',
      value: data.liveMatches,
      sub: `${data.upcomingMatches} pertandingan mendatang`,
      accent: data.liveMatches > 0 ? 'text-red-600' : 'text-[#0F172A]',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-[#0F172A] tracking-tight">
            Ringkasan Kompetisi
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Statistik operasional turnamen, pertandingan hari ini, dan aktivitas panitia secara langsung.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('matches')}
            className="px-4 py-2 text-xs font-semibold text-[#172D4A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            Buka Match Center
          </button>
          <button
            type="button"
            onClick={() => onNavigate('tournaments')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Buat Turnamen
          </button>
        </div>
      </div>

      {/* 4-Column Single-Elevation KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {primaryKpis.map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white border border-slate-200 rounded-xl px-5 py-4"
          >
            <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
            <p
              className={`mt-2 text-3xl font-bold font-mono tabular-nums tracking-tight ${
                kpi.accent || 'text-[#0F172A]'
              }`}
            >
              {kpi.value}
            </p>
            <p className="mt-1 text-xs text-slate-400">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Active Tournaments Overview Table */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold font-display text-[#0F172A]">
            Daftar Turnamen Organisasi
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('tournaments')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
          >
            Kelola semua turnamen
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {data.tournamentOverviews.length === 0 ? (
          <EmptyState
            title="Belum ada turnamen"
            description="Buat turnamen pertama organisasi Anda untuk mulai mendaftarkan tim, melakukan drawing pool, dan menyusun jadwal."
            actionLabel="Buat Turnamen Pertama"
            onAction={() => onNavigate('tournaments')}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-3 px-5">Turnamen & Lokasi</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Kategori</th>
                    <th className="py-3 px-4 text-right">Tim</th>
                    <th className="py-3 px-4">Progres Pertandingan</th>
                    <th className="py-3 px-5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {data.tournamentOverviews.map((t) => {
                    const statusMeta = TOURNAMENT_STATUS_META[t.status];
                    return (
                      <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-5">
                          <p className="font-semibold text-[#0F172A]">{t.name}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {t.location} · {formatDateId(t.startDate)} – {formatDateId(t.endDate)}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`text-xs font-semibold ${statusMeta.colorClass}`}>
                            {statusMeta.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                          {t.categoriesCount}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                          {t.teamsCount}
                        </td>
                        <td className="py-3.5 px-4 min-w-[180px]">
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-mono tabular-nums text-slate-700">
                              {t.completedMatches}/{t.totalMatches} match
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-[#172D4A]">
                              {t.completionPct}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#2563EB] rounded-full transition-all"
                              style={{ width: `${t.completionPct}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => onSelectTournament(t.id, 'matches')}
                              className="text-xs font-semibold text-[#2563EB] hover:underline"
                            >
                              Buka
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenPublicPortal(t.slug)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#0F172A]"
                            >
                              Publik
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Two-Column Operational Split: Today's Matches & Recent Activities */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <section className="xl:col-span-2 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold font-display text-[#0F172A]">
              Pertandingan Hari Ini & Prioritas Skor
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('matches')}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              Semua pertandingan
            </button>
          </div>

          {data.todayMatches.length === 0 ? (
            <EmptyState
              title="Tidak ada pertandingan terjadwal"
              description="Gunakan Fixture Generator untuk menyusun jadwal multi-lapangan secara otomatis."
              actionLabel="Buka Fixture Generator"
              onAction={() => onNavigate('fixtures')}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 px-4">No.</th>
                      <th className="py-2.5 px-4">Pertandingan</th>
                      <th className="py-2.5 px-4">Waktu & Lapangan</th>
                      <th className="py-2.5 px-4 text-right">Skor Set</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {data.todayMatches.map((m) => {
                      const st = MATCH_STATUS_META[m.status];
                      return (
                        <tr key={m.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-500">
                            #{m.matchNumber}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#0F172A] text-[13px]">
                              {m.teamAName} <span className="text-slate-400 font-normal">vs</span> {m.teamBName}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {m.tournamentName} · {m.categoryName} · {m.poolName || STAGE_LABEL[m.stage]}
                            </p>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <p className="font-mono tabular-nums text-slate-800">
                              {m.startTime} – {m.endTime}
                            </p>
                            <p className="text-[11px] text-slate-500">{m.courtName || '-'}</p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#0F172A] text-sm">
                            {m.sets.length > 0 ? `${m.setsWonA} - ${m.setsWonB}` : '—'}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={st.colorClass}>{st.label}</span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenMatchScore(m.id, m.tournamentId, m.categoryId)}
                              className="px-3 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-50 rounded-md transition-colors"
                            >
                              {m.status === 'APPROVED' ? 'Detail' : 'Input Skor'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        {/* Recent Activities Feed */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold font-display text-[#0F172A]">
              Aktivitas Terkini
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              Audit Log
            </button>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {data.recentActivities.length === 0 ? (
              <p className="p-5 text-xs text-slate-500">Belum ada catatan aktivitas.</p>
            ) : (
              data.recentActivities.slice(0, 7).map((act) => (
                <div key={act.id} className="p-4">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="font-semibold text-[#172D4A]">{act.userName}</span>
                    <span className="font-mono tabular-nums">{formatDateTimeId(act.createdAt)}</span>
                  </div>
                  <p className="text-xs text-slate-700 mt-1 leading-relaxed">{act.details}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
