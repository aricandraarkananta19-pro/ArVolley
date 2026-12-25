import React, { useEffect, useState } from 'react';
import { FileText, FileSpreadsheet } from 'lucide-react';
import { apiRequest } from '../services/api';
import type {
  Athlete,
  Bracket,
  Category,
  DrawRecord,
  Match,
  StandingRow,
  Team,
  Tournament,
} from '../types/volley';
import { formatRatio, MATCH_STATUS_META, STAGE_LABEL } from '../utils/format';
import {
  exportReportToExcel,
  exportReportToPdf,
  type BrandedReportDocument,
  type ReportTableSection,
} from '../utils/exporters';
import { EmptyState, LoadingRows } from '../components/UiPrimitives';

interface ReportBundle {
  generatedAt: string;
  tournament: Tournament;
  category: Category;
  teams: Team[];
  athletes: Athlete[];
  draw: DrawRecord | null;
  matches: Match[];
  standings: Record<string, StandingRow[]>;
  bracket: Bracket | null;
}

type ReportKey =
  | 'teams'
  | 'athletes'
  | 'drawing'
  | 'schedule'
  | 'results'
  | 'standings'
  | 'bracket'
  | 'final';

const REPORT_CATALOG: Array<{
  key: ReportKey;
  title: string;
  desc: string;
  supportsPdf: boolean;
  supportsExcel: boolean;
}> = [
  { key: 'teams', title: 'Laporan Pendaftaran Tim', desc: 'Daftar seluruh tim peserta, singkatan, unggulan, manajer, pelatih, dan status verifikasi.', supportsPdf: true, supportsExcel: true },
  { key: 'athletes', title: 'Daftar Atlet & Roster', desc: 'Data resmi seluruh atlet per tim, nomor punggung, posisi bermain, dan status kapten.', supportsPdf: true, supportsExcel: true },
  { key: 'drawing', title: 'Berita Acara Hasil Drawing', desc: 'Pembagian pool resmi lengkap dengan metode pengundian, versi, dan random seed audit.', supportsPdf: true, supportsExcel: false },
  { key: 'schedule', title: 'Jadwal Pertandingan Multi-Lapangan', desc: 'Daftar nomor pertandingan, tanggal, jam, lapangan, wasit, dan pasangan tim.', supportsPdf: true, supportsExcel: true },
  { key: 'results', title: 'Hasil Pertandingan & Skor Set', desc: 'Rekap seluruh pertandingan selesai/resmi lengkap dengan rincian skor tiap set.', supportsPdf: true, supportsExcel: true },
  { key: 'standings', title: 'Klasemen Resmi Pool', desc: 'Peringkat pool FIVB lengkap (M, W, L, SW, SL, Set Ratio, PF, PA, Pts Ratio, PTS).', supportsPdf: true, supportsExcel: true },
  { key: 'bracket', title: 'Bagan Knockout Bracket', desc: 'Struktur babak gugur (Perempat Final, Semi Final, Perebutan Juara 3, Final) & pemenang.', supportsPdf: true, supportsExcel: false },
  { key: 'final', title: 'Laporan Akhir Kompetisi (Final Report)', desc: 'Dokumen komprehensif menggabungkan hasil drawing, klasemen akhir, babak gugur, dan daftar juara.', supportsPdf: true, supportsExcel: true },
];

