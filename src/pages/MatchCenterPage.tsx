import React, { useEffect, useState } from 'react';
import { Play, CheckCircle2, ShieldAlert, History, Plus, Minus, Flag } from 'lucide-react';
import { apiRequest } from '../services/api';
import type {
  Category,
  Match,
  MatchResultHistory,
  MatchSet,
  Team,
} from '../types/volley';
import { formatDateId, formatDateTimeId, MATCH_STATUS_META, STAGE_LABEL } from '../utils/format';
import { EmptyState, LoadingRows, Modal } from '../components/UiPrimitives';

export function MatchCenterPage({
  category,
  initialMatchId,
  onClearInitialMatch,
  onToast,
}: {
  category?: Category;
  initialMatchId?: string | null;
  onClearInitialMatch?: () => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [matches, setMatches] = useState<Match[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [stageFilter, setStageFilter] = useState<string>('ALL');

  // Active Match Score Console Modal
  const [activeMatch, setActiveMatch] = useState<Match | null>(null);
  const [matchHistory, setMatchHistory] = useState<MatchResultHistory[]>([]);
  const [sets, setSets] = useState<MatchSet[]>([]);
  const [correctionMode, setCorrectionMode] = useState(false);
  const [correctionReason, setCorrectionReason] = useState('');
  const [woMode, setWoMode] = useState(false);
  const [woSide, setWoSide] = useState<'A' | 'B'>('A');
  const [woReason, setWoReason] = useState('');
  const [saving, setSaving] = useState(false);

  const loadMatches = async () => {
    if (!category) return;
    setLoading(true);
    try {
      const [mRes, tRes] = await Promise.all([
        apiRequest<{ matches: Match[] }>(`/matches?categoryId=${category.id}`),
        apiRequest<{ teams: Team[] }>(`/categories/${category.id}/teams`),
      ]);
      setMatches(mRes.matches);
      setTeams(tRes.teams);
      return mRes.matches;
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal memuat Match Center.');
      return [];
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMatches().then((loaded) => {
      if (initialMatchId && loaded) {
        const target = loaded.find((m) => m.id === initialMatchId);
        if (target) {
          openMatchConsole(target);
          onClearInitialMatch?.();
        }
      }
    });
  }, [category?.id, initialMatchId]);

  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const maxSets = category?.rules.matchFormat === 'BEST_OF_3' ? 3 : 5;
  const setsToWin = category?.rules.matchFormat === 'BEST_OF_3' ? 2 : 3;

  const openMatchConsole = async (m: Match) => {
    setActiveMatch(m);
    setCorrectionMode(false);
    setCorrectionReason('');
    setWoMode(false);
    setWoReason('');
    setSets(
      m.sets.length > 0
        ? m.sets.map((s) => ({ ...s }))
        : [{ setNumber: 1, scoreA: 0, scoreB: 0 }]
    );
    try {
      const detail = await apiRequest<{ match: Match; history: MatchResultHistory[] }>(
        `/matches/${m.id}`
      );
      setActiveMatch(detail.match);
      setMatchHistory(detail.history);
    } catch {
      setMatchHistory([]);
    }
  };

  const updateSetScore = (idx: number, side: 'scoreA' | 'scoreB', value: number) => {
    const clean = Math.max(0, Math.min(99, Number.isFinite(value) ? value : 0));
    setSets((prev) => prev.map((s, i) => (i === idx ? { ...s, [side]: clean } : s)));
  };

  const addSetRow = () => {
    if (sets.length >= maxSets) return;
    setSets((prev) => [...prev, { setNumber: prev.length + 1, scoreA: 0, scoreB: 0 }]);
  };

  const removeLastSet = () => {
    if (sets.length <= 1) return;
    setSets((prev) => prev.slice(0, -1));
  };

  const handleStartMatch = async () => {
    if (!activeMatch) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ match: Match }>(`/matches/${activeMatch.id}/start`, {
        method: 'POST',
      });
      setActiveMatch(res.match);
      if (sets.length === 0) setSets([{ setNumber: 1, scoreA: 0, scoreB: 0 }]);
      await loadMatches();
      onToast('success', `Match #${activeMatch.matchNumber} dimulai (LIVE).`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal memulai pertandingan.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveScore = async (mode: 'LIVE' | 'COMPLETE') => {
    if (!activeMatch) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ match: Match }>(`/matches/${activeMatch.id}/score`, {
        method: 'POST',
        body: { sets, mode },
      });
      setActiveMatch(res.match);
      await loadMatches();
      onToast(
        'success',
        mode === 'LIVE'
          ? `Skor LIVE Match #${activeMatch.matchNumber} disimpan.`
          : `Skor akhir Match #${activeMatch.matchNumber} disimpan. Menunggu pengesahan resmi.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Validasi skor gagal.');
    } finally {
      setSaving(false);
    }
  };

  const handleApproveMatch = async () => {
    if (!activeMatch) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ match: Match }>(`/matches/${activeMatch.id}/approve`, {
        method: 'POST',
      });
      setActiveMatch(res.match);
      await loadMatches();
      onToast(
        'success',
        `Match #${activeMatch.matchNumber} disahkan! Klasemen & progresi bracket otomatis diperbarui.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal mengesahkan hasil.');
    } finally {
      setSaving(false);
    }
  };

  const handleCorrectScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMatch) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ match: Match; history: MatchResultHistory[] }>(
        `/matches/${activeMatch.id}/correct`,
        {
          method: 'POST',
          body: { sets, reason: correctionReason },
        }
      );
      setActiveMatch(res.match);
      setMatchHistory(res.history);
      setCorrectionMode(false);
      setCorrectionReason('');
      await loadMatches();
      onToast('success', 'Koreksi hasil resmi tersimpan dan klasemen telah dihitung ulang.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal mengoreksi hasil.');
    } finally {
      setSaving(false);
    }
  };

  const handleWalkover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMatch) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ match: Match }>(`/matches/${activeMatch.id}/walkover`, {
        method: 'POST',
        body: { winnerSide: woSide, reason: woReason },
      });
      setActiveMatch(res.match);
      setSets(res.match.sets);
      setWoMode(false);
      await loadMatches();
      onToast('info', `Walkover ditetapkan pada Match #${activeMatch.matchNumber}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menetapkan walkover.');
    } finally {
      setSaving(false);
    }
  };

  if (!category) {
    return (
      <EmptyState
        title="Pilih kategori kompetisi"
        description="Pilih turnamen dan kategori pada bar di atas untuk membuka Match Center."
      />
    );
  }

  const filtered = matches.filter((m) => {
    if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
    if (stageFilter === 'POOL' && m.stage !== 'POOL') return false;
    if (stageFilter === 'KNOCKOUT' && m.stage === 'POOL') return false;
    return true;
  });

  const liveCount = matches.filter((m) => m.status === 'LIVE').length;
  const pendingApprovalCount = matches.filter((m) => m.status === 'COMPLETED').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-[#0F172A]">
            Match Center — {category.name}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Format <strong className="text-[#0F172A]">{category.rules.matchFormat === 'BEST_OF_3' ? 'Best of 3' : 'Best of 5'}</strong> · Target {category.rules.regularSetTarget}/{category.rules.decidingSetTarget} poin (min. selisih {category.rules.minPointDiff}) ·{' '}
            <span className="font-mono tabular-nums font-semibold text-red-600">{liveCount} LIVE</span> ·{' '}
            <span className="font-mono tabular-nums font-semibold text-amber-700">{pendingApprovalCount} menunggu pengesahan</span>
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {[
            { id: 'ALL', label: `Semua (${matches.length})` },
            { id: 'LIVE', label: `Live (${liveCount})` },
            { id: 'COMPLETED', label: `Menunggu Sah (${pendingApprovalCount})` },
            { id: 'SCHEDULED', label: 'Terjadwal' },
            { id: 'APPROVED', label: 'Resmi' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                statusFilter === tab.id ? 'bg-white text-[#0F172A] shadow-sm' : 'text-slate-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {[
            { id: 'ALL', label: 'Semua Babak' },
            { id: 'POOL', label: 'Babak Pool' },
            { id: 'KNOCKOUT', label: 'Knockout' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStageFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                stageFilter === tab.id ? 'bg-white text-[#0F172A] shadow-sm' : 'text-slate-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <LoadingRows rows={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Tidak ada pertandingan pada filter ini"
          description="Ubah filter status atau buat jadwal melalui menu Jadwal & Fixture."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">No</th>
                  <th className="py-3 px-4">Tahap & Jadwal</th>
                  <th className="py-3 px-4">Pertandingan</th>
                  <th className="py-3 px-4">Rincian Set</th>
                  <th className="py-3 px-4 text-right">Set</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((m) => {
                  const teamA = m.teamAId ? teamMap.get(m.teamAId)?.name : m.teamALabel || 'TBD';
                  const teamB = m.teamBId ? teamMap.get(m.teamBId)?.name : m.teamBLabel || 'TBD';
                  const st = MATCH_STATUS_META[m.status];
                  const aWon = m.winnerId && m.winnerId === m.teamAId;
                  const bWon = m.winnerId && m.winnerId === m.teamBId;
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono tabular-nums font-bold text-[#172D4A]">
                        #{m.matchNumber}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold text-slate-800">{m.poolName || STAGE_LABEL[m.stage]}</p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {formatDateId(m.date)} · {m.startTime} · {m.courtName || '-'}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-[13px] text-[#0F172A]">
                          <span className={aWon ? 'font-bold text-[#172D4A]' : 'font-medium'}>{teamA}</span>
                          <span className="text-slate-400 mx-1.5">vs</span>
                          <span className={bWon ? 'font-bold text-[#172D4A]' : 'font-medium'}>{teamB}</span>
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Wasit: {m.refereeName || '-'}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-slate-600 whitespace-nowrap">
                        {m.sets.length > 0
                          ? m.sets.map((s) => `${s.scoreA}-${s.scoreB}`).join(' · ')
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-sm text-[#0F172A] whitespace-nowrap">
                        {m.sets.length > 0 ? `${m.setsWonA} - ${m.setsWonB}` : '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={st.colorClass}>{st.label}</span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openMatchConsole(m)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                            m.status === 'COMPLETED'
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : m.status === 'LIVE'
                              ? 'bg-[#2563EB] text-white hover:bg-blue-700'
                              : 'text-[#2563EB] hover:bg-blue-50'
                          }`}
                        >
                          {m.status === 'COMPLETED'
                            ? 'Sahkan'
                            : m.status === 'APPROVED'
                            ? 'Detail / Koreksi'
                            : 'Kelola Skor'}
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

      {/* Match Score Engine Console Modal */}
      <Modal
        open={Boolean(activeMatch)}
        onClose={() => setActiveMatch(null)}
        title={`Match #${activeMatch?.matchNumber || ''} · ${activeMatch?.poolName || (activeMatch ? STAGE_LABEL[activeMatch.stage] : '')}`}
        subtitle={`${activeMatch?.courtName || 'Lapangan'} · ${activeMatch?.date || ''} ${activeMatch?.startTime || ''} · Best of ${maxSets} (${category.rules.regularSetTarget}/${category.rules.decidingSetTarget}, min. selisih ${category.rules.minPointDiff})`}
        maxWidthClass="max-w-2xl"
      >
        {activeMatch && (
          <div className="space-y-6">
            {/* Match Scoreboard Header */}
            <div className="bg-[#172D4A] text-white rounded-xl p-5 flex items-center justify-between gap-4">
              <div className="flex-1 min-w-0">
                <p className="text-[11px] text-blue-200">Tim A</p>
                <p className="text-base font-bold font-display truncate mt-0.5">
                  {(activeMatch.teamAId && teamMap.get(activeMatch.teamAId)?.name) ||
                    activeMatch.teamALabel ||
                    'TBD'}
                </p>
              </div>
              <div className="text-center px-4 shrink-0">
                <p className="text-[11px] text-blue-200">
                  {MATCH_STATUS_META[activeMatch.status].label}
                </p>
                <p className="text-3xl font-extrabold font-mono tabular-nums tracking-tight mt-0.5">
                  {activeMatch.setsWonA} : {activeMatch.setsWonB}
                </p>
              </div>
              <div className="flex-1 min-w-0 text-right">
                <p className="text-[11px] text-blue-200">Tim B</p>
                <p className="text-base font-bold font-display truncate mt-0.5">
                  {(activeMatch.teamBId && teamMap.get(activeMatch.teamBId)?.name) ||
                    activeMatch.teamBLabel ||
                    'TBD'}
                </p>
              </div>
            </div>

            {/* Quick Start / Status Controls */}
            {(activeMatch.status === 'SCHEDULED' || activeMatch.status === 'READY') && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-xs text-slate-600">
                  Pertandingan belum dimulai. Klik mulai untuk mengaktifkan mode skor langsung (Live).
                </p>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleStartMatch}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  Mulai Pertandingan (LIVE)
                </button>
              </div>
            )}

            {/* Set-by-Set Score Input Grid */}
            {(!activeMatch.approvedAt || correctionMode) && !woMode && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-[#0F172A]">
                    Input Skor Per Set (Target {setsToWin} Set Kemenangan)
                  </h4>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={removeLastSet}
                      disabled={sets.length <= 1}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold border border-slate-300 rounded-md text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <Minus className="w-3 h-3" />
                      Hapus Set
                    </button>
                    <button
                      type="button"
                      onClick={addSetRow}
                      disabled={sets.length >= maxSets}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold border border-slate-300 rounded-md text-[#172D4A] hover:bg-slate-50 disabled:opacity-40"
                    >
                      <Plus className="w-3 h-3" />
                      Tambah Set
                    </button>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {sets.map((s, idx) => {
                    const isDeciding = idx + 1 === maxSets;
                    const target = isDeciding
                      ? category.rules.decidingSetTarget
                      : category.rules.regularSetTarget;
                    return (
                      <div
                        key={idx}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="w-28">
                          <p className="text-xs font-bold text-[#0F172A]">Set {idx + 1}</p>
                          <p className="text-[11px] text-slate-400">
                            Target {target} poin
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => updateSetScore(idx, 'scoreA', s.scoreA - 1)}
                            className="w-8 h-8 flex items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-slate-100"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={99}
                            value={s.scoreA}
                            onChange={(e) => updateSetScore(idx, 'scoreA', Number(e.target.value))}
                            className="w-16 py-1.5 text-center font-mono text-base font-bold border border-slate-300 rounded-lg tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => updateSetScore(idx, 'scoreA', s.scoreA + 1)}
                            className="w-8 h-8 flex items-center justify-center rounded-md bg-slate-100 hover:bg-slate-200 text-[#0F172A] font-bold"
                          >
                            +
                          </button>
                        </div>

                        <span className="text-slate-400 font-bold">:</span>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => updateSetScore(idx, 'scoreB', s.scoreB - 1)}
                            className="w-8 h-8 flex items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-slate-100"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={99}
                            value={s.scoreB}
                            onChange={(e) => updateSetScore(idx, 'scoreB', Number(e.target.value))}
                            className="w-16 py-1.5 text-center font-mono text-base font-bold border border-slate-300 rounded-lg tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => updateSetScore(idx, 'scoreB', s.scoreB + 1)}
                            className="w-8 h-8 flex items-center justify-center rounded-md bg-slate-100 hover:bg-slate-200 text-[#0F172A] font-bold"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Action buttons depending on normal vs correction mode */}
                {correctionMode ? (
                  <form onSubmit={handleCorrectScore} className="space-y-3 pt-2">
                    <div>
                      <label className="block text-xs font-semibold text-red-700 mb-1">
                        Alasan Koreksi Resmi (Wajib dicatat pada Audit Log & Histori)
                      </label>
                      <input
                        type="text"
                        required
                        minLength={5}
                        value={correctionReason}
                        onChange={(e) => setCorrectionReason(e.target.value)}
                        placeholder="Contoh: Koreksi salah ketik Set 2 sesuai lembar scoresheet resmi wasit 1"
                        className="w-full px-3.5 py-2 text-xs border border-red-300 rounded-lg"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setCorrectionMode(false)}
                        className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                      >
                        Simpan Koreksi & Hitung Ulang Klasemen
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setWoMode(true)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-red-600"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      Tetapkan Walkover (WO)
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSaveScore('LIVE')}
                        className="px-3.5 py-2 text-xs font-semibold text-[#172D4A] border border-slate-300 hover:bg-slate-50 rounded-lg"
                      >
                        Simpan Skor Live
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSaveScore('COMPLETE')}
                        className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
                      >
                        Selesaikan Pertandingan
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Walkover Form */}
            {woMode && (
              <form onSubmit={handleWalkover} className="space-y-4 p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <h4 className="text-xs font-bold text-[#0F172A]">Penetapan Walkover (WO)</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Tim Pemenang WO</label>
                    <select
                      value={woSide}
                      onChange={(e) => setWoSide(e.target.value as 'A' | 'B')}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="A">
                        Tim A — {(activeMatch.teamAId && teamMap.get(activeMatch.teamAId)?.name) || 'Tim A'}
                      </option>
                      <option value="B">
                        Tim B — {(activeMatch.teamBId && teamMap.get(activeMatch.teamBId)?.name) || 'Tim B'}
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Alasan Resmi</label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={woReason}
                      onChange={(e) => setWoReason(e.target.value)}
                      placeholder="Tim lawan tidak hadir melebihi batas waktu"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setWoMode(false)}
                    className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#172D4A] rounded-lg"
                  >
                    Konfirmasi Walkover
                  </button>
                </div>
              </form>
            )}

            {/* Approval Banner when COMPLETED */}
            {activeMatch.status === 'COMPLETED' && !correctionMode && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-emerald-900">
                  <p className="font-bold">Hasil Pertandingan Siap Disahkan</p>
                  <p className="mt-0.5">
                    Pengesahan akan mengunci skor dan langsung memperbarui klasemen pool atau memajukan pemenang di bracket.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleApproveMatch}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Sahkan Hasil Resmi
                </button>
              </div>
            )}

            {/* Approved Info & Correction Trigger */}
            {activeMatch.status === 'APPROVED' && !correctionMode && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-700">
                  <p className="font-semibold text-emerald-700">
                    Hasil Resmi Disahkan oleh {activeMatch.approvedBy || 'Admin'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Set: {activeMatch.sets.map((s) => `${s.scoreA}-${s.scoreB}`).join(' · ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCorrectionMode(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg whitespace-nowrap"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Koreksi Hasil Resmi
                </button>
              </div>
            )}

            {/* Match Result Correction History */}
            {matchHistory.length > 0 && (
              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                  <History className="w-3.5 h-3.5 text-slate-500" />
                  Riwayat Koreksi Hasil ({matchHistory.length})
                </div>
                <div className="space-y-2">
                  {matchHistory.map((h) => (
                    <div key={h.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="font-semibold text-[#172D4A]">{h.changedBy}</span>
                        <span className="font-mono">{formatDateTimeId(h.changedAt)}</span>
                      </div>
                      <p className="mt-1 text-slate-800">Alasan: {h.reason}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                        Lama: {h.previousSets.map((s) => `${s.scoreA}-${s.scoreB}`).join(', ')} → Baru:{' '}
                        {h.newSets.map((s) => `${s.scoreA}-${s.scoreB}`).join(', ')}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
