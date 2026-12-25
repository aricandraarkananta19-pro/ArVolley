import React, { useState } from 'react';
import { Copy, ExternalLink, Plus, Archive, Edit3 } from 'lucide-react';
import { apiRequest } from '../services/api';
import type { Category, Tournament, TournamentStatus } from '../types/volley';
import { formatDateId, TOURNAMENT_STATUS_META } from '../utils/format';
import { EmptyState, Modal } from '../components/UiPrimitives';
import type { NavSection } from '../components/SidebarLayout';

export interface EnrichedTournament extends Tournament {
  categories: Category[];
  teamsCount: number;
  matchesCount: number;
  completedCount: number;
}

const STATUS_OPTIONS: TournamentStatus[] = [
  'DRAFT',
  'REGISTRATION_OPEN',
  'REGISTRATION_CLOSED',
  'PREPARATION',
  'READY',
  'ONGOING',
  'COMPLETED',
  'CANCELLED',
  'ARCHIVED',
];

export function TournamentsPage({
  tournaments,
  onReload,
  onSelectTournament,
  onOpenPublicPortal,
  onToast,
}: {
  tournaments: EnrichedTournament[];
  onReload: () => Promise<void>;
  onSelectTournament: (tId: string, goTo?: NavSection) => void;
  onOpenPublicPortal: (slug: string) => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EnrichedTournament | null>(null);

  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(
    new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)
  );
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<TournamentStatus>('REGISTRATION_OPEN');
  const [publicEnabled, setPublicEnabled] = useState(true);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setLocation('');
    setStartDate(new Date().toISOString().slice(0, 10));
    setEndDate(new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10));
    setDescription('');
    setStatus('REGISTRATION_OPEN');
    setPublicEnabled(true);
    setModalOpen(true);
  };

  const openEdit = (t: EnrichedTournament) => {
    setEditing(t);
    setName(t.name);
    setLocation(t.location);
    setStartDate(t.startDate);
    setEndDate(t.endDate);
    setDescription(t.description);
    setStatus(t.status);
    setPublicEnabled(t.publicEnabled);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiRequest(`/tournaments/${editing.id}`, {
          method: 'PUT',
          body: { name, location, startDate, endDate, description, status, publicEnabled },
        });
        onToast('success', `Turnamen "${name}" diperbarui.`);
      } else {
        const res = await apiRequest<{ tournament: Tournament }>('/tournaments', {
          method: 'POST',
          body: { name, location, startDate, endDate, description, status, publicEnabled },
        });
        onToast('success', `Turnamen "${res.tournament.name}" berhasil dibuat.`);
        onSelectTournament(res.tournament.id);
      }
      setModalOpen(false);
      await onReload();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menyimpan turnamen.');
    }
  };

  const handleDuplicate = async (t: EnrichedTournament) => {
    try {
      await apiRequest(`/tournaments/${t.id}/duplicate`, { method: 'POST' });
      await onReload();
      onToast('success', `Konfigurasi "${t.name}" berhasil diduplikasi.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menduplikasi turnamen.');
    }
  };

  const handleArchiveOrDelete = async (t: EnrichedTournament) => {
    try {
      const res = await apiRequest<{ archived?: boolean; deleted?: boolean }>(
        `/tournaments/${t.id}`,
        { method: 'DELETE' }
      );
      await onReload();
      onToast(
        'info',
        res.archived
          ? `"${t.name}" diarsipkan untuk menjaga integritas data pertandingan resmi.`
          : `"${t.name}" berhasil dihapus.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menghapus/mengarsipkan.');
    }
  };

  const filtered = tournaments.filter((t) => {
    if (filterStatus !== 'ALL' && t.status !== filterStatus) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return t.name.toLowerCase().includes(q) || t.location.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-[#0F172A]">Turnamen</h2>
          <p className="text-sm text-slate-500 mt-1">
            Kelola siklus kompetisi, halaman publik, duplikasi konfigurasi, dan kategori tiap turnamen.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Buat Turnamen
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {[
            { id: 'ALL', label: 'Semua' },
            { id: 'ONGOING', label: 'Berlangsung' },
            { id: 'PREPARATION', label: 'Persiapan' },
            { id: 'REGISTRATION_OPEN', label: 'Pendaftaran' },
            { id: 'COMPLETED', label: 'Selesai' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterStatus(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                filterStatus === tab.id
                  ? 'bg-white text-[#0F172A] shadow-sm'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama turnamen atau lokasi..."
          className="w-full sm:w-64 px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Tidak ada turnamen yang cocok"
          description="Buat turnamen baru atau ubah filter pencarian untuk melihat daftar turnamen."
          actionLabel="Buat Turnamen"
          onAction={openCreate}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filtered.map((t) => {
            const st = TOURNAMENT_STATUS_META[t.status];
            const pct = t.matchesCount > 0 ? Math.round((t.completedCount / t.matchesCount) * 100) : 0;
            return (
              <div
                key={t.id}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className={`text-xs font-semibold ${st.colorClass}`}>{st.label}</p>
                      <h3 className="text-lg font-bold font-display text-[#0F172A] mt-0.5">
                        {t.name}
                      </h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(t)}
                        title="Edit Turnamen"
                        className="p-1.5 text-slate-400 hover:text-[#0F172A] rounded-md hover:bg-slate-100"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(t)}
                        title="Duplikasi Konfigurasi"
                        className="p-1.5 text-slate-400 hover:text-[#0F172A] rounded-md hover:bg-slate-100"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleArchiveOrDelete(t)}
                        title="Arsipkan / Hapus"
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50"
                      >
                        <Archive className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-500 mt-1.5">
                    {t.location} · {formatDateId(t.startDate)} – {formatDateId(t.endDate)}
                  </p>
                  {t.description && (
                    <p className="text-xs text-slate-600 mt-3 leading-relaxed line-clamp-2">
                      {t.description}
                    </p>
                  )}

                  {/* Clean horizontal metric divider row (zero nested cards) */}
                  <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-3 gap-4">
                    <div>
                      <p className="text-[11px] text-slate-400">Kategori</p>
                      <p className="text-base font-bold font-mono tabular-nums text-[#0F172A]">
                        {t.categories.length}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">Tim Terdaftar</p>
                      <p className="text-base font-bold font-mono tabular-nums text-[#0F172A]">
                        {t.teamsCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">Progres Match</p>
                      <p className="text-base font-bold font-mono tabular-nums text-[#0F172A]">
                        {t.completedCount}/{t.matchesCount} ({pct}%)
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => onSelectTournament(t.id, 'categories')}
                      className="text-[#2563EB] hover:underline"
                    >
                      Kategori
                    </button>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => onSelectTournament(t.id, 'teams')}
                      className="text-[#172D4A] hover:underline"
                    >
                      Tim
                    </button>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => onSelectTournament(t.id, 'drawing')}
                      className="text-[#172D4A] hover:underline"
                    >
                      Drawing
                    </button>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => onSelectTournament(t.id, 'matches')}
                      className="text-[#172D4A] hover:underline"
                    >
                      Match Center
                    </button>
                  </div>

                  {t.publicEnabled && (
                    <button
                      type="button"
                      onClick={() => onOpenPublicPortal(t.slug)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#2563EB]"
                    >
                      /t/{t.slug}
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Turnamen' : 'Buat Turnamen Baru'}
        subtitle="Konfigurasi informasi umum, jadwal pelaksanaan, status siklus, dan akses halaman publik."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Turnamen</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: PORVOS CUP 2027"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Lokasi / GOR</label>
            <input
              type="text"
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Contoh: GOR Jatidiri, Semarang"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Mulai</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Selesai</label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status Siklus</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TournamentStatus)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {TOURNAMENT_STATUS_META[s].label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={publicEnabled}
                  onChange={(e) => setPublicEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                />
                Aktifkan Portal Publik (/t/slug)
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Deskripsi Turnamen</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ringkasan kejuaraan, piala, dan ketentuan umum..."
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
            >
              {editing ? 'Simpan Perubahan' : 'Buat Turnamen'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
