import React, { useEffect, useState } from 'react';
import { CalendarClock, AlertTriangle, CheckCircle2, Edit3 } from 'lucide-react';
import { apiRequest } from '../services/api';
import type {
  Category,
  Court,
  Match,
  Referee,
  ScheduleConflict,
  SchedulingStrategy,
  Team,
  Tournament,
} from '../types/volley';
import { formatDateId, MATCH_STATUS_META, STAGE_LABEL } from '../utils/format';
import { EmptyState, LoadingRows, Modal } from '../components/UiPrimitives';

export function FixturesPage({
  tournament,
  category,
  onToast,
}: {
  tournament?: Tournament;
  category?: Category;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [matches, setMatches] = useState<Match[]>([]);
  const [conflicts, setConflicts] = useState<ScheduleConflict[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [courts, setCourts] = useState<Court[]>([]);
  const [referees, setReferees] = useState<Referee[]>([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);

  // Generator config
  const [selectedCourtIds, setSelectedCourtIds] = useState<string[]>([]);
  const [startDate, setStartDate] = useState(
    tournament?.startDate || new Date().toISOString().slice(0, 10)
  );
  const [startTime, setStartTime] = useState('08:30');
  const [endTime, setEndTime] = useState('20:30');
  const [matchDurationMinutes, setMatchDurationMinutes] = useState(75);
  const [intervalMinutes, setIntervalMinutes] = useState(15);
  const [minRestMinutes, setMinRestMinutes] = useState(90);
  const [breakStart, setBreakStart] = useState('12:00');
  const [breakEnd, setBreakEnd] = useState('13:00');
  const [strategy, setStrategy] = useState<SchedulingStrategy>('BALANCED_REST');
  const [doubleRoundRobin, setDoubleRoundRobin] = useState(false);

  // Reschedule / Assign Referee modal
  const [editingMatch, setEditingMatch] = useState<Match | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editCourtId, setEditCourtId] = useState('');
  const [editRefId, setEditRefId] = useState('');

  const loadData = async () => {
    if (!category) return;
    setLoading(true);
    try {
      const [fixRes, teamRes, opsRes] = await Promise.all([
        apiRequest<{ matches: Match[]; conflicts: ScheduleConflict[] }>(
          `/categories/${category.id}/fixtures`
        ),
        apiRequest<{ teams: Team[] }>(`/categories/${category.id}/teams`),
        apiRequest<{ courts: Court[]; referees: Referee[] }>('/operations'),
      ]);
      setMatches(fixRes.matches);
      setConflicts(fixRes.conflicts);
      setTeams(teamRes.teams);
      setCourts(opsRes.courts);
      setReferees(opsRes.referees);
      setSelectedCourtIds((prev) =>
        prev.length > 0 ? prev : opsRes.courts.filter((c) => c.available).map((c) => c.id)
      );
      setDoubleRoundRobin(category.competitionFormat === 'DOUBLE_ROUND_ROBIN');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal memuat jadwal.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [category?.id]);

  const teamMap = new Map(teams.map((t) => [t.id, t]));

  const toggleCourt = (id: string) => {
    setSelectedCourtIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!category) return;
    if (selectedCourtIds.length === 0) {
      onToast('error', 'Pilih minimal 1 lapangan aktif.');
      return;
    }
    setGenerating(true);
    try {
      const res = await apiRequest<{ matches: Match[]; conflicts: ScheduleConflict[] }>(
        `/categories/${category.id}/fixtures/generate`,
        {
          method: 'POST',
          body: {
            courtIds: selectedCourtIds,
            startDate,
            startTime,
            endTime,
            matchDurationMinutes,
            intervalMinutes,
            minRestMinutes,
            breakStart: breakStart || undefined,
            breakEnd: breakEnd || undefined,
            strategy,
            doubleRoundRobin,
          },
        }
      );
      setMatches(res.matches);
      setConflicts(res.conflicts);
      onToast(
        res.conflicts.length === 0 ? 'success' : 'info',
        `${res.matches.length} pertandingan berhasil dijadwalkan (${res.conflicts.length} konflik terdeteksi).`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menyusun jadwal otomatis.');
    } finally {
      setGenerating(false);
    }
  };

  const openReschedule = (m: Match) => {
    setEditingMatch(m);
    setEditDate(m.date);
    setEditStart(m.startTime);
    setEditEnd(m.endTime);
    setEditCourtId(m.courtId || '');
    setEditRefId(m.refereeId || '');
  };

  const handleSaveReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMatch) return;
    try {
      await apiRequest(`/matches/${editingMatch.id}/schedule`, {
        method: 'PUT',
        body: {
          date: editDate,
          startTime: editStart,
          endTime: editEnd,
          courtId: editCourtId || null,
          refereeId: editRefId || null,
        },
      });
      setEditingMatch(null);
      await loadData();
      onToast('success', `Jadwal & wasit Match #${editingMatch.matchNumber} berhasil diperbarui.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Bentrok jadwal terdeteksi.');
    }
  };

  if (!category) {
    return (
      <EmptyState
        title="Pilih kategori kompetisi"
        description="Pilih turnamen dan kategori untuk menyusun jadwal multi-lapangan otomatis."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold font-display text-[#0F172A]">
          Fixture Generator & Jadwal — {category.name}
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Algoritma Circle-Method Round Robin dengan penjadwalan multi-lapangan anti-bentrok, jeda istirahat tim, dan validasi jam operasional.
        </p>
      </div>

      {/* Generator Form */}
      <form
        onSubmit={handleGenerate}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold font-display text-[#0F172A]">
            Parameter Penjadwalan Otomatis
          </h3>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={doubleRoundRobin}
              onChange={(e) => setDoubleRoundRobin(e.target.checked)}
              className="rounded border-slate-300 text-[#2563EB]"
            />
            Double Round Robin (Home & Away)
          </label>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          <div className="col-span-2 sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Mulai</label>
            <input
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Jam Buka</label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Jam Tutup</label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Istirahat Mulai</label>
            <input
              type="time"
              value={breakStart}
              onChange={(e) => setBreakStart(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Istirahat Selesai</label>
            <input
              type="time"
              value={breakEnd}
              onChange={(e) => setBreakEnd(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Durasi Match (menit)</label>
            <input
              type="number"
              min={30}
              max={180}
              value={matchDurationMinutes}
              onChange={(e) => setMatchDurationMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Interval Lapangan (mnt)</label>
            <input
              type="number"
              min={0}
              max={60}
              value={intervalMinutes}
              onChange={(e) => setIntervalMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Min. Istirahat Tim (mnt)</label>
            <input
              type="number"
              min={0}
              max={480}
              value={minRestMinutes}
              onChange={(e) => setMinRestMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Strategi Optimasi</label>
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as SchedulingStrategy)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="BALANCED_REST">Balanced Rest Time</option>
              <option value="MINIMIZE_DURATION">Minimize Total Duration</option>
              <option value="MAXIMIZE_COURTS">Maximize Court Utilization</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-slate-600">Lapangan Aktif:</span>
            {courts.map((c) => (
              <label
                key={c.id}
                className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700"
              >
                <input
                  type="checkbox"
                  checked={selectedCourtIds.includes(c.id)}
                  disabled={!c.available}
                  onChange={() => toggleCourt(c.id)}
                  className="rounded border-slate-300 text-[#2563EB]"
                />
                <span>
                  {c.name} {!c.available && '(Nonaktif)'}
                </span>
              </label>
            ))}
          </div>

          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <CalendarClock className="w-4 h-4" />
            {generating ? 'Menyusun Jadwal...' : 'Generate Jadwal Otomatis'}
          </button>
        </div>
      </form>

      {/* Conflict Diagnostic Banner */}
      {matches.length > 0 && (
        <div
          className={`px-5 py-3.5 rounded-xl border flex items-start gap-3 text-xs ${
            conflicts.length === 0
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {conflicts.length === 0 ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <strong className="font-semibold">Validasi Jadwal Lolos (0 Konflik)</strong> — Tidak ada tim bermain bersamaan, tidak ada lapangan bentrok, dan tidak ada penugasan wasit ganda pada {matches.length} pertandingan.
              </div>
            </>
          ) : (
            <>
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">{conflicts.length} Peringatan / Konflik Jadwal Terdeteksi:</p>
                {conflicts.slice(0, 5).map((c, idx) => (
                  <p key={idx}>• {c.message}</p>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Fixtures Table */}
      {loading ? (
        <LoadingRows rows={6} />
      ) : matches.length === 0 ? (
        <EmptyState
          title="Belum ada jadwal pertandingan"
          description="Pastikan Drawing Pool sudah dibuat, lalu klik Generate Jadwal Otomatis di atas."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">No</th>
                  <th className="py-3 px-4">Tahap / Pool</th>
                  <th className="py-3 px-4">Tanggal & Jam</th>
                  <th className="py-3 px-4">Lapangan</th>
                  <th className="py-3 px-4">Pertandingan</th>
                  <th className="py-3 px-4">Wasit</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Atur</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {matches.map((m) => {
                  const teamA = m.teamAId ? teamMap.get(m.teamAId)?.name : m.teamALabel || 'TBD';
                  const teamB = m.teamBId ? teamMap.get(m.teamBId)?.name : m.teamBLabel || 'TBD';
                  const st = MATCH_STATUS_META[m.status];
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono tabular-nums font-bold text-[#172D4A]">
                        #{m.matchNumber}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-600">
                        {m.poolName || STAGE_LABEL[m.stage]} · R{m.roundNumber}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-mono tabular-nums text-slate-800">
                        {formatDateId(m.date)} · {m.startTime}–{m.endTime}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                        {m.courtName || '-'}
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#0F172A]">
                        {teamA} <span className="text-slate-400 font-normal">vs</span> {teamB}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {m.refereeName || <span className="text-slate-400">Belum ditugaskan</span>}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={st.colorClass}>{st.label}</span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openReschedule(m)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Ubah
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

      {/* Reschedule & Referee Modal */}
      <Modal
        open={Boolean(editingMatch)}
        onClose={() => setEditingMatch(null)}
        title={`Jadwal & Wasit — Match #${editingMatch?.matchNumber || ''}`}
        subtitle="Sistem otomatis memblokir bentrok lapangan, bentrok tim, dan penugasan wasit ganda."
      >
        <form onSubmit={handleSaveReschedule} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal</label>
              <input
                type="date"
                required
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jam Mulai</label>
              <input
                type="time"
                required
                value={editStart}
                onChange={(e) => setEditStart(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jam Selesai</label>
              <input
                type="time"
                required
                value={editEnd}
                onChange={(e) => setEditEnd(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Lapangan</label>
              <select
                value={editCourtId}
                onChange={(e) => setEditCourtId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Pilih Lapangan --</option>
                {courts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Wasit 1</label>
              <select
                value={editRefId}
                onChange={(e) => setEditRefId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Belum Ditugaskan --</option>
                {referees.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.certification})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingMatch(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
            >
              Simpan Jadwal
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
