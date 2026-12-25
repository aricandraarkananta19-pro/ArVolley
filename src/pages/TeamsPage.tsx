import React, { useEffect, useState } from 'react';
import { Plus, Upload, Download, Users, Trash2, Lock, Unlock, Check } from 'lucide-react';
import { apiRequest } from '../services/api';
import type { Athlete, Category, RegistrationStatus, Team, Tournament } from '../types/volley';
import { REG_STATUS_LABEL } from '../utils/format';
import { exportReportToExcel, parseTeamsCsv } from '../utils/exporters';
import { EmptyState, LoadingRows, Modal } from '../components/UiPrimitives';

interface TeamWithAthletes extends Team {
  athletes: Athlete[];
}

export function TeamsPage({
  tournament,
  category,
  onToast,
}: {
  tournament?: Tournament;
  category?: Category;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [teams, setTeams] = useState<TeamWithAthletes[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Add / Edit Team Modal
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [tName, setTName] = useState('');
  const [tShort, setTShort] = useState('');
  const [tOrigin, setTOrigin] = useState('');
  const [tManager, setTManager] = useState('');
  const [tPhone, setTPhone] = useState('');
  const [tCoach, setTCoach] = useState('');
  const [tSeed, setTSeed] = useState('');

  // Import CSV Modal
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState(
    'Nama Tim,Singkatan,Asal/Klub,Manajer,Telepon,Pelatih,Seed\nPBV Ungaran Putra,UNG,Kab. Semarang,Bapak Slamet,+62 812-1100-9901,Coach Haryo,\nPBV Demak Raya,DMK,Demak,Bapak Arif,+62 812-1100-9902,Coach Budi,'
  );

  // Roster / Athletes Modal
  const [rosterTeam, setRosterTeam] = useState<TeamWithAthletes | null>(null);
  const [aName, setAName] = useState('');
  const [aDob, setADob] = useState('2002-05-14');
  const [aGender, setAGender] = useState<'L' | 'P'>('L');
  const [aJersey, setAJersey] = useState(1);
  const [aPosition, setAPosition] = useState<Athlete['position']>('Outside Hitter');
  const [aCaptain, setACaptain] = useState(false);

  const loadTeams = async () => {
    if (!category) {
      setTeams([]);
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ teams: TeamWithAthletes[] }>(`/categories/${category.id}/teams`);
      setTeams(res.teams);
      if (rosterTeam) {
        const updated = res.teams.find((x) => x.id === rosterTeam.id) || null;
        setRosterTeam(updated);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal memuat tim.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTeams();
  }, [category?.id]);

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!category) return;
    try {
      await apiRequest(`/categories/${category.id}/teams`, {
        method: 'POST',
        body: {
          name: tName,
          shortName: tShort || undefined,
          clubOrigin: tOrigin,
          managerName: tManager,
          managerPhone: tPhone,
          coachName: tCoach,
          seedNumber: tSeed ? Number(tSeed) : null,
          registrationStatus: 'VERIFIED',
        },
      });
      setTeamModalOpen(false);
      setTName('');
      setTShort('');
      setTOrigin('');
      setTManager('');
      setTPhone('');
      setTCoach('');
      setTSeed('');
      await loadTeams();
      onToast('success', `Tim "${tName}" berhasil didaftarkan.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menambahkan tim.');
    }
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!category) return;
    const parsed = parseTeamsCsv(csvText);
    if (parsed.length === 0) {
      onToast('error', 'Tidak ditemukan baris tim yang valid pada teks CSV.');
      return;
    }
    try {
      const res = await apiRequest<{ createdCount: number; skipped: string[] }>(
        `/categories/${category.id}/teams/import`,
        { method: 'POST', body: { teams: parsed } }
      );
      setImportOpen(false);
      await loadTeams();
      onToast(
        'success',
        `Berhasil mengimpor ${res.createdCount} tim${res.skipped.length ? ` (${res.skipped.length} duplikat dilewati)` : ''}.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Import tim gagal.');
    }
  };

  const handleStatusChange = async (team: TeamWithAthletes, status: RegistrationStatus) => {
    try {
      await apiRequest(`/teams/${team.id}`, {
        method: 'PUT',
        body: { registrationStatus: status },
      });
      await loadTeams();
      onToast('success', `Status pendaftaran ${team.name} diubah menjadi ${REG_STATUS_LABEL[status].label}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal memperbarui status tim.');
    }
  };

  const handleToggleRosterLock = async (team: TeamWithAthletes) => {
    try {
      await apiRequest(`/teams/${team.id}`, {
        method: 'PUT',
        body: { rosterLocked: !team.rosterLocked },
      });
      await loadTeams();
      onToast('info', `Roster ${team.name} ${!team.rosterLocked ? 'dikunci' : 'dibuka kembali'}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal mengubah kunci roster.');
    }
  };

  const handleDeleteTeam = async (team: TeamWithAthletes) => {
    try {
      await apiRequest(`/teams/${team.id}`, { method: 'DELETE' });
      await loadTeams();
      onToast('info', `Tim "${team.name}" dihapus.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menghapus tim.');
    }
  };

  const handleAddAthlete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rosterTeam) return;
    try {
      await apiRequest(`/teams/${rosterTeam.id}/athletes`, {
        method: 'POST',
        body: {
          fullName: aName,
          dateOfBirth: aDob,
          gender: aGender,
          jerseyNumber: Number(aJersey),
          position: aPosition,
          isCaptain: aCaptain,
        },
      });
      setAName('');
      setAJersey((j) => Math.min(99, j + 1));
      setACaptain(false);
      await loadTeams();
      onToast('success', `Atlet "${aName}" ditambahkan ke roster ${rosterTeam.name}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menambahkan atlet.');
    }
  };

  const handleDeleteAthlete = async (athleteId: string) => {
    try {
      await apiRequest(`/athletes/${athleteId}`, { method: 'DELETE' });
      await loadTeams();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menghapus atlet.');
    }
  };

  const handleExportExcel = () => {
    if (!tournament || !category) return;
    exportReportToExcel(
      {
        title: 'Daftar Registrasi Tim Peserta',
        tournamentName: tournament.name,
        organizerName: tournament.organizerName,
        categoryName: category.name,
        location: tournament.location,
        dateRange: `${tournament.startDate} s/d ${tournament.endDate}`,
        generatedAt: new Date().toISOString(),
        sections: [
          {
            heading: 'Tim Peserta',
            columns: ['No', 'Nama Tim', 'Kode', 'Asal/Klub', 'Seed', 'Manajer', 'Telepon', 'Pelatih', 'Atlet', 'Status'],
            rows: teams.map((t, idx) => [
              String(idx + 1),
              t.name,
              t.shortName,
              t.clubOrigin,
              t.seedNumber ? String(t.seedNumber) : '-',
              t.managerName,
              t.managerPhone,
              t.coachName,
              String(t.athletes.length),
              t.registrationStatus,
            ]),
          },
        ],
      },
      `tim-${tournament.slug}-${category.name.toLowerCase().replace(/\s+/g, '-')}.xls`
    );
    onToast('success', 'File Excel daftar tim berhasil diunduh.');
  };

  if (!category) {
    return (
      <EmptyState
        title="Pilih kategori kompetisi"
        description="Pilih turnamen dan kategori pada bar di atas untuk mengelola pendaftaran tim dan roster atlet."
      />
    );
  }

  const filtered = teams.filter((t) => {
    if (statusFilter !== 'ALL' && t.registrationStatus !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        t.name.toLowerCase().includes(q) ||
        t.clubOrigin.toLowerCase().includes(q) ||
        t.shortName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const verifiedCount = teams.filter((t) => t.registrationStatus === 'VERIFIED').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-[#0F172A]">
            Tim & Atlet — {category.name}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            <span className="font-mono tabular-nums font-semibold text-[#0F172A]">{verifiedCount}</span> terverifikasi dari{' '}
            <span className="font-mono tabular-nums">{teams.length}</span> terdaftar (Kapasitas {category.maxTeams} tim).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor Excel
          </button>
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Impor CSV
          </button>
          <button
            type="button"
            onClick={() => setTeamModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Tim
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {[
            { id: 'ALL', label: `Semua (${teams.length})` },
            { id: 'VERIFIED', label: `Terverifikasi (${verifiedCount})` },
            { id: 'PENDING', label: 'Menunggu' },
            { id: 'WITHDRAWN', label: 'Mundur' },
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

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama tim, kode, atau asal klub..."
          className="w-full sm:w-64 px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
        />
      </div>

      {loading ? (
        <LoadingRows rows={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Belum ada tim terdaftar"
          description="Tambahkan tim secara manual atau gunakan fitur Impor CSV untuk memasukkan hingga 64 tim sekaligus."
          actionLabel="Tambah Tim Pertama"
          onAction={() => setTeamModalOpen(true)}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Seed</th>
                  <th className="py-3 px-4">Tim & Asal Klub</th>
                  <th className="py-3 px-4">Manajer & Pelatih</th>
                  <th className="py-3 px-4 text-right">Roster</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((t) => {
                  const st = REG_STATUS_LABEL[t.registrationStatus];
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono tabular-nums font-bold text-[#172D4A]">
                        {t.seedNumber ? `#${t.seedNumber}` : '—'}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-sm text-[#0F172A]">
                          {t.name}{' '}
                          <span className="font-mono text-[11px] text-slate-400 font-normal">
                            ({t.shortName})
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-500">{t.clubOrigin || '-'}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-slate-800">{t.managerName || '-'}</p>
                        <p className="text-[11px] text-slate-500">
                          {t.coachName || '-'} · {t.managerPhone || '-'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setRosterTeam(t);
                            setAGender(category.gender === 'PUTRI' ? 'P' : 'L');
                          }}
                          className="inline-flex items-center gap-1.5 font-mono tabular-nums font-semibold text-[#2563EB] hover:underline"
                        >
                          <Users className="w-3.5 h-3.5" />
                          {t.athletes.length} atlet
                        </button>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`font-semibold ${st.colorClass}`}>{st.label}</span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {t.registrationStatus !== 'VERIFIED' && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(t, 'VERIFIED')}
                              title="Verifikasi Tim"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md"
                            >
                              <Check className="w-3 h-3" />
                              Verifikasi
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteTeam(t)}
                            title="Hapus Tim"
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Team Modal */}
      <Modal
        open={teamModalOpen}
        onClose={() => setTeamModalOpen(false)}
        title="Daftarkan Tim Peserta Baru"
        subtitle="Nama tim tidak boleh duplikat dalam kategori yang sama."
      >
        <form onSubmit={handleCreateTeam} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Tim</label>
              <input
                type="text"
                required
                value={tName}
                onChange={(e) => setTName(e.target.value)}
                placeholder="Contoh: Semarang Bank Jateng"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Singkatan (3 huruf)</label>
              <input
                type="text"
                maxLength={10}
                value={tShort}
                onChange={(e) => setTShort(e.target.value.toUpperCase())}
                placeholder="BJT"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Klub / Asal Daerah</label>
              <input
                type="text"
                value={tOrigin}
                onChange={(e) => setTOrigin(e.target.value)}
                placeholder="Kota Semarang"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Unggulan (Seed, opsional)</label>
              <input
                type="number"
                min={1}
                max={64}
                value={tSeed}
                onChange={(e) => setTSeed(e.target.value)}
                placeholder="Kosongkan jika non-unggulan"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Manajer</label>
              <input
                type="text"
                value={tManager}
                onChange={(e) => setTManager(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">No. HP Manajer</label>
              <input
                type="text"
                value={tPhone}
                onChange={(e) => setTPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Pelatih Kepala</label>
              <input
                type="text"
                value={tCoach}
                onChange={(e) => setTCoach(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTeamModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
            >
              Simpan Tim
            </button>
          </div>
        </form>
      </Modal>

      {/* Import CSV Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Impor Tim Massal (CSV / Excel)"
        subtitle="Tempel data baris tim dipisahkan koma atau titik koma."
      >
        <form onSubmit={handleImportCsv} className="space-y-4">
          <textarea
            rows={7}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
            >
              Impor Sekarang
            </button>
          </div>
        </form>
      </Modal>

      {/* Athlete Roster Modal */}
      <Modal
        open={Boolean(rosterTeam)}
        onClose={() => setRosterTeam(null)}
        title={`Daftar Atlet — ${rosterTeam?.name || ''}`}
        subtitle="Nomor punggung wajib unik dalam satu roster tim."
        maxWidthClass="max-w-2xl"
      >
        {rosterTeam && (
          <div className="space-y-5">
            <div className="flex items-center justify-between text-xs pb-3 border-b border-slate-200">
              <span className="text-slate-600">
                Total terdaftar: <strong className="font-mono text-[#0F172A]">{rosterTeam.athletes.length}</strong> atlet · Status Roster:{' '}
                <strong className={rosterTeam.rosterLocked ? 'text-amber-700' : 'text-emerald-700'}>
                  {rosterTeam.rosterLocked ? 'Terkunci' : 'Terbuka'}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => handleToggleRosterLock(rosterTeam)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                {rosterTeam.rosterLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                {rosterTeam.rosterLocked ? 'Buka Kunci Roster' : 'Kunci Roster'}
              </button>
            </div>

            <form onSubmit={handleAddAthlete} className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 items-end">
              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nama Atlet</label>
                <input
                  type="text"
                  required
                  value={aName}
                  onChange={(e) => setAName(e.target.value)}
                  placeholder="Nama lengkap"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">No. Punggung</label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  required
                  value={aJersey}
                  onChange={(e) => setAJersey(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Posisi</label>
                <select
                  value={aPosition}
                  onChange={(e) => setAPosition(e.target.value as Athlete['position'])}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Setter">Setter</option>
                  <option value="Outside Hitter">Outside Hitter</option>
                  <option value="Opposite">Opposite</option>
                  <option value="Middle Blocker">Middle Blocker</option>
                  <option value="Libero">Libero</option>
                </select>
              </div>
              <div>
                <button
                  type="submit"
                  className="w-full py-1.5 px-3 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
                >
                  Tambah
                </button>
              </div>
              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tgl Lahir</label>
                <input
                  type="date"
                  value={aDob}
                  onChange={(e) => setADob(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div className="col-span-2 flex items-center gap-2 pb-1">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aCaptain}
                    onChange={(e) => setACaptain(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Kapten Tim
                </label>
              </div>
            </form>

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2 px-3">No</th>
                    <th className="py-2 px-3">Nama Atlet</th>
                    <th className="py-2 px-3">Posisi</th>
                    <th className="py-2 px-3">Tgl Lahir</th>
                    <th className="py-2 px-3 text-right">Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rosterTeam.athletes.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        Belum ada atlet pada roster tim ini.
                      </td>
                    </tr>
                  ) : (
                    rosterTeam.athletes
                      .slice()
                      .sort((a, b) => a.jerseyNumber - b.jerseyNumber)
                      .map((a) => (
                        <tr key={a.id}>
                          <td className="py-2 px-3 font-mono font-bold text-[#172D4A]">
                            #{a.jerseyNumber}
                          </td>
                          <td className="py-2 px-3 font-medium text-[#0F172A]">
                            {a.fullName}{' '}
                            {a.isCaptain && (
                              <span className="text-[11px] font-bold text-[#2563EB]">(Kapten)</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-slate-600">{a.position}</td>
                          <td className="py-2 px-3 font-mono text-slate-500">{a.dateOfBirth}</td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteAthlete(a.id)}
                              className="text-slate-400 hover:text-red-600 p-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