export function ReportsPage({
  category,
  onToast,
}: {
  category?: Category;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [bundle, setBundle] = useState<ReportBundle | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!category) {
      setBundle(null);
      return;
    }
    setLoading(true);
    apiRequest<ReportBundle>(`/reports/bundle/${category.id}`)
      .then((res) => setBundle(res))
      .catch((err) => onToast('error', err instanceof Error ? err.message : 'Gagal memuat data laporan.'))
      .finally(() => setLoading(false));
  }, [category?.id]);

  if (!category) {
    return (
      <EmptyState
        title="Pilih kategori kompetisi"
        description="Pilih turnamen dan kategori untuk mengekspor laporan resmi PDF dan Excel langsung dari database."
      />
    );
  }

  const buildDocument = (key: ReportKey): BrandedReportDocument | null => {
    if (!bundle) return null;
    const { tournament, teams, athletes, draw, matches, standings, bracket } = bundle;
    const teamMap = new Map(teams.map((t) => [t.id, t]));
    const matchMap = new Map(matches.map((m) => [m.id, m]));

    const teamName = (id: string | null, fallback?: string) =>
      (id && teamMap.get(id)?.name) || fallback || 'TBD';

    const sections: ReportTableSection[] = [];

    const addTeamsSection = () => {
      sections.push({
        heading: 'Tim Peserta Terdaftar',
        columns: ['No', 'Nama Tim', 'Kode', 'Asal/Klub', 'Seed', 'Manajer', 'Pelatih', 'Status'],
        rows: teams.map((t, idx) => [
          String(idx + 1),
          t.name,
          t.shortName,
          t.clubOrigin || '-',
          t.seedNumber ? `#${t.seedNumber}` : '-',
          t.managerName || '-',
          t.coachName || '-',
          t.registrationStatus,
        ]),
      });
    };

    const addAthletesSection = () => {
      sections.push({
        heading: 'Daftar Atlet Resmi',
        columns: ['Tim', 'No', 'Nama Atlet', 'Posisi', 'Tgl Lahir', 'Kapten'],
        rows: athletes.map((a) => [
          teamMap.get(a.teamId)?.name || '-',
          `#${a.jerseyNumber}`,
          a.fullName,
          a.position,
          a.dateOfBirth,
          a.isCaptain ? 'Ya' : '-',
        ]),
      });
    };

    const addDrawingSections = () => {
      if (!draw) {
        sections.push({ heading: 'Hasil Drawing', columns: ['Info'], rows: [['Belum ada drawing.']] });
        return;
      }
      draw.pools.forEach((p) => {
        sections.push({
          heading: `${p.name} (Draw v${draw.version} · ${draw.method} · Seed ${draw.randomSeed})`,
          columns: ['Urutan', 'Nama Tim', 'Kode', 'Asal/Klub', 'Seed'],
          rows: p.teamIds.map((tid, idx) => {
            const tm = teamMap.get(tid);
            return [
              String(idx + 1),
              tm?.name || tid,
              tm?.shortName || '-',
              tm?.clubOrigin || '-',
              tm?.seedNumber ? `#${tm.seedNumber}` : '-',
            ];
          }),
        });
      });
    };

    const addScheduleSection = () => {
      sections.push({
        heading: 'Jadwal Pertandingan',
        columns: ['No', 'Babak', 'Tanggal', 'Waktu', 'Lapangan', 'Tim A', 'Tim B', 'Wasit'],
        rows: matches.map((m) => [
          `#${m.matchNumber}`,
          m.poolName || STAGE_LABEL[m.stage],
          m.date,
          `${m.startTime}-${m.endTime}`,
          m.courtName || '-',
          teamName(m.teamAId, m.teamALabel),
          teamName(m.teamBId, m.teamBLabel),
          m.refereeName || '-',
        ]),
      });
    };

    const addResultsSection = () => {
      const done = matches.filter((m) => m.sets.length > 0);
      sections.push({
        heading: 'Hasil Pertandingan',
        columns: ['No', 'Babak', 'Tim A', 'Tim B', 'Skor Set', 'Rincian Set', 'Status'],
        rows: done.map((m) => [
          `#${m.matchNumber}`,
          m.poolName || STAGE_LABEL[m.stage],
          teamName(m.teamAId, m.teamALabel),
          teamName(m.teamBId, m.teamBLabel),
          `${m.setsWonA} - ${m.setsWonB}`,
          m.sets.map((s) => `${s.scoreA}-${s.scoreB}`).join(', '),
          MATCH_STATUS_META[m.status].label,
        ]),
      });
    };

    const addStandingsSections = () => {
      if (!draw) return;
      draw.pools.forEach((p) => {
        const rows = standings[p.id] || [];
        sections.push({
          heading: `Klasemen ${p.name}`,
          columns: ['Pos', 'Tim', 'M', 'W', 'L', 'SW', 'SL', 'Set Ratio', 'PF', 'PA', 'PTS'],
          rows: rows.map((r) => [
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
            String(r.matchPoints),
          ]),
        });
      });
    };

    const addBracketSection = () => {
      if (!bracket) {
        sections.push({ heading: 'Knockout Bracket', columns: ['Info'], rows: [['Belum ada bracket.']] });
        return;
      }
      sections.push({
        heading: 'Bagan Babak Gugur & Podium',
        columns: ['Babak', 'No Match', 'Tim A', 'Tim B', 'Skor', 'Pemenang'],
        rows: bracket.slots.map((s) => {
          const m = s.matchId ? matchMap.get(s.matchId) : undefined;
          return [
            STAGE_LABEL[s.roundName],
            m ? `#${m.matchNumber}` : s.isBye ? 'BYE' : '-',
            teamName(s.teamAId, s.teamALabel),
            teamName(s.teamBId, s.teamBLabel),
            m && m.sets.length > 0 ? `${m.setsWonA}-${m.setsWonB}` : '-',
            s.winnerId ? teamName(s.winnerId) : '-',
          ];
        }),
      });
    };

    if (key === 'teams') addTeamsSection();
    else if (key === 'athletes') addAthletesSection();
    else if (key === 'drawing') addDrawingSections();
    else if (key === 'schedule') addScheduleSection();
    else if (key === 'results') addResultsSection();
    else if (key === 'standings') addStandingsSections();
    else if (key === 'bracket') addBracketSection();
    else {
      // Final comprehensive report
      addDrawingSections();
      addStandingsSections();
      addBracketSection();
      addResultsSection();
    }

    const title = REPORT_CATALOG.find((c) => c.key === key)?.title || 'Laporan Kompetisi';
    return {
      title,
      tournamentName: tournament.name,
      organizerName: tournament.organizerName,
      categoryName: category.name,
      location: tournament.location,
      dateRange: `${tournament.startDate} s/d ${tournament.endDate}`,
      generatedAt: bundle.generatedAt,
      sections,
    };
  };

  const handleExport = (key: ReportKey, format: 'pdf' | 'excel') => {
    const doc = buildDocument(key);
    if (!doc || !bundle) return;
    const base = `${key}-${bundle.tournament.slug}-${category.name.toLowerCase().replace(/\s+/g, '-')}`;
    if (format === 'pdf') {
      exportReportToPdf(doc, `${base}.pdf`);
      onToast('success', `${doc.title} (PDF) berhasil diunduh.`);
    } else {
      exportReportToExcel(doc, `${base}.xls`);
      onToast('success', `${doc.title} (Excel) berhasil diunduh.`);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold font-display text-[#0F172A]">
          Laporan Resmi & Ekspor — {category.name}
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Seluruh dokumen mengambil data langsung dari database resmi dan mencantumkan identitas penyelenggara, nama turnamen, kategori, tanggal cetak, serta nomor halaman.
        </p>
      </div>

      {loading || !bundle ? (
        <LoadingRows rows={6} />
      ) : (
        <>
          {/* Live Bundle Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
              <p className="text-xs text-slate-500">Tim Terdaftar</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A] mt-1">
                {bundle.teams.length}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
              <p className="text-xs text-slate-500">Total Atlet</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A] mt-1">
                {bundle.athletes.length}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
              <p className="text-xs text-slate-500">Pertandingan</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A] mt-1">
                {bundle.matches.length}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
              <p className="text-xs text-slate-500">Status Bracket</p>
              <p className="text-base font-bold font-display text-[#172D4A] mt-2">
                {bundle.bracket ? 'Tersedia' : 'Belum Dibuat'}
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {REPORT_CATALOG.map((item) => (
              <div
                key={item.key}
                className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-bold text-[#0F172A]">{item.title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{item.desc}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {item.supportsPdf && (
                    <button
                      type="button"
                      onClick={() => handleExport(item.key, 'pdf')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#172D4A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5 text-red-600" />
                      Unduh PDF
                    </button>
                  )}
                  {item.supportsExcel && (
                    <button
                      type="button"
                      onClick={() => handleExport(item.key, 'excel')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#172D4A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                      Unduh Excel
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
