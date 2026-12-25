import React, { useState } from 'react';
import { Plus, Settings2 } from 'lucide-react';
import { apiRequest } from '../services/api';
import type {
  Category,
  CompetitionFormat,
  MatchFormat,
  QualificationMode,
  TieBreakCriterion,
  Tournament,
} from '../types/volley';
import { EmptyState, Modal } from '../components/UiPrimitives';
import type { NavSection } from '../components/SidebarLayout';

const FORMAT_LABELS: Record<CompetitionFormat, string> = {
  POOL_KNOCKOUT: 'Pool + Knockout',
  SINGLE_ROUND_ROBIN: 'Single Round Robin',
  DOUBLE_ROUND_ROBIN: 'Double Round Robin',
  SINGLE_ELIMINATION: 'Single Elimination',
  DOUBLE_ELIMINATION: 'Double Elimination',
  CUSTOM: 'Custom Format',
};

const QUAL_LABELS: Record<QualificationMode, string> = {
  TOP_1: 'Juara Pool (Top 1)',
  TOP_2: 'Juara & Runner-Up Pool (Top 2)',
  TOP_3: '3 Besar Pool (Top 3)',
  TOP_4: '4 Besar Pool (Top 4)',
  TOP_2_PLUS_BEST_THIRD: 'Top 2 + Peringkat 3 Terbaik',
  TOP_1_PLUS_BEST_RUNNER_UP: 'Top 1 + Runner-Up Terbaik',
  CUSTOM: 'Custom Quota',
};

const TIE_LABELS: Record<TieBreakCriterion, string> = {
  MATCH_POINTS: 'Match Points',
  MATCHES_WON: 'Matches Won',
  SET_RATIO: 'Set Ratio',
  POINTS_RATIO: 'Points Ratio',
  HEAD_TO_HEAD: 'Head-to-Head',
};

