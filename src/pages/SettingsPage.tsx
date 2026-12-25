import React, { useEffect, useState } from 'react';
import { ShieldCheck, Trash2, Check } from 'lucide-react';
import { apiRequest } from '../services/api';
import type { AppNotification, AuditLog, RoleType, User } from '../types/volley';
import { formatDateTimeId, ROLE_LABEL } from '../utils/format';

interface SessionItem {
  id: string;
  isCurrent: boolean;
  createdAt: string;
  lastActiveAt: string;
  userAgent: string;
}

const ALL_ROLES: RoleType[] = [
  'ORG_OWNER',
  'TOURNAMENT_ADMIN',
  'TOURNAMENT_OPERATOR',
  'SCORE_OPERATOR',
  'REFEREE',
];

const MATRIX_ROWS = [
  { mod: 'Organizations', owner: 'Own (Full)', admin: 'View', oper: '-', score: '-' },
  { mod: 'Tournament', owner: 'Full', admin: 'Full', oper: 'View', score: 'View' },
  { mod: 'Teams & Athletes', owner: 'Full', admin: 'Full', oper: 'Edit', score: 'View' },
  { mod: 'Drawing Engine', owner: 'Full', admin: 'Full', oper: 'View', score: '-' },
  { mod: 'Schedule & Fixtures', owner: 'Full', admin: 'Full', oper: 'Edit', score: 'View' },
  { mod: 'Score & Approval', owner: 'Full', admin: 'Full', oper: 'Input', score: 'Input Only' },
  { mod: 'Standings & Bracket', owner: 'Full', admin: 'Full', oper: 'View', score: 'View' },
  { mod: 'Reports & Export', owner: 'Full', admin: 'Full', oper: 'View', score: '-' },
];

