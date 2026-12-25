import React, { useEffect, useState } from 'react';
import { Plus, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../services/api';
import type { DisciplinaryEvent, DisciplinaryEventType, Match, Team } from '../types/volley';
import { formatDateTimeId } from '../utils/format';
import { EmptyState, Modal } from '../components/UiPrimitives';

const EVENT_LABELS: Record<DisciplinaryEventType, { label: string; colorClass: string }> = {
  YELLOW_CARD: { label: 'Kartu Kuning', colorClass: 'text-amber-700 font-semibold' },
  RED_CARD: { label: 'Kartu Merah', colorClass: 'text-red-700 font-semibold' },
  YELLOW_RED_CARD: { label: 'Kartu Kuning + Merah', colorClass: 'text-red-700 font-bold' },
  DISQUALIFICATION: { label: 'Diskualifikasi Pemain', colorClass: 'text-red-800 font-bold' },
  TEAM_SANCTION: { label: 'Sanksi Tim', colorClass: 'text-red-700 font-semibold' },
  PROTEST: { label: 'Protes Resmi', colorClass: 'text-blue-700 font-bold' },
  WALKOVER: { label: 'Walkover', colorClass: 'text-slate-700 font-semibold' },
  MATCH_INCIDENT: { label: 'Insiden Pertandingan', colorClass: 'text-slate-700 font-medium' },
};

export function DisciplinaryPage({
  orgId,
  onToast,
}: {
  orgId: string;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [events, setEvents] = useState<DisciplinaryEvent[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [modalOpen, setModalOpen] = useState(false);

  const [matchId, setMatchId] = useState('');
  const [teamId, setTeamId] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [eventType, setEventType] = useState<DisciplinaryEventType>('YELLOW_CARD');
  const [description, setDescription] = useState('');
  const [matchTeams, setMatchTeams] = useState<Team[]>([]);

  const loadData = async () => {
    try {
      const [opsRes, mRes] = await Promise.all([
        apiRequest<{ disciplinaryEvents: DisciplinaryEvent[] }>('/operations'),
        apiRequest<{ matches: Match[] }>('/matches'),
      ]);
      setEvents(opsRes.disciplinaryEvents);
      setMatches(mRes.matches);
      if (mRes.matches.length > 0 && !matchId) {
        setMatchId(mRes.matches[0].id);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal memuat catatan disiplin.');
    }
  };

  useEffect(() => {
    loadData();
  }, [orgId]);

  useEffect(() => {
    const m = matches.find((x) => x.id === matchId);
    if (!m) return;
    apiRequest<{ teams: Team[] }>(`/categories/${m.categoryId}/teams`)
      .then((res) => {
        const relevant = res.teams.filter((t) => t.id === m.teamAId || t.id === m.teamBId);
        setMatchTeams(relevant.length > 0 ? relevant : res.teams);
        if (relevant.length > 0) setTeamId(relevant[0].id);
      })
      .catch(() => setMatchTeams([]));
  }, [matchId, matches]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/disciplinary', {
        method: 'POST',
        body: { matchId, teamId, playerName, eventType, description },
      });
      setModalOpen(false);
      setPlayerName('');
      setDescription('');
      await loadData();
      onToast('success', 'Catatan disiplin resmi telah direkam (tidak mengubah skor secara otomatis).');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal mencatat kejadian disiplin.');
    }
  };

  const handleResolve = async (id: string) => {
    try {
      await apiRequest(`/disciplinary/${id}/resolve`, {
        method: 'PUT',
        body: { resolutionNote: 'Diputuskan dan ditutup oleh Komite Pertandingan.' },
      });
      await loadData();
      onToast('success', 'Protes / kejadian ditandai selesai (Resolved).');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menyelesaikan catatan.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-[#0F172A]">
            Disiplin, Kartu & Protes
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Pencatatan kartu kuning/merah, sanksi tim, insiden, dan protes resmi. Protes yang belum diputuskan otomatis memberi peringatan pada tahap Kualifikasi.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Catat Kejadian
        </button>
      </div>

      {events.length === 0 ? (
        <EmptyState
          title="Belum ada catatan disiplin"
          description="Catat kartu kuning, kartu merah, diskualifikasi, atau protes pertandingan di sini."
          actionLabel="Catat Kejadian"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="py-3 px-4">Match</th>
                  <th className="py-3 px-4">Jenis Kejadian</th>
                  <th className="py-3 px-4">Tim & Pemain</th>
                  <th className="py-3 px-4">Keterangan & Pencatat</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Keputusan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((ev) => {
                  const meta = EVENT_LABELS[ev.eventType];
                  return (
                    <tr key={ev.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-bold text-[#172D4A]">
                        #{ev.matchNumber}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={meta.colorClass}>{meta.label}</span>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0F172A]">{ev.teamName}</p>
                        <p className="text-[11px] text-slate-500">{ev.playerName}</p>
                      </td>
                      <td className="py-3 px-4 max-w-md">
                        <p className="text-slate-700">{ev.description}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Dicatat oleh {ev.recordedBy} · {formatDateTimeId(ev.createdAt)}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-semibold">
                        <span className={ev.resolved ? 'text-emerald-700' : 'text-amber-700'}>
                          {ev.resolved ? 'Selesai' : 'Menunggu Keputusan'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {!ev.resolved ? (
                          <button
                            type="button"
                            onClick={() => handleResolve(ev.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Putuskan
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">Tertutup</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Catat Kejadian Disiplin / Protes"
        subtitle="Pencatatan ini tidak akan mengubah hasil pertandingan secara otomatis tanpa keputusan resmi."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Pertandingan</label>
              <select
                required
                value={matchId}
                onChange={(e) => setMatchId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    Match #{m.matchNumber} ({m.poolName || m.stage}) · {m.date}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Kejadian</label>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value as DisciplinaryEventType)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {Object.entries(EVENT_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tim Terkait</label>
              <select
                required
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {matchTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Pemain / Ofisial</label>
              <input
                type="text"
                required
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Contoh: Rivan (#12) atau Coach"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kronologi / Keterangan Resmi</label>
            <textarea
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg">
              Batal
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg">
              Rekam Kejadian
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