export function CategoriesPage({
  tournament,
  categories,
  onReload,
  onSelectCategory,
  onToast,
}: {
  tournament?: Tournament;
  categories: Category[];
  onReload: () => Promise<void>;
  onSelectCategory: (catId: string, goTo?: NavSection) => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);

  // Create category state
  const [name, setName] = useState('');
  const [gender, setGender] = useState<'PUTRA' | 'PUTRI' | 'CAMPURAN'>('PUTRA');
  const [ageGroup, setAgeGroup] = useState('Senior');
  const [competitionFormat, setCompetitionFormat] = useState<CompetitionFormat>('POOL_KNOCKOUT');
  const [maxTeams, setMaxTeams] = useState(16);
  const [poolCount, setPoolCount] = useState(4);
  const [qualificationMode, setQualificationMode] = useState<QualificationMode>('TOP_2');
  const [bestThirdCount, setBestThirdCount] = useState(2);
  const [matchFormat, setMatchFormat] = useState<MatchFormat>('BEST_OF_5');
  const [regularSetTarget, setRegularSetTarget] = useState(25);
  const [decidingSetTarget, setDecidingSetTarget] = useState(15);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tournament) return;
    try {
      const qualifiersPerPool =
        qualificationMode === 'TOP_1' || qualificationMode === 'TOP_1_PLUS_BEST_RUNNER_UP'
          ? 1
          : qualificationMode === 'TOP_3'
          ? 3
          : qualificationMode === 'TOP_4'
          ? 4
          : 2;

      const res = await apiRequest<{ category: Category }>(
        `/tournaments/${tournament.id}/categories`,
        {
          method: 'POST',
          body: {
            name,
            gender,
            ageGroup,
            competitionFormat,
            maxTeams,
            poolCount,
            qualificationMode,
            qualifiersPerPool,
            bestThirdCount:
              qualificationMode === 'TOP_2_PLUS_BEST_THIRD' ||
              qualificationMode === 'TOP_1_PLUS_BEST_RUNNER_UP'
                ? bestThirdCount
                : 0,
            matchFormat,
            regularSetTarget,
            decidingSetTarget,
            minPointDiff: 2,
          },
        }
      );
      setCreateOpen(false);
      setName('');
      await onReload();
      onSelectCategory(res.category.id);
      onToast('success', `Kategori "${res.category.name}" berhasil ditambahkan.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal membuat kategori.');
    }
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCat) return;
    try {
      await apiRequest(`/categories/${editingCat.id}`, {
        method: 'PUT',
        body: {
          competitionFormat: editingCat.competitionFormat,
          maxTeams: editingCat.maxTeams,
          poolCount: editingCat.poolCount,
          qualificationMode: editingCat.qualificationMode,
          qualifiersPerPool: editingCat.qualifiersPerPool,
          bestThirdCount: editingCat.bestThirdCount,
          rules: editingCat.rules,
        },
      });
      setEditingCat(null);
      await onReload();
      onToast('success', 'Regulasi pertandingan dan sistem poin berhasil disimpan.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menyimpan regulasi.');
    }
  };

  if (!tournament) {
    return (
      <EmptyState
        title="Pilih atau buat turnamen terlebih dahulu"
        description="Kategori kompetisi berada di dalam masing-masing turnamen."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-[#0F172A]">
            Kategori — {tournament.name}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Setiap kategori berdiri mandiri dengan konfigurasi format, pool, sistem poin FIVB, dan tie-break tersendiri.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Tambah Kategori
        </button>
      </div>

      {categories.length === 0 ? (
        <EmptyState
          title="Belum ada kategori pada turnamen ini"
          description="Tambahkan kategori seperti Putra Senior, Putri Senior, atau U-18 untuk mulai mendaftarkan tim."
          actionLabel="Tambah Kategori Pertama"
          onAction={() => setCreateOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500">
                    {cat.gender} · {cat.ageGroup} · {FORMAT_LABELS[cat.competitionFormat]}
                  </p>
                  <h3 className="text-lg font-bold font-display text-[#0F172A] mt-0.5">
                    {cat.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingCat(structuredClone(cat))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  Aturan
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-100 text-xs">
                <div>
                  <p className="text-slate-400">Kapasitas</p>
                  <p className="font-mono tabular-nums font-bold text-[#0F172A] text-sm mt-0.5">
                    {cat.maxTeams} Tim
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Konfigurasi Pool</p>
                  <p className="font-mono tabular-nums font-bold text-[#0F172A] text-sm mt-0.5">
                    {cat.poolCount} Pool
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Format Set</p>
                  <p className="font-mono tabular-nums font-bold text-[#0F172A] text-sm mt-0.5">
                    {cat.rules.matchFormat === 'BEST_OF_3' ? 'Best of 3' : 'Best of 5'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Target Poin</p>
                  <p className="font-mono tabular-nums font-bold text-[#0F172A] text-sm mt-0.5">
                    {cat.rules.regularSetTarget}/{cat.rules.decidingSetTarget}
                  </p>
                </div>
              </div>

              <div className="text-xs text-slate-600 space-y-1.5 pt-3 border-t border-slate-100">
                <p>
                  <span className="text-slate-400">Kualifikasi:</span>{' '}
                  <strong className="text-[#0F172A]">{QUAL_LABELS[cat.qualificationMode]}</strong>
                </p>
                <p>
                  <span className="text-slate-400">Urutan Tie-Break:</span>{' '}
                  {cat.rules.tieBreakOrder.map((t) => TIE_LABELS[t]).join(' → ')}
                </p>
                <p>
                  <span className="text-slate-400">Status Drawing:</span>{' '}
                  <span className={cat.drawingLocked ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                    {cat.drawingLocked ? 'Terkunci (Resmi)' : 'Terbuka / Belum Dikunci'}
                  </span>
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-3 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => onSelectCategory(cat.id, 'teams')}
                  className="text-[#2563EB] hover:underline"
                >
                  Kelola Tim
                </button>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onSelectCategory(cat.id, 'drawing')}
                  className="text-[#172D4A] hover:underline"
                >
                  Drawing Pool
                </button>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onSelectCategory(cat.id, 'standings')}
                  className="text-[#172D4A] hover:underline"
                >
                  Klasemen
                </button>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onSelectCategory(cat.id, 'brackets')}
                  className="text-[#172D4A] hover:underline"
                >
                  Knockout Bracket
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Category Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Tambah Kategori Kompetisi"
        subtitle="Mendukung 4, 8, 12, 16, 24, 32, 64 tim maupun kapasitas custom."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Kategori</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Putra U-18"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kelompok Usia</label>
              <input
                type="text"
                required
                value={ageGroup}
                onChange={(e) => setAgeGroup(e.target.value)}
                placeholder="Senior / U-18 / U-16"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Gender</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as 'PUTRA' | 'PUTRI' | 'CAMPURAN')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="PUTRA">Putra</option>
                <option value="PUTRI">Putri</option>
                <option value="CAMPURAN">Campuran</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Format Kompetisi</label>
              <select
                value={competitionFormat}
                onChange={(e) => setCompetitionFormat(e.target.value as CompetitionFormat)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {Object.entries(FORMAT_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jumlah Tim</label>
              <input
                type="number"
                min={2}
                max={128}
                value={maxTeams}
                onChange={(e) => setMaxTeams(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jumlah Pool</label>
              <input
                type="number"
                min={1}
                max={32}
                value={poolCount}
                onChange={(e) => setPoolCount(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Format Set</label>
              <select
                value={matchFormat}
                onChange={(e) => setMatchFormat(e.target.value as MatchFormat)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="BEST_OF_5">Best of 5</option>
                <option value="BEST_OF_3">Best of 3</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Aturan Kelolosan</label>
              <select
                value={qualificationMode}
                onChange={(e) => setQualificationMode(e.target.value as QualificationMode)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {Object.entries(QUAL_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Set Biasa</label>
                <input
                  type="number"
                  min={11}
                  max={50}
                  value={regularSetTarget}
                  onChange={(e) => setRegularSetTarget(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Set Penentu</label>
                <input
                  type="number"
                  min={10}
                  max={30}
                  value={decidingSetTarget}
                  onChange={(e) => setDecidingSetTarget(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>
          </div>

          {(qualificationMode === 'TOP_2_PLUS_BEST_THIRD' ||
            qualificationMode === 'TOP_1_PLUS_BEST_RUNNER_UP') && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jumlah Tim Wildcard / Terbaik Tambahan
              </label>
              <input
                type="number"
                min={1}
                max={8}
                value={bestThirdCount}
                onChange={(e) => setBestThirdCount(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
            >
              Simpan Kategori
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Competition Rules Modal */}
      <Modal
        open={Boolean(editingCat)}
        onClose={() => setEditingCat(null)}
        title={`Regulasi Kompetisi — ${editingCat?.name || ''}`}
        subtitle="Konfigurasi target set, poin kemenangan FIVB, kuota lolos, dan prioritas tie-break."
      >
        {editingCat && (
          <form onSubmit={handleSaveRules} className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Format Set</label>
                <select
                  value={editingCat.rules.matchFormat}
                  onChange={(e) =>
                    setEditingCat({
                      ...editingCat,
                      rules: { ...editingCat.rules, matchFormat: e.target.value as MatchFormat },
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="BEST_OF_5">Best of 5</option>
                  <option value="BEST_OF_3">Best of 3</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Poin Set Normal</label>
                <input
                  type="number"
                  value={editingCat.rules.regularSetTarget}
                  onChange={(e) =>
                    setEditingCat({
                      ...editingCat,
                      rules: { ...editingCat.rules, regularSetTarget: Number(e.target.value) },
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Set Penentu</label>
                <input
                  type="number"
                  value={editingCat.rules.decidingSetTarget}
                  onChange={(e) =>
                    setEditingCat({
                      ...editingCat,
                      rules: { ...editingCat.rules, decidingSetTarget: Number(e.target.value) },
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <p className="text-xs font-semibold text-[#0F172A] mb-2">
                Sistem Poin Klasemen (Default FIVB)
              </p>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Menang 3-0 / 3-1</label>
                  <input
                    type="number"
                    value={editingCat.rules.pointRules.win30}
                    onChange={(e) =>
                      setEditingCat({
                        ...editingCat,
                        rules: {
                          ...editingCat.rules,
                          pointRules: {
                            ...editingCat.rules.pointRules,
                            win30: Number(e.target.value),
                            win31: Number(e.target.value),
                          },
                        },
                      })
                    }
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Menang 3-2</label>
                  <input
                    type="number"
                    value={editingCat.rules.pointRules.win32}
                    onChange={(e) =>
                      setEditingCat({
                        ...editingCat,
                        rules: {
                          ...editingCat.rules,
                          pointRules: {
                            ...editingCat.rules.pointRules,
                            win32: Number(e.target.value),
                          },
                        },
                      })
                    }
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Kalah 2-3</label>
                  <input
                    type="number"
                    value={editingCat.rules.pointRules.loss23}
                    onChange={(e) =>
                      setEditingCat({
                        ...editingCat,
                        rules: {
                          ...editingCat.rules,
                          pointRules: {
                            ...editingCat.rules.pointRules,
                            loss23: Number(e.target.value),
                          },
                        },
                      })
                    }
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mode Kelolosan</label>
                <select
                  value={editingCat.qualificationMode}
                  onChange={(e) =>
                    setEditingCat({
                      ...editingCat,
                      qualificationMode: e.target.value as QualificationMode,
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(QUAL_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Jumlah Pool</label>
                <input
                  type="number"
                  min={1}
                  max={32}
                  value={editingCat.poolCount}
                  onChange={(e) =>
                    setEditingCat({ ...editingCat, poolCount: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3">
              <button
                type="button"
                onClick={() => setEditingCat(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
              >
                Simpan Regulasi
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
