import React, { useEffect, useState } from 'react';
import { Lock, Unlock, Shuffle, ArrowRight, Download } from 'lucide-react';
import { apiRequest } from '../services/api';
import type { Category, DrawingMethod, DrawRecord, Team, Tournament } from '../types/volley';
import { formatDateTimeId } from '../utils/format';
import { exportReportToPdf } from '../utils/exporters';
import { EmptyState, LoadingRows } from '../components/UiPrimitives';
import type { NavSection } from '../components/SidebarLayout';

const METHOD_META: Record<DrawingMethod, { label: string; desc: string }> = {
  RANDOM: { label: 'Random Drawing', desc: 'Acak penuh secara merata ke seluruh pool' },
  SEEDED: { label: 'Seeded Drawing (Pot)', desc: 'Distribusi unggulan per pot agar tidak bertemu di pool yang sama' },
  SNAKE: { label: 'Snake Drawing', desc: 'Urutan zig-zag (A→D, D→A) menyeimbangkan kekuatan pool' },
  MANUAL: { label: 'Manual Drawing', desc: 'Penempatan dan pemindahan tim antar pool oleh panitia' },
};

export function DrawingPage({
  tournament,
  category,
  onNavigate,
  onToast,
}: {
  tournament?: Tournament;
  category?: Category;
  onNavigate: (s: NavSection) => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [teams, setTeams] = useState<Team[]>([]);
  const [draws, setDraws] = useState<DrawRecord[]>([]);
  const [selectedDrawId, setSelectedDrawId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [poolCount, setPoolCount] = useState(category?.poolCount || 4);
  const [method, setMethod] = useState<DrawingMethod>('SEEDED');
  const [customSeed, setCustomSeed] = useState('');

  const loadData = async () => {
    if (!category) return;
    setLoading(true);
    try {
      const [tRes, dRes] = await Promise.all([
        apiRequest<{ teams: Team[] }>(`/categories/${category.id}/teams`),
        apiRequest<{ draws: DrawRecord[] }>(`/categories/${category.id}/draws`),
      ]);
      setTeams(tRes.teams);
      setDraws(dRes.draws);
      setPoolCount(category.poolCount || 4);
      if (dRes.draws.length > 0) {
        setSelectedDrawId((prev) =>
          dRes.draws.some((x) => x.id === prev) ? prev : dRes.draws[0].id
        );
      } else {
        setSelectedDrawId('');
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal memuat data drawing.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [category?.id]);

  const activeDraw = draws.find((d) => d.id === selectedDrawId) || draws[0] || null;
  const latestDraw = draws[0] || null;
  const verifiedTeams = teams.filter((t) => t.registrationStatus === 'VERIFIED');
  const teamMap = new Map(teams.map((t) => [t.id, t]));

  const handleGenerateDraw = async () => {
    if (!category) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<{ draw: DrawRecord }>(
        `/categories/${category.id}/draws/generate`,
        {
          method: 'POST',
          body: {
            poolCount,
            method,
            randomSeed: customSeed.trim() || undefined,
          },
        }
      );
      await loadData();
      setSelectedDrawId(res.draw.id);
      onToast(
        'success',
        `Drawing v${res.draw.version} (${METHOD_META[method].label}) berhasil dibuat untuk ${verifiedTeams.length} tim.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal melakukan drawing.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMoveTeam = async (teamId: string, targetPoolId: string) => {
    if (!activeDraw) return;
    try {
      await apiRequest(`/draws/${activeDraw.id}/move-team`, {
        method: 'PUT',
        body: { teamId, targetPoolId },
      });
      await loadData();
      onToast('info', 'Posisi tim antar pool berhasil diperbarui.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal memindahkan tim.');
    }
  };

  const handleToggleLock = async () => {
    if (!activeDraw) return;
    try {
      const endpoint = activeDraw.locked
        ? `/draws/${activeDraw.id}/unlock`
        : `/draws/${activeDraw.id}/lock`;
      await apiRequest(endpoint, { method: 'POST' });
      await loadData();
      onToast(
        'success',
        activeDraw.locked
          ? 'Kunci drawing dibuka kembali.'
          : `Drawing v${activeDraw.version} resmi dikunci dan siap untuk penyusunan jadwal.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal mengubah status kunci drawing.');
    }
  };

  const handleExportPdf = () => {
    if (!tournament || !category || !activeDraw) return;
    exportReportToPdf(
      {
        title: `Hasil Drawing Pool (Versi ${activeDraw.version})`,
        tournamentName: tournament.name,
        organizerName: tournament.organizerName,
        categoryName: category.name,
        location: tournament.location,
        dateRange: `${tournament.startDate} s/d ${tournament.endDate}`,
        generatedAt: new Date().toISOString(),
        sections: activeDraw.pools.map((pool) => ({
          heading: `${pool.name} (${pool.teamIds.length} Tim)`,
          columns: ['No', 'Nama Tim', 'Kode', 'Asal/Klub', 'Seed'],
          rows: pool.teamIds.map((tid, idx) => {
            const tm = teamMap.get(tid);
            return [
              String(idx + 1),
              tm?.name || tid,
              tm?.shortName || '-',
              tm?.clubOrigin || '-',
              tm?.seedNumber ? `#${tm.seedNumber}` : '-',
            ];
          }),
        })),
      },
      `drawing-${tournament.slug}-v${activeDraw.version}.pdf`
    );
    onToast('success', 'Laporan PDF hasil drawing berhasil diunduh.');
  };

  if (!category) {
    return (
      <EmptyState
        title="Pilih kategori kompetisi"
        description="Pilih turnamen dan kategori terlebih dahulu untuk menjalankan Drawing Engine."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-[#0F172A]">
            Drawing Pool — {category.name}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            <span className="font-mono tabular-nums font-semibold text-[#0F172A]">{verifiedTeams.length}</span> tim terverifikasi siap diundi · Mendukung Random, Seeded Pot, Snake, dan penyesuaian Manual.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeDraw && (
            <>
              <button
                type="button"
                onClick={handleExportPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Cetak PDF
              </button>
              <button
                type="button"
                onClick={handleToggleLock}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                  activeDraw.locked
                    ? 'text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100'
                    : 'text-white bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {activeDraw.locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                {activeDraw.locked ? 'Buka Kunci Drawing' : 'Kunci Hasil Drawing'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('fixtures')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#172D4A] hover:bg-[#1e3a5f] rounded-lg whitespace-nowrap"
              >
                Susun Jadwal
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Drawing Engine Configuration Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold font-display text-[#0F172A]">Konfigurasi Pengundian</h3>
            <p className="text-xs text-slate-500">
              Setiap pengundian baru otomatis membuat versi baru tanpa menghapus riwayat versi sebelumnya.
            </p>
          </div>
          {latestDraw?.locked && (
            <span className="text-xs font-semibold text-emerald-700">
              Drawing v{latestDraw.version} Terkunci · Buka kunci untuk mengundi ulang
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Metode Drawing</label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as DrawingMethod)}
              disabled={Boolean(latestDraw?.locked)}
              className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
            >
              {Object.entries(METHOD_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Jumlah Pool (Fleksibel 1–16+)
            </label>
            <input
              type="number"
              min={1}
              max={Math.max(1, verifiedTeams.length)}
              value={poolCount}
              disabled={Boolean(latestDraw?.locked)}
              onChange={(e) => setPoolCount(Math.max(1, Number(e.target.value)))}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Random Seed (Opsional, untuk audit)
            </label>
            <input
              type="text"
              value={customSeed}
              disabled={Boolean(latestDraw?.locked)}
              onChange={(e) => setCustomSeed(e.target.value)}
              placeholder="Otomatis jika dikosongkan"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg disabled:bg-slate-100"
            />
          </div>

          <button
            type="button"
            disabled={submitting || Boolean(latestDraw?.locked) || verifiedTeams.length < 2}
            onClick={handleGenerateDraw}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap h-[34px]"
          >
            <Shuffle className="w-3.5 h-3.5" />
            {submitting ? 'Mengundi...' : 'Jalankan Drawing'}
          </button>
        </div>

        <p className="text-xs text-slate-500">
          {METHOD_META[method].desc} · Estimasi rata-rata{' '}
          <span className="font-mono font-semibold text-[#0F172A]">
            {poolCount > 0 ? (verifiedTeams.length / poolCount).toFixed(1) : 0}
          </span>{' '}
          tim per pool.
        </p>
      </div>

      {/* Draw Version History Bar */}
      {draws.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-slate-500">Riwayat Versi:</span>
            {draws.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedDrawId(d.id)}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  activeDraw?.id === d.id
                    ? 'bg-[#172D4A] text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                v{d.version} · {d.method} {d.locked ? '(Terkunci)' : ''}
              </button>
            ))}
          </div>
          {activeDraw && (
            <div className="text-slate-500 font-mono">
              Seed: <span className="text-[#0F172A] font-semibold">{activeDraw.randomSeed}</span> ·{' '}
              {formatDateTimeId(activeDraw.createdAt)}
            </div>
          )}
        </div>
      )}

      {/* Pools Result Grid */}
      {loading ? (
        <LoadingRows rows={4} />
      ) : !activeDraw ? (
        <EmptyState
          title="Belum ada hasil drawing untuk kategori ini"
          description="Pilih metode drawing dan jumlah pool di atas, lalu klik Jalankan Drawing untuk membentuk pembagian pool secara otomatis."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
          {activeDraw.pools.map((pool) => (
            <div
              key={pool.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
            >
              <div className="px-4 py-3 bg-[#172D4A] text-white flex items-center justify-between">
                <h4 className="font-display font-bold text-sm">{pool.name}</h4>
                <span className="font-mono tabular-nums text-xs text-blue-200">
                  {pool.teamIds.length} tim
                </span>
              </div>
              <div className="divide-y divide-slate-100 flex-1">
                {pool.teamIds.map((tid, idx) => {
                  const tm = teamMap.get(tid);
                  return (
                    <div key={tid} className="px-4 py-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#0F172A] truncate">
                          <span className="font-mono text-slate-400 mr-1.5">{idx + 1}.</span>
                          {tm?.name || tid}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {tm?.clubOrigin || '-'}
                          {tm?.seedNumber ? ` · Seed #${tm.seedNumber}` : ''}
                        </p>
                      </div>
                      {!activeDraw.locked && activeDraw.pools.length > 1 && (
                        <select
                          aria-label={`Pindahkan ${tm?.name}`}
                          value={pool.id}
                          onChange={(e) => handleMoveTeam(tid, e.target.value)}
                          className="text-[11px] border border-slate-200 rounded px-1.5 py-1 bg-slate-50 text-slate-600"
                        >
                          {activeDraw.pools.map((pOpt) => (
                            <option key={pOpt.id} value={pOpt.id}>
                              {pOpt.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
