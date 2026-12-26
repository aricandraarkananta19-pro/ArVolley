import React, { useEffect, useState } from 'react';
import { RefreshCw, Share2, ArrowLeft, Trophy, MapPin, Calendar } from 'lucide-react';
import { apiRequest } from '../services/api';
import type {
  Bracket,
  Category,
  DrawRecord,
  Match,
  StandingRow,
  Tournament,
} from '../types/volley';
import {
  formatDateId,
  formatDateTimeId,
  formatRatio,
  MATCH_STATUS_META,
  STAGE_LABEL,
  TOURNAMENT_STATUS_META,
} from '../utils/format';

interface PublicTournamentListItem {
  id: string;
  name: string;
  slug: string;
  organizerName: string;
  location: string;
  startDate: string;
  endDate: string;
  status: Tournament['status'];
  teamsCount: number;
}

interface PublicCategoryBundle {
  category: Category;
  teams: Array<{
    id: string;
    name: string;
    shortName: string;
    clubOrigin: string;
    coachName: string;
    seedNumber: number | null;
    rosterCount: number;
  }>;
  draw: DrawRecord | null;
  matches: Match[];
  standings: Record<string, StandingRow[]>;
  bracket: Bracket | null;
}

interface PublicTournamentResponse {
  updatedAt: string;
  tournament: Tournament;
  categories: PublicCategoryBundle[];
}