export function SettingsPage({
  user,
  activeRole,
  orgId,
  onRoleSimulated,
  onUserUpdated,
  onToast,
}: {
  user: User;
  activeRole: RoleType;
  orgId: string;
  onRoleSimulated: (role: RoleType) => void;
  onUserUpdated: (user: User) => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [tab, setTab] = useState<'profile' | 'rbac' | 'notifications' | 'audit'>('profile');
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone || '');
  const [newPassword, setNewPassword] = useState('');
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const loadSystemData = async () => {
    try {
      const [sRes, lRes, nRes] = await Promise.all([
        apiRequest<{ sessions: SessionItem[] }>('/auth/sessions'),
        apiRequest<{ logs: AuditLog[] }>('/audit-logs'),
        apiRequest<{ notifications: AppNotification[] }>('/notifications'),
      ]);
      setSessions(sRes.sessions);
      setLogs(lRes.logs);
      setNotifications(nRes.notifications);
    } catch {
      // ignore on restricted role
    }
  };

  useEffect(() => {
    loadSystemData();
  }, [orgId, tab]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ user: User }>('/auth/profile', {
        method: 'PUT',
        body: { name, phone },
      });
      onUserUpdated(res.user);
      onToast('success', 'Profil akun berhasil diperbarui.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal memperbarui profil.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: { newPassword },
      });
      setNewPassword('');
      onToast('success', 'Kata sandi baru berhasil disimpan dengan hashing scrypt.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal mengubah kata sandi.');
    }
  };

  const handleRevokeSession = async (prefix: string) => {
    try {
      await apiRequest(`/auth/sessions/${prefix}`, { method: 'DELETE' });
      await loadSystemData();
      onToast('info', 'Sesi berhasil dicabut.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal mencabut sesi.');
    }
  };

  const handleSimulateRole = async (role: RoleType) => {
    try {
      const res = await apiRequest<{ activeRole: RoleType }>('/auth/simulate-role', {
        method: 'POST',
        body: { role },
      });
      onRoleSimulated(res.activeRole);
      onToast('info', `Peran aktif diubah ke ${ROLE_LABEL[res.activeRole]} (diperiksa langsung oleh backend API).`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal mengubah peran.');
    }
  };

  const handleMarkNotificationsRead = async () => {
    await apiRequest('/notifications/mark-read', { method: 'POST' });
    await loadSystemData();
    onToast('info', 'Seluruh notifikasi ditandai sudah dibaca.');
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold font-display text-[#0F172A]">
          Pengaturan, Keamanan RBAC & Audit Logs
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Kelola profil akun, sesi aktif, uji izin peran backend, notifikasi sistem, dan riwayat audit turnamen.
        </p>
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit overflow-x-auto max-w-full">
        {[
          { id: 'profile', label: 'Profil & Sesi' },
          { id: 'rbac', label: 'Matriks RBAC' },
          { id: 'notifications', label: `Notifikasi (${unreadCount})` },
          { id: 'audit', label: `Audit Logs (${logs.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === t.id ? 'bg-white text-[#0F172A] shadow-sm' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="space-y-6">
            <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="text-base font-bold font-display text-[#0F172A]">Informasi Akun</h3>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  disabled
                  value={user.email}
                  className="w-full px-3 py-2 text-sm border border-slate-200 bg-slate-50 text-slate-500 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">No. Telepon</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#172D4A] hover:bg-[#1e3a5f] rounded-lg"
              >
                Simpan Profil
              </button>
            </form>

            <form onSubmit={handleChangePassword} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="text-base font-bold font-display text-[#0F172A]">Ubah Kata Sandi</h3>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kata Sandi Baru (min. 6 karakter)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
              >
                Perbarui Kata Sandi
              </button>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-base font-bold font-display text-[#0F172A]">Manajemen Sesi Aktif</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Token autentikasi disimpan di memori aplikasi dan dapat dicabut kapan saja dari server.
              </p>
            </div>
            <div className="divide-y divide-slate-100">
              {sessions.map((s) => (
                <div key={s.id} className="px-6 py-4 flex items-center justify-between gap-4 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0F172A] truncate">
                      {s.isCurrent ? 'Sesi Saat Ini' : `Sesi ${s.id}...`}
                    </p>
                    <p className="text-slate-500 truncate mt-0.5">{s.userAgent}</p>
                    <p className="font-mono text-[11px] text-slate-400 mt-0.5">
                      Aktif terakhir: {formatDateTimeId(s.lastActiveAt)}
                    </p>
                  </div>
                  {!s.isCurrent && (
                    <button
                      type="button"
                      onClick={() => handleRevokeSession(s.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50"
                      title="Cabut Sesi"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'rbac' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#2563EB] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-bold font-display text-[#0F172A]">
                  Pengujian Enforcement RBAC Backend
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Peran aktif saat ini: <strong className="text-[#172D4A]">{ROLE_LABEL[activeRole]}</strong>. Pilih peran di bawah untuk membuktikan bahwa pembatasan akses (403 Forbidden) diperiksa langsung oleh middleware backend API.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {ALL_ROLES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => handleSimulateRole(r)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                    activeRole === r
                      ? 'bg-[#172D4A] text-white border-[#172D4A]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {ROLE_LABEL[r]}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-sm font-bold font-display text-[#0F172A]">
                Matriks Izin Modul (PRD Bab 4.2)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-3 px-5">Modul</th>
                    <th className="py-3 px-4">Org Owner</th>
                    <th className="py-3 px-4">Tournament Admin</th>
                    <th className="py-3 px-4">Operator</th>
                    <th className="py-3 px-4">Score Operator</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {MATRIX_ROWS.map((row) => (
                    <tr key={row.mod}>
                      <td className="py-3 px-5 font-semibold text-[#0F172A]">{row.mod}</td>
                      <td className="py-3 px-4 text-emerald-700 font-medium">{row.owner}</td>
                      <td className="py-3 px-4 text-slate-700">{row.admin}</td>
                      <td className="py-3 px-4 text-slate-600">{row.oper}</td>
                      <td className="py-3 px-4 text-slate-600">{row.score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'notifications' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold font-display text-[#0F172A]">Notifikasi Kompetisi</h3>
            <button
              type="button"
              onClick={handleMarkNotificationsRead}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
            >
              <Check className="w-3.5 h-3.5" />
              Tandai semua dibaca
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {notifications.map((n) => (
              <div key={n.id} className={`px-6 py-4 ${n.read ? '' : 'bg-blue-50/40'}`}>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#0F172A]">{n.title}</span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {formatDateTimeId(n.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">{n.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="py-3 px-4">Waktu</th>
                  <th className="py-3 px-4">Pengguna & Peran</th>
                  <th className="py-3 px-4">Aksi</th>
                  <th className="py-3 px-4">Rincian Operasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTimeId(l.createdAt)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-semibold text-[#0F172A]">{l.userName}</span>{' '}
                      <span className="text-slate-400">· {ROLE_LABEL[l.role]}</span>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] font-semibold text-[#172D4A] whitespace-nowrap">
                      {l.action}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
