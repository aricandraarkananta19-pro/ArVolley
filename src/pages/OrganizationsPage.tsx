import React, { useEffect, useState } from 'react';
import { Plus, Trash2, UserPlus } from 'lucide-react';
import { apiRequest } from '../services/api';
import type { Organization, OrganizationMember, RoleType } from '../types/volley';
import { ROLE_LABEL } from '../utils/format';
import { Modal } from '../components/UiPrimitives';

export function OrganizationsPage({
  organizations,
  activeOrgId,
  onOrganizationsUpdated,
  onSwitchOrg,
  onToast,
}: {
  organizations: Array<Organization & { memberRole: RoleType }>;
  activeOrgId: string;
  onOrganizationsUpdated: () => Promise<void>;
  onSwitchOrg: (orgId: string) => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const activeOrg = organizations.find((o) => o.id === activeOrgId);
  const [members, setMembers] = useState<OrganizationMember[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);

  // Edit active org form
  const [name, setName] = useState(activeOrg?.name || '');
  const [shortName, setShortName] = useState(activeOrg?.shortName || '');
  const [address, setAddress] = useState(activeOrg?.address || '');
  const [phone, setPhone] = useState(activeOrg?.phone || '');
  const [email, setEmail] = useState(activeOrg?.email || '');
  const [website, setWebsite] = useState(activeOrg?.website || '');
  const [socialMedia, setSocialMedia] = useState(activeOrg?.socialMedia || '');
  const [description, setDescription] = useState(activeOrg?.description || '');

  // New org form
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgPhone, setNewOrgPhone] = useState('');
  const [newOrgAddress, setNewOrgAddress] = useState('');

  // Invite member form
  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState<RoleType>('TOURNAMENT_ADMIN');

  useEffect(() => {
    if (!activeOrg) return;
    setName(activeOrg.name);
    setShortName(activeOrg.shortName);
    setAddress(activeOrg.address);
    setPhone(activeOrg.phone);
    setEmail(activeOrg.email);
    setWebsite(activeOrg.website);
    setSocialMedia(activeOrg.socialMedia);
    setDescription(activeOrg.description);
  }, [activeOrg]);

  const loadMembers = async () => {
    if (!activeOrgId) return;
    try {
      const res = await apiRequest<{ members: OrganizationMember[] }>(
        `/organizations/${activeOrgId}/members`
      );
      setMembers(res.members);
    } catch {
      setMembers([]);
    }
  };

  useEffect(() => {
    loadMembers();
  }, [activeOrgId]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(`/organizations/${activeOrgId}`, {
        method: 'PUT',
        body: { name, shortName, address, phone, email, website, socialMedia, description },
      });
      await onOrganizationsUpdated();
      onToast('success', 'Profil organisasi berhasil diperbarui.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menyimpan profil.');
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ organization: Organization }>('/organizations', {
        method: 'POST',
        body: { name: newOrgName, phone: newOrgPhone, address: newOrgAddress },
      });
      await onOrganizationsUpdated();
      setCreateOpen(false);
      setNewOrgName('');
      setNewOrgPhone('');
      setNewOrgAddress('');
      onSwitchOrg(res.organization.id);
      onToast('success', `Organisasi "${res.organization.name}" berhasil dibuat.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal membuat organisasi.');
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(`/organizations/${activeOrgId}/members`, {
        method: 'POST',
        body: { name: invName, email: invEmail, role: invRole },
      });
      setInviteOpen(false);
      setInvName('');
      setInvEmail('');
      await loadMembers();
      onToast('success', `Anggota "${invName}" berhasil ditambahkan sebagai ${ROLE_LABEL[invRole]}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menambahkan anggota.');
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    try {
      await apiRequest(`/organizations/${activeOrgId}/members/${memberId}`, {
        method: 'DELETE',
      });
      await loadMembers();
      onToast('info', 'Anggota telah dihapus dari organisasi.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menghapus anggota.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-[#0F172A]">Organisasi & Anggota</h2>
          <p className="text-sm text-slate-500 mt-1">
            Kelola profil penyelenggara, isolasi multi-organisasi, dan hak akses tim panitia.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Organisasi Baru
        </button>
      </div>

      {/* Multi-Org Selector Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {organizations.map((org) => {
          const isCurrent = org.id === activeOrgId;
          return (
            <button
              key={org.id}
              type="button"
              onClick={() => onSwitchOrg(org.id)}
              className={`text-left p-5 rounded-xl border transition-colors bg-white ${
                isCurrent
                  ? 'border-[#2563EB] ring-1 ring-[#2563EB]/20'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-bold text-sm text-[#0F172A] truncate">
                  {org.name}
                </span>
                <span
                  className={`text-[11px] font-semibold shrink-0 ${
                    isCurrent ? 'text-[#2563EB]' : 'text-slate-400'
                  }`}
                >
                  {isCurrent ? 'Aktif' : 'Beralih'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1.5 line-clamp-2">{org.description || org.address}</p>
              <p className="text-[11px] text-slate-400 mt-3">
                Peran Anda: <span className="font-semibold text-slate-700">{ROLE_LABEL[org.memberRole]}</span>
              </p>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
        {/* Active Organization Profile Form */}
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div>
            <h3 className="text-base font-bold font-display text-[#0F172A]">Profil Organisasi Aktif</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Informasi ini tampil pada kop laporan PDF/Excel dan halaman portal publik turnamen.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Organisasi</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Singkat</label>
              <input
                type="text"
                required
                value={shortName}
                onChange={(e) => setShortName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email Resmi</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Telepon / WhatsApp</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Website</label>
              <input
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Media Sosial</label>
              <input
                type="text"
                value={socialMedia}
                onChange={(e) => setSocialMedia(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat Sekretariat</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Deskripsi</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#172D4A] hover:bg-[#1e3a5f] rounded-lg transition-colors"
            >
              Simpan Perubahan
            </button>
          </div>
        </form>

        {/* Organization Members & RBAC */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold font-display text-[#0F172A]">Tim & Peran (RBAC)</h3>
              <p className="text-xs text-slate-500">{members.length} anggota terdaftar</p>
            </div>
            <button
              type="button"
              onClick={() => setInviteOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Undang
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {members.map((m) => (
              <div key={m.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0F172A] truncate">{m.userName}</p>
                  <p className="text-xs text-slate-500 truncate">
                    {m.userEmail} · <span className="font-medium text-[#172D4A]">{ROLE_LABEL[m.role]}</span>
                  </p>
                </div>
                {m.role !== 'ORG_OWNER' && (
                  <button
                    type="button"
                    onClick={() => handleRemoveMember(m.id)}
                    aria-label="Hapus anggota"
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Create Organization Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat Organisasi Penyelenggara Baru"
        subtitle="Setiap organisasi memiliki data turnamen, wasit, lapangan, dan anggota yang terpisah."
      >
        <form onSubmit={handleCreateOrg} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Organisasi</label>
            <input
              type="text"
              required
              value={newOrgName}
              onChange={(e) => setNewOrgName(e.target.value)}
              placeholder="Contoh: PBVSI Kota Surakarta"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Telepon</label>
            <input
              type="text"
              value={newOrgPhone}
              onChange={(e) => setNewOrgPhone(e.target.value)}
              placeholder="+62 812-..."
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat</label>
            <input
              type="text"
              value={newOrgAddress}
              onChange={(e) => setNewOrgAddress(e.target.value)}
              placeholder="Kota / Alamat lengkap"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
            />
          </div>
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
              Buat Organisasi
            </button>
          </div>
        </form>
      </Modal>

      {/* Invite Member Modal */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Tambah Anggota Panitia"
        subtitle="Tetapkan peran sesuai matriks akses RBAC."
      >
        <form onSubmit={handleInvite} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
            <input
              type="text"
              required
              value={invName}
              onChange={(e) => setInvName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
            <input
              type="email"
              required
              value={invEmail}
              onChange={(e) => setInvEmail(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Peran Akses</label>
            <select
              value={invRole}
              onChange={(e) => setInvRole(e.target.value as RoleType)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="TOURNAMENT_ADMIN">Tournament Admin (Kelola penuh turnamen)</option>
              <option value="TOURNAMENT_OPERATOR">Tournament Operator (Tim & Jadwal)</option>
              <option value="SCORE_OPERATOR">Score Operator (Input skor pertandingan)</option>
              <option value="REFEREE">Referee (Wasit pertandingan)</option>
              <option value="ORG_OWNER">Organization Owner</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
            >
              Tambahkan Anggota
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
