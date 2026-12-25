import React, { useEffect, useState } from 'react';
import { RefreshCw, Download, ArrowRight } from 'lucide-react';
import { apiRequest } from '../services/api';
import type { Category, Pool, StandingRow, Tournament } from '../types/volley';
import { formatRatio } from '../utils/format';
import { exportReportToExcel, exportReportToPdf } from '../utils/exporters';
import { EmptyState, LoadingRows } from '../components/UiPrimitives';
import type { NavSection } from '../components/SidebarLayout';

export function StandingsPage({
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
  const [pools, setPools] = useState<Pool[]>([]);
  const [standings, setStandings] = useState<Record<string, StandingRow[]>>({});
  const [loading, setLoading] = useState(false);

  const loadStandings = async (notify = false) => {
    if (!category) return;
    setLoading(true);
    try {
      const res = await apiRequest<{ pools: Pool[]; standings: Record<string, StandingRow[]> }>(
        `/categories/${category.id}/standings`
      );
      setPools(res.pools);
      setStandings(res.standings);
      if (notify) {
        onToast('success', 'Klasemen dihitung ulang dari seluruh hasil pertandingan resmi (Approved).');
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal memuat klasemen.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStandings(false);
  }, [category?.id]);

  const buildReportDoc = () => ({
    title: 'Klasemen Resmi Babak Pool',
    tournamentName: tournament?.name || '',
    organizerName: tournament?.organizerName || '',
    categoryName: category?.name || '',
    location: tournament?.location || '',
    dateRange: tournament ? `${tournament.startDate} s/d ${tournament.endDate}` : '',
    generatedAt: new Date().toISOString(),
    sections: pools.map((p) => ({
      heading: p.name,
      columns: ['Pos', 'Tim', 'M', 'W', 'L', 'SW', 'SL', 'Set Ratio', 'PF', 'PA', 'Pts Ratio', 'PTS'],
      rows: (standings[p.id] || []).map((r) => [
        String(r.rank),
        r.teamName,
        String(r.played),
        String(r.won),
        String(r.lost),
        String(r.setsWon),
        String(r.setsLost),
        formatRatio(r.setRatio),
        String(r.pointsFor),
        String(r.pointsAgainst),
        formatRatio(r.pointsRatio),
        String(r.matchPoints),
      ]),
    })),
  });

  if (!category) {
    return (
      <EmptyState
        title="Pilih kategori kompetisi"
        description="Pilih turnamen dan kategori untuk melihat perhitungan klasemen pool otomatis."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-[#0F172A]">
            Klasemen Pool — {category.name}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Dihitung langsung dari hasil pertandingan resmi (Approved / Walkover) sesuai urutan tie-break regulasi FIVB.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => loadStandings(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Hitung Ulang
          </button>
          {pools.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => {
                  exportReportToPdf(buildReportDoc(), `klasemen-${tournament?.slug || 'turnamen'}.pdf`);
                  onToast('success', 'Laporan PDF klasemen berhasil diunduh.');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  exportReportToExcel(buildReportDoc(), `klasemen-${tournament?.slug || 'turnamen'}.xls`);
                  onToast('success', 'File Excel klasemen berhasil diunduh.');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={() => onNavigate('brackets')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg whitespace-nowrap"
              >
                Kualifikasi & Bracket
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {loading ? (
        <LoadingRows rows={6} />
      ) : pools.length === 0 ? (
        <EmptyState
          title="Belum ada pool pada kategori ini"
          description="Lakukan Drawing Pool dan selesaikan pertandingan untuk menampilkan klasemen otomatis."
          actionLabel="Buka Drawing Pool"
          onAction={() => onNavigate('drawing')}
        />
      ) : (
        <div className="space-y-6">
          {pools.map((pool) => {
            const rows = standings[pool.id] || [];
            return (
              <section
                key={pool.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                  <h3 className="font-display font-bold text-sm text-[#172D4A]">{pool.name}</h3>
                  <span className="text-xs text-slate-500">
                    {rows.filter((r) => r.qualified).length} tim teratas zona lolos babak gugur
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                        <th className="py-2.5 px-4 w-12">Pos</th>
                        <th className="py-2.5 px-4">Tim</th>
                        <th className="py-2.5 px-3 text-right">M</th>
                        <th className="py-2.5 px-3 text-right">W</th>
                        <th className="py-2.5 px-3 text-right">L</th>
                        <th className="py-2.5 px-3 text-right">SW</th>
                        <th className="py-2.5 px-3 text-right">SL</th>
                        <th className="py-2.5 px-3 text-right">Set Ratio</th>
                        <th className="py-2.5 px-3 text-right">PF</th>
                        <th className="py-2.5 px-3 text-right">PA</th>
                        <th className="py-2.5 px-3 text-right">Pts Ratio</th>
                        <th className="py-2.5 px-5 text-right text-[#172D4A]">PTS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {rows.map((r) => (
                        <tr
                          key={r.teamId}
                          className={r.qualified ? 'bg-blue-50/35 hover:bg-blue-50/60' : 'hover:bg-slate-50/70'}
                        >
                          <td className="py-3 px-4 font-mono tabular-nums font-bold text-[#172D4A]">
                            {r.rank}
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-semibold text-[13px] text-[#0F172A]">{r.teamName}</span>
                            {r.qualified && (
                              <span className="ml-2 text-[11px] font-semibold text-emerald-700">
                                Lolos
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">{r.played}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700">{r.won}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">{r.lost}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">{r.setsWon}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">{r.setsLost}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                            {formatRatio(r.setRatio)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">{r.pointsFor}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">{r.pointsAgainst}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                            {formatRatio(r.pointsRatio)}
                          </td>
                          <td className="py-3 px-5 text-right font-mono tabular-nums font-extrabold text-sm text-[#172D4A]">
                            {r.matchPoints}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}

          <p className="text-xs text-slate-500">
            Keterangan: M = Main · W = Menang · L = Kalah · SW/SL = Set Menang/Kalah · PF/PA = Poin Memasukkan/Kemasukan · PTS = Match Points (FIVB: 3-0/3-1 = 3/0, 3-2 = 2/1 · MAX = rasio tak hingga ketika SL/PA = 0).
          </p>
        </div>
      )}
    </div>
  );
}