export function PublicPortalPage({
  initialSlug,
  onBackToAdmin,
  onToast,
}: {
  initialSlug?: string;
  onBackToAdmin: () => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [list, setList] = useState<PublicTournamentListItem[]>([]);
  const [slug, setSlug] = useState(initialSlug || 'porvos-cup-2027');
  const [bundle, setBundle] = useState<PublicTournamentResponse | null>(null);
  const [selectedCatId, setSelectedCatId] = useState<string>('');
  const [tab, setTab] = useState<'overview' | 'schedule' | 'standings' | 'bracket' | 'teams'>('overview');
  const [loading, setLoading] = useState(true);

  const loadPortal = async (targetSlug: string) => {
    try {
      const [lRes, dRes] = await Promise.all([
        apiRequest<{ tournaments: PublicTournamentListItem[] }>('/public/tournaments', {
          skipAuth: true,
        }),
        apiRequest<PublicTournamentResponse>(`/public/tournaments/${targetSlug}`, {
          skipAuth: true,
        }),
      ]);
      setList(lRes.tournaments);
      setBundle(dRes);
      setSelectedCatId((prev) =>
        dRes.categories.some((c) => c.category.id === prev)
          ? prev
          : dRes.categories[0]?.category.id || ''
      );
    } catch {
      const lRes = await apiRequest<{ tournaments: PublicTournamentListItem[] }>('/public/tournaments', {
        skipAuth: true,
      }).catch(() => ({ tournaments: [] }));
      setList(lRes.tournaments);
      if (lRes.tournaments[0] && lRes.tournaments[0].slug !== targetSlug) {
        setSlug(lRes.tournaments[0].slug);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    loadPortal(slug);
    // Automatic polling every 15s for real-time public scoreboard updates (PRD Module 16)
    const timer = setInterval(() => {
      loadPortal(slug);
    }, 15000);
    return () => clearInterval(timer);
  }, [slug]);

  const activeBundle =
    bundle?.categories.find((c) => c.category.id === selectedCatId) || bundle?.categories[0] || null;
  const teamMap = new Map((activeBundle?.teams || []).map((t) => [t.id, t]));
  const matchMap = new Map((activeBundle?.matches || []).map((m) => [m.id, m]));

  const handleShare = () => {
    const shareUrl = `${window.location.origin}/t/${slug}`;
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    onToast('success', `Tautan portal publik disalin: /t/${slug}`);
  };

  const liveMatches = (activeBundle?.matches || []).filter((m) => m.status === 'LIVE');
  const recentResults = (activeBundle?.matches || [])
    .filter((m) => m.status === 'APPROVED' || m.status === 'COMPLETED' || m.status === 'WALKOVER')
    .slice(-8)
    .reverse();

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      {/* Clean 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className="flex items-center shrink-0 focus:outline-none"
            aria-label="ArVolley by ArDev — Beranda Portal Publik"
          >
            <img
              src="/assets/aistudio/ArVolley_AV_Volleyball_Logo_a6e7e497.png"
              alt="ArVolley by ArDev"
              referrerPolicy="no-referrer"
              className="h-12 w-auto object-contain block"
            />
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {[
              { id: 'overview', label: 'Beranda' },
              { id: 'schedule', label: 'Jadwal & Hasil' },
              { id: 'standings', label: 'Klasemen' },
              { id: 'bracket', label: 'Bracket' },
              { id: 'teams', label: 'Peserta' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
                  tab === item.id
                    ? 'text-[#2563EB] font-semibold border-b-2 border-[#2563EB]'
                    : 'hover:text-[#0F172A]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={onBackToAdmin}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#172D4A] hover:bg-[#1e3a5f] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Portal Panitia
          </button>
        </div>
      </header>

      {/* Hero Banner */}
      {bundle && (
        <section className="bg-[#172D4A] text-white">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-6">
              <div className="max-w-2xl">
                <p className="text-xs font-medium text-blue-300">
                  {bundle.tournament.organizerName} · {TOURNAMENT_STATUS_META[bundle.tournament.status].label}
                </p>
                <h1 className="mt-2 text-3xl sm:text-4xl font-extrabold font-display tracking-tight text-white">
                  {bundle.tournament.name}
                </h1>
                <p className="mt-2.5 text-sm text-slate-300 leading-relaxed">
                  {bundle.tournament.description}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-blue-300" />
                    {bundle.tournament.location}
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <Calendar className="w-3.5 h-3.5 text-blue-300" />
                    {formatDateId(bundle.tournament.startDate)} – {formatDateId(bundle.tournament.endDate)}
                  </span>
                </div>
              </div>

              <div className="flex flex-col items-end gap-3 shrink-0">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => loadPortal(slug)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-white/10 hover:bg-white/20 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Perbarui
                  </button>
                  <button
                    type="button"
                    onClick={handleShare}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Bagikan Link
                  </button>
                </div>

                {list.length > 1 && (
                  <select
                    aria-label="Pilih turnamen publik"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    className="px-3 py-1.5 text-xs bg-white/10 border border-white/20 text-white rounded-lg"
                  >
                    {list.map((t) => (
                      <option key={t.id} value={t.slug} className="text-slate-900">
                        {t.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* Category Switcher + Mobile Tab Bar */}
            <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-slate-400">Kategori:</span>
                {bundle.categories.map((cb) => (
                  <button
                    key={cb.category.id}
                    type="button"
                    onClick={() => setSelectedCatId(cb.category.id)}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      activeBundle?.category.id === cb.category.id
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-white/10 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    {cb.category.name}
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                Pembaruan terakhir: {formatDateTimeId(bundle.updatedAt)}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Mobile Nav */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-2 overflow-x-auto">
        {[
          { id: 'overview', label: 'Beranda' },
          { id: 'schedule', label: 'Jadwal' },
          { id: 'standings', label: 'Klasemen' },
          { id: 'bracket', label: 'Bracket' },
          { id: 'teams', label: 'Peserta' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as typeof tab)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
              tab === item.id ? 'bg-[#172D4A] text-white' : 'text-slate-600'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Portal Main Content */}
      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {loading || !activeBundle ? (
          <div className="p-10 text-center text-sm text-slate-500">Memuat informasi turnamen...</div>
        ) : (
          <>
            {/* Champion Podium if decided */}
            {activeBundle.bracket?.championId && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <Trophy className="w-7 h-7 text-amber-500 shrink-0" />
                  <div>
                    <p className="text-xs font-semibold text-amber-700">
                      Juara Resmi — {activeBundle.category.name}
                    </p>
                    <h2 className="text-xl font-bold font-display text-[#0F172A]">
                      {teamMap.get(activeBundle.bracket.championId)?.name}
                    </h2>
                  </div>
                </div>
                <div className="flex items-center gap-6 text-xs">
                  {activeBundle.bracket.runnerUpId && (
                    <div>
                      <span className="text-slate-400">Runner-Up: </span>
                      <strong className="text-[#0F172A]">
                        {teamMap.get(activeBundle.bracket.runnerUpId)?.name}
                      </strong>
                    </div>
                  )}
                  {activeBundle.bracket.thirdPlaceId && (
                    <div>
                      <span className="text-slate-400">Juara 3: </span>
                      <strong className="text-[#0F172A]">
                        {teamMap.get(activeBundle.bracket.thirdPlaceId)?.name}
                      </strong>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* OVERVIEW TAB */}
            {tab === 'overview' && (
              <div className="space-y-8">
                {/* Live Scoreboard Strip */}
                {liveMatches.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="text-lg font-bold font-display text-[#0F172A]">
                      Sedang Berlangsung (Live Score)
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {liveMatches.map((m) => (
                        <div
                          key={m.id}
                          className="bg-white border border-red-200 rounded-xl p-5 space-y-3"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-red-600">
                              LIVE · {m.poolName || STAGE_LABEL[m.stage]} · Match #{m.matchNumber}
                            </span>
                            <span className="text-slate-500">{m.courtName}</span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <div className="flex-1 min-w-0">
                              <p className="font-bold text-base text-[#0F172A] truncate">
                                {(m.teamAId && teamMap.get(m.teamAId)?.name) || m.teamALabel}
                              </p>
                              <p className="font-bold text-base text-[#0F172A] truncate mt-1.5">
                                {(m.teamBId && teamMap.get(m.teamBId)?.name) || m.teamBLabel}
                              </p>
                            </div>
                            <div className="flex items-center gap-3 font-mono tabular-nums">
                              {m.sets.map((s) => (
                                <div key={s.setNumber} className="text-center">
                                  <p className="text-[10px] text-slate-400">S{s.setNumber}</p>
                                  <p className="text-sm font-semibold text-slate-700">{s.scoreA}</p>
                                  <p className="text-sm font-semibold text-slate-700 mt-1">{s.scoreB}</p>
                                </div>
                              ))}
                              <div className="pl-3 border-l border-slate-200 text-center">
                                <p className="text-[10px] text-slate-400">SET</p>
                                <p className="text-lg font-extrabold text-[#172D4A]">{m.setsWonA}</p>
                                <p className="text-lg font-extrabold text-[#172D4A] mt-0.5">{m.setsWonB}</p>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Recent Results */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold font-display text-[#0F172A]">
                      Hasil Pertandingan Terbaru
                    </h2>
                    <button
                      type="button"
                      onClick={() => setTab('schedule')}
                      className="text-xs font-semibold text-[#2563EB] hover:underline"
                    >
                      Lihat semua jadwal
                    </button>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                    {recentResults.length === 0 ? (
                      <p className="p-6 text-xs text-slate-500">Belum ada hasil pertandingan.</p>
                    ) : (
                      recentResults.map((m) => (
                        <div
                          key={m.id}
                          className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <p className="text-[11px] text-slate-500">
                              Match #{m.matchNumber} · {m.poolName || STAGE_LABEL[m.stage]} · {formatDateId(m.date)}
                            </p>
                            <p className="text-sm font-semibold text-[#0F172A] mt-0.5">
                              {(m.teamAId && teamMap.get(m.teamAId)?.name) || m.teamALabel}{' '}
                              <span className="font-mono font-extrabold text-[#172D4A] mx-2">
                                {m.setsWonA} – {m.setsWonB}
                              </span>{' '}
                              {(m.teamBId && teamMap.get(m.teamBId)?.name) || m.teamBLabel}
                            </p>
                          </div>
                          <span className="font-mono text-slate-500">
                            {m.sets.map((s) => `${s.scoreA}-${s.scoreB}`).join(' · ')}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>
            )}

            {/* SCHEDULE TAB */}
            {tab === 'schedule' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <th className="py-3 px-4">No</th>
                        <th className="py-3 px-4">Babak</th>
                        <th className="py-3 px-4">Jadwal & Lapangan</th>
                        <th className="py-3 px-4">Pertandingan</th>
                        <th className="py-3 px-4">Rincian Set</th>
                        <th className="py-3 px-4 text-right">Skor</th>
                        <th className="py-3 px-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeBundle.matches.map((m) => (
                        <tr key={m.id}>
                          <td className="py-3 px-4 font-mono font-bold text-[#172D4A]">#{m.matchNumber}</td>
                          <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                            {m.poolName || STAGE_LABEL[m.stage]}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                            {formatDateId(m.date)} · {m.startTime} · {m.courtName || '-'}
                          </td>
                          <td className="py-3 px-4 font-semibold text-[#0F172A]">
                            {(m.teamAId && teamMap.get(m.teamAId)?.name) || m.teamALabel}{' '}
                            <span className="text-slate-400 font-normal">vs</span>{' '}
                            {(m.teamBId && teamMap.get(m.teamBId)?.name) || m.teamBLabel}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                            {m.sets.length > 0 ? m.sets.map((s) => `${s.scoreA}-${s.scoreB}`).join(', ') : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-sm text-[#0F172A]">
                            {m.sets.length > 0 ? `${m.setsWonA} - ${m.setsWonB}` : '—'}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={MATCH_STATUS_META[m.status].colorClass}>
                              {MATCH_STATUS_META[m.status].label}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* STANDINGS TAB */}
            {tab === 'standings' && (
              <div className="space-y-6">
                {!activeBundle.draw ? (
                  <p className="text-sm text-slate-500">Klasemen pool belum tersedia.</p>
                ) : (
                  activeBundle.draw.pools.map((pool) => {
                    const rows = activeBundle.standings[pool.id] || [];
                    return (
                      <div key={pool.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 font-display font-bold text-sm text-[#172D4A]">
                          {pool.name}
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-slate-200 text-slate-500">
                                <th className="py-2.5 px-4">Pos</th>
                                <th className="py-2.5 px-4">Tim</th>
                                <th className="py-2.5 px-3 text-right">M</th>
                                <th className="py-2.5 px-3 text-right">W</th>
                                <th className="py-2.5 px-3 text-right">L</th>
                                <th className="py-2.5 px-3 text-right">SW</th>
                                <th className="py-2.5 px-3 text-right">SL</th>
                                <th className="py-2.5 px-3 text-right">Set Ratio</th>
                                <th className="py-2.5 px-3 text-right">Pts Ratio</th>
                                <th className="py-2.5 px-5 text-right">PTS</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {rows.map((r) => (
                                <tr key={r.teamId} className={r.qualified ? 'bg-blue-50/35' : ''}>
                                  <td className="py-3 px-4 font-mono font-bold text-[#172D4A]">{r.rank}</td>
                                  <td className="py-3 px-4 font-semibold text-[#0F172A]">
                                    {r.teamName}
                                    {r.qualified && (
                                      <span className="ml-2 text-[11px] text-emerald-700 font-semibold">Lolos</span>
                                    )}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono">{r.played}</td>
                                  <td className="py-3 px-3 text-right font-mono text-emerald-700 font-semibold">{r.won}</td>
                                  <td className="py-3 px-3 text-right font-mono">{r.lost}</td>
                                  <td className="py-3 px-3 text-right font-mono">{r.setsWon}</td>
                                  <td className="py-3 px-3 text-right font-mono">{r.setsLost}</td>
                                  <td className="py-3 px-3 text-right font-mono">{formatRatio(r.setRatio)}</td>
                                  <td className="py-3 px-3 text-right font-mono">{formatRatio(r.pointsRatio)}</td>
                                  <td className="py-3 px-5 text-right font-mono font-extrabold text-sm text-[#172D4A]">
                                    {r.matchPoints}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* BRACKET TAB */}
            {tab === 'bracket' && (
              <div>
                {!activeBundle.bracket ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                    Knockout Bracket babak gugur untuk kategori ini belum dimulai.
                  </div>
                ) : (
                  <div className="bg-slate-100 border border-slate-200 rounded-xl p-6 overflow-x-auto">
                    <div className="flex items-stretch gap-8 min-w-max">
                      {Array.from(
                        activeBundle.bracket.slots
                          .filter((s) => s.roundName !== 'THIRD_PLACE')
                          .reduce((acc, s) => {
                            const arr = acc.get(s.roundIndex) || [];
                            arr.push(s);
                            acc.set(s.roundIndex, arr);
                            return acc;
                          }, new Map<number, Bracket['slots']>())
                          .entries()
                      )
                        .sort((a, b) => a[0] - b[0])
                        .map(([rIdx, slots]) => (
                          <div key={rIdx} className="flex flex-col">
                            <p className="text-xs font-bold font-display text-[#172D4A] mb-4 pb-2 border-b border-slate-300">
                              {STAGE_LABEL[slots[0].roundName]}
                            </p>
                            <div className="flex-1 flex flex-col justify-around gap-5">
                              {slots.map((slot) => {
                                const m = slot.matchId ? matchMap.get(slot.matchId) : undefined;
                                return (
                                  <div
                                    key={slot.id}
                                    className="bg-white border border-slate-200 rounded-xl w-[260px] overflow-hidden"
                                  >
                                    <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex justify-between text-[11px]">
                                      <span className="font-mono font-bold text-[#172D4A]">
                                        {m ? `Match #${m.matchNumber}` : 'BYE'}
                                      </span>
                                      {m && (
                                        <span className={MATCH_STATUS_META[m.status].colorClass}>
                                          {MATCH_STATUS_META[m.status].label}
                                        </span>
                                      )}
                                    </div>
                                    <div className="divide-y divide-slate-100 text-xs">
                                      <div className="px-3.5 py-2.5 flex justify-between gap-2">
                                        <span className={slot.winnerId === slot.teamAId ? 'font-bold text-[#0F172A]' : 'text-slate-700'}>
                                          {(slot.teamAId && teamMap.get(slot.teamAId)?.name) || slot.teamALabel}
                                        </span>
                                        <span className="font-mono font-bold">
                                          {m && m.sets.length > 0 ? m.setsWonA : '—'}
                                        </span>
                                      </div>
                                      <div className="px-3.5 py-2.5 flex justify-between gap-2">
                                        <span className={slot.winnerId === slot.teamBId ? 'font-bold text-[#0F172A]' : 'text-slate-700'}>
                                          {(slot.teamBId && teamMap.get(slot.teamBId)?.name) || slot.teamBLabel}
                                        </span>
                                        <span className="font-mono font-bold">
                                          {m && m.sets.length > 0 ? m.setsWonB : '—'}
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TEAMS TAB (Public Read-Only — No Private Contact Info) */}
            {tab === 'teams' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {activeBundle.teams.map((tm) => (
                  <div key={tm.id} className="bg-white border border-slate-200 rounded-xl p-4">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span className="font-mono font-bold text-[#172D4A]">{tm.shortName}</span>
                      {tm.seedNumber && <span className="font-mono">Seed #{tm.seedNumber}</span>}
                    </div>
                    <h3 className="font-display font-bold text-sm text-[#0F172A] mt-1">{tm.name}</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {tm.clubOrigin || '-'} · {tm.coachName || 'Pelatih'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-5 px-4 text-center text-xs text-slate-400">
        ArVolley by ARDEV · Portal Informasi Resmi Turnamen (Read-Only)
      </footer>
    </div>
  );
}
