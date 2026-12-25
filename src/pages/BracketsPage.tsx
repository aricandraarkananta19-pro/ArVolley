import React, { useEffect, useState } from 'react';
import { GitBranch, AlertTriangle, CheckCircle2, Trophy, Download } from 'lucide-react';
import { apiRequest } from '../services/api';
import type {
  Bracket,
  BracketSlot,
  Category,
  Match,
  QualificationPreview,
  Team,
  Tournament,
} from '../types/volley';
import { formatRatio, MATCH_STATUS_META, STAGE_LABEL } from '../utils/format';
import { exportReportToPdf } from '../utils/exporters';
import { EmptyState, LoadingRows } from '../components/UiPrimitives';

export function BracketsPage({
  tournament,
  category,
  onOpenMatchScore,
  onToast,
}: {
  tournament?: Tournament;
  category?: Category;
  onOpenMatchScore: (matchId: string, tournamentId: string, categoryId: string) => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [preview, setPreview] = useState<QualificationPreview | null>(null);
  const [bracket, setBracket] = useState<Bracket | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);

  const [pairingMode, setPairingMode] = useState<'CROSS_POOL' | 'SEEDED' | 'MANUAL'>('CROSS_POOL');
  const [includeThirdPlace, setIncludeThirdPlace] = useState(true);

  const loadData = async () => {
    if (!category) return;
    setLoading(true);
    try {
      const [qRes, bRes, tRes] = await Promise.all([
        apiRequest<{ preview: QualificationPreview }>(`/categories/${category.id}/qualification/preview`),
        apiRequest<{ bracket: Bracket | null; matches: Match[] }>(`/categories/${category.id}/brackets`),
        apiRequest<{ teams: Team[] }>(`/categories/${category.id}/teams`),
      ]);
      setPreview(qRes.preview);
      setBracket(bRes.bracket);
      setMatches(bRes.matches);
      setTeams(tRes.teams);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal memuat data kualifikasi & bracket.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [category?.id]);

  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const matchMap = new Map(matches.map((m) => [m.id, m]));

  const handleGenerateBracket = async () => {
    if (!category) return;
    setGenerating(true);
    try {
      await apiRequest(`/categories/${category.id}/brackets/generate`, {
        method: 'POST',
        body: { pairingMode, includeThirdPlace },
      });
      await loadData();
      onToast('success', 'Knockout Bracket berhasil dibuat dan jadwal babak gugur siap dimainkan.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal membuat Knockout Bracket.');
    } finally {
      setGenerating(false);
    }
  };

  const handleExportBracketPdf = () => {
    if (!tournament || !category || !bracket) return;
    exportReportToPdf(
      {
        title: 'Knockout Bracket & Hasil Babak Gugur',
        tournamentName: tournament.name,
        organizerName: tournament.organizerName,
        categoryName: category.name,
        location: tournament.location,
        dateRange: `${tournament.startDate} s/d ${tournament.endDate}`,
        generatedAt: new Date().toISOString(),
        sections: [
          {
            heading: 'Bagan Babak Gugur',
            columns: ['Babak', 'No Match', 'Tim A', 'Tim B', 'Skor Set', 'Status'],
            rows: bracket.slots.map((slot) => {
              const m = slot.matchId ? matchMap.get(slot.matchId) : undefined;
              const nameA = (slot.teamAId && teamMap.get(slot.teamAId)?.name) || slot.teamALabel;
              const nameB = (slot.teamBId && teamMap.get(slot.teamBId)?.name) || slot.teamBLabel;
              return [
                STAGE_LABEL[slot.roundName],
                m ? `#${m.matchNumber}` : slot.isBye ? 'BYE' : '-',
                nameA,
                nameB,
                m && m.sets.length > 0 ? `${m.setsWonA} - ${m.setsWonB}` : '-',
                m ? MATCH_STATUS_META[m.status].label : slot.isBye ? 'Auto Lolos' : '-',
              ];
            }),
          },
        ],
      },
      `bracket-${tournament.slug}-${category.name.toLowerCase().replace(/\s+/g, '-')}.pdf`
    );
    onToast('success', 'PDF Knockout Bracket berhasil diunduh.');
  };

  if (!category) {
    return (
      <EmptyState
        title="Pilih kategori kompetisi"
        description="Pilih turnamen dan kategori untuk meninjau tim lolos dan mengelola Knockout Bracket."
      />
    );
  }

  // Group main bracket slots by roundIndex (exclude THIRD_PLACE for separate highlight)
  const mainSlots = bracket ? bracket.slots.filter((s) => s.roundName !== 'THIRD_PLACE') : [];
  const thirdPlaceSlot = bracket?.slots.find((s) => s.roundName === 'THIRD_PLACE') || null;
  const roundsMap = new Map<number, BracketSlot[]>();
  mainSlots.forEach((s) => {
    const arr = roundsMap.get(s.roundIndex) || [];
    arr.push(s);
    roundsMap.set(s.roundIndex, arr);
  });
  const roundColumns = Array.from(roundsMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([rIdx, slots]) => ({
      roundIndex: rIdx,
      stageName: STAGE_LABEL[slots[0]?.roundName || 'FINAL'],
      slots: slots.sort((a, b) => a.slotOrder - b.slotOrder),
    }));

  const renderSlotCard = (slot: BracketSlot) => {
    const m = slot.matchId ? matchMap.get(slot.matchId) : undefined;
    const nameA = (slot.teamAId && teamMap.get(slot.teamAId)?.name) || slot.teamALabel;
    const nameB = (slot.teamBId && teamMap.get(slot.teamBId)?.name) || slot.teamBLabel;
    const aWon = Boolean(slot.winnerId && slot.winnerId === slot.teamAId);
    const bWon = Boolean(slot.winnerId && slot.winnerId === slot.teamBId);
    const statusMeta = m ? MATCH_STATUS_META[m.status] : null;

    return (
      <div
        key={slot.id}
        className="bg-white border border-slate-200 rounded-xl overflow-hidden w-[270px] shrink-0"
      >
        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px]">
          <span className="font-mono font-bold text-[#172D4A]">
            {m ? `Match #${m.matchNumber}` : slot.isBye ? 'BYE' : STAGE_LABEL[slot.roundName]}
          </span>
          {statusMeta && <span className={statusMeta.colorClass}>{statusMeta.label}</span>}
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          <div
            className={`px-3.5 py-2.5 flex items-center justify-between gap-2 ${
              aWon ? 'bg-emerald-50/60 font-bold text-[#0F172A]' : 'text-slate-700'
            }`}
          >
            <span className="truncate">{nameA}</span>
            <span className="font-mono tabular-nums font-bold text-sm shrink-0">
              {m && m.sets.length > 0 ? m.setsWonA : '—'}
            </span>
          </div>
          <div
            className={`px-3.5 py-2.5 flex items-center justify-between gap-2 ${
              bWon ? 'bg-emerald-50/60 font-bold text-[#0F172A]' : 'text-slate-700'
            }`}
          >
            <span className="truncate">{nameB}</span>
            <span className="font-mono tabular-nums font-bold text-sm shrink-0">
              {m && m.sets.length > 0 ? m.setsWonB : '—'}
            </span>
          </div>
        </div>
        {m && (
          <div className="px-3.5 py-2 bg-slate-50/60 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <span className="text-slate-500 font-mono truncate">
              {m.sets.length > 0 ? m.sets.map((s) => `${s.scoreA}-${s.scoreB}`).join(', ') : `${m.date} ${m.startTime}`}
            </span>
            <button
              type="button"
              onClick={() => onOpenMatchScore(m.id, m.tournamentId, m.categoryId)}
              className="font-semibold text-[#2563EB] hover:underline shrink-0 ml-2"
            >
              {m.status === 'APPROVED' ? 'Detail' : 'Skor'}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-[#0F172A]">
            Kualifikasi & Knockout Bracket — {category.name}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Validasi kelolosan fase grup, pembuatan bagan Cross-Pool / Seeded, progresi pemenang otomatis, dan penentuan juara.
          </p>
        </div>

        {bracket && (
          <button
            type="button"
            onClick={handleExportBracketPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh PDF Bracket
          </button>
        )}
      </div>

      {/* Champion Podium Banner (when Final or Third Place decided) */}
      {bracket && (bracket.championId || bracket.thirdPlaceId) && (
        <div className="bg-[#172D4A] text-white rounded-xl p-6 flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
              <Trophy className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-blue-200">Podium Resmi — {category.name}</p>
              <h3 className="text-xl font-bold font-display mt-0.5">
                {bracket.championId
                  ? `Juara 1: ${teamMap.get(bracket.championId)?.name || 'Juara'}`
                  : 'Menunggu Hasil Final'}
              </h3>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs">
            {bracket.runnerUpId && (
              <div>
                <p className="text-slate-300">Juara 2 (Runner-Up)</p>
                <p className="font-bold text-white text-sm mt-0.5">
                  {teamMap.get(bracket.runnerUpId)?.name}
                </p>
              </div>
            )}
            {bracket.thirdPlaceId && (
              <div>
                <p className="text-slate-300">Juara 3</p>
                <p className="font-bold text-white text-sm mt-0.5">
                  {teamMap.get(bracket.thirdPlaceId)?.name}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {loading ? (
        <LoadingRows rows={5} />
      ) : (
        <>
          {/* Qualification Readiness & Preview Section */}
          {preview && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold font-display text-[#0F172A]">
                    Preview Kelolosan Fase Grup ({preview.qualifiedTeams.length} Tim Lolos)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Otomatis memverifikasi status pengesahan seluruh pertandingan pool dan protes terbuka sebelum menyusun bracket.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={pairingMode}
                    onChange={(e) => setPairingMode(e.target.value as 'CROSS_POOL' | 'SEEDED' | 'MANUAL')}
                    className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="CROSS_POOL">Cross-Pool Bracket (A1 vs B2)</option>
                    <option value="SEEDED">Seeded Bracket (#1 vs #N)</option>
                    <option value="MANUAL">Manual Seeding</option>
                  </select>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={includeThirdPlace}
                      onChange={(e) => setIncludeThirdPlace(e.target.checked)}
                      className="rounded border-slate-300 text-[#2563EB]"
                    />
                    Perebutan Juara 3
                  </label>
                  <button
                    type="button"
                    disabled={generating || preview.qualifiedTeams.length < 2}
                    onClick={handleGenerateBracket}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    <GitBranch className="w-3.5 h-3.5" />
                    {generating
                      ? 'Membentuk Bracket...'
                      : bracket
                      ? 'Regenerate Bracket'
                      : 'Approve & Buat Bracket'}
                  </button>
                </div>
              </div>

              {preview.warnings.length > 0 ? (
                <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    {preview.warnings.map((w, idx) => (
                      <p key={idx}>{w}</p>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 text-xs text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Seluruh pertandingan pool telah disahkan dan tidak ada protes terbuka. Daftar tim lolos siap dijadikan Knockout Bracket resmi.
                  </span>
                </div>
              )}

              {preview.qualifiedTeams.length > 0 && (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2.5 px-4">Seed</th>
                        <th className="py-2.5 px-4">Tim Lolos</th>
                        <th className="py-2.5 px-4">Dasar Kelolosan</th>
                        <th className="py-2.5 px-4 text-right">PTS</th>
                        <th className="py-2.5 px-4 text-right">Set Ratio</th>
                        <th className="py-2.5 px-4 text-right">Pts Ratio</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {preview.qualifiedTeams.map((q) => (
                        <tr key={q.teamId}>
                          <td className="py-2.5 px-4 font-mono font-bold text-[#172D4A]">#{q.seed}</td>
                          <td className="py-2.5 px-4 font-semibold text-[#0F172A]">{q.teamName}</td>
                          <td className="py-2.5 px-4 text-slate-600">{q.basis}</td>
                          <td className="py-2.5 px-4 text-right font-mono font-bold text-[#172D4A]">{q.matchPoints}</td>
                          <td className="py-2.5 px-4 text-right font-mono text-slate-600">{formatRatio(q.setRatio)}</td>
                          <td className="py-2.5 px-4 text-right font-mono text-slate-600">{formatRatio(q.pointsRatio)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Visual Knockout Bracket Tree */}
          {bracket ? (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold font-display text-[#0F172A]">
                  Bagan Pertandingan Babak Gugur ({bracket.pairingMode.replace('_', ' ')})
                </h3>
                <span className="text-xs text-slate-500">
                  Klik "Skor" pada kartu pertandingan untuk mengisi atau mengesahkan hasil — pemenang maju otomatis.
                </span>
              </div>

              <div className="bg-slate-100/80 border border-slate-200 rounded-xl p-6 overflow-x-auto">
                <div className="flex items-stretch gap-8 min-w-max">
                  {roundColumns.map((col) => (
                    <div key={col.roundIndex} className="flex flex-col">
                      <p className="text-xs font-bold font-display text-[#172D4A] mb-4 pb-2 border-b border-slate-300">
                        {col.stageName}
                      </p>
                      <div className="flex-1 flex flex-col justify-around gap-5">
                        {col.slots.map((slot) => renderSlotCard(slot))}
                      </div>
                    </div>
                  ))}

                  {thirdPlaceSlot && (
                    <div className="flex flex-col pl-6 border-l border-slate-300">
                      <p className="text-xs font-bold font-display text-amber-800 mb-4 pb-2 border-b border-slate-300">
                        Perebutan Juara 3
                      </p>
                      <div className="flex-1 flex flex-col justify-center">
                        {renderSlotCard(thirdPlaceSlot)}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>
          ) : (
            <EmptyState
              title="Knockout Bracket belum dibuat"
              description="Klik tombol Approve & Buat Bracket di atas untuk membentuk bagan babak gugur secara otomatis berdasarkan klasemen pool."
            />
          )}
        </>
      )}
    </div>
  );
}
