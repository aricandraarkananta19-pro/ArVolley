import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../services/api';
import type { Court, Referee, Venue } from '../types/volley';
import { Modal } from '../components/UiPrimitives';

export function OperationsPage({
  orgId,
  onToast,
}: {
  orgId: string;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [venues, setVenues] = useState<Venue[]>([]);
  const [courts, setCourts] = useState<Court[]>([]);
  const [referees, setReferees] = useState<Referee[]>([]);

  const [refModal, setRefModal] = useState(false);
  const [rName, setRName] = useState('');
  const [rPhone, setRPhone] = useState('');
  const [rCert, setRCert] = useState<Referee['certification']>('Nasional A');
  const [rOrigin, setROrigin] = useState('');

  const [courtModal, setCourtModal] = useState(false);
  const [cVenueId, setCVenueId] = useState('');
  const [cName, setCName] = useState('');
  const [cSurface, setCSurface] = useState('Taraflex Indoor');
  const [cOpen, setCOpen] = useState('08:00');
  const [cClose, setCClose] = useState('21:00');

  const [venueModal, setVenueModal] = useState(false);
  const [vName, setVName] = useState('');
  const [vAddress, setVAddress] = useState('');
  const [vCity, setVCity] = useState('');

  const loadData = async () => {
    try {
      const res = await apiRequest<{ venues: Venue[]; courts: Court[]; referees: Referee[] }>(
        '/operations'
      );
      setVenues(res.venues);
      setCourts(res.courts);
      setReferees(res.referees);
      if (res.venues.length > 0 && !cVenueId) setCVenueId(res.venues[0].id);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal memuat data operasional.');
    }
  };

  useEffect(() => {
    loadData();
  }, [orgId]);

  const handleAddReferee = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/referees', {
        method: 'POST',
        body: { name: rName, phone: rPhone, certification: rCert, origin: rOrigin },
      });
      setRefModal(false);
      setRName('');
      setRPhone('');
      setROrigin('');
      await loadData();
      onToast('success', `Wasit "${rName}" berhasil ditambahkan.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menambahkan wasit.');
    }
  };

  const handleDeleteReferee = async (id: string) => {
    try {
      await apiRequest(`/referees/${id}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menghapus wasit.');
    }
  };

  const handleAddVenue = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/venues', {
        method: 'POST',
        body: { name: vName, address: vAddress, city: vCity },
      });
      setVenueModal(false);
      setVName('');
      setVAddress('');
      setVCity('');
      await loadData();
      onToast('success', `Venue "${vName}" ditambahkan.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menambah venue.');
    }
  };

  const handleAddCourt = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/courts', {
        method: 'POST',
        body: {
          venueId: cVenueId,
          name: cName,
          surface: cSurface,
          openTime: cOpen,
          closeTime: cClose,
        },
      });
      setCourtModal(false);
      setCName('');
      await loadData();
      onToast('success', `Lapangan "${cName}" ditambahkan.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menambah lapangan.');
    }
  };

  const handleToggleCourt = async (courtId: string) => {
    try {
      await apiRequest(`/courts/${courtId}/toggle`, { method: 'PUT' });
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal mengubah status lapangan.');
    }
  };

  const venueMap = new Map(venues.map((v) => [v.id, v]));

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold font-display text-[#0F172A]">
          Wasit, Venue & Lapangan
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Kelola daftar wasit bersertifikat, lokasi GOR, dan ketersediaan jam operasional lapangan untuk Fixture Generator.
        </p>
      </div>

      {/* Referees Table */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold font-display text-[#0F172A]">Daftar Wasit & Ofisial</h3>
            <p className="text-xs text-slate-500">
              Sistem mencegah penugasan satu wasit pada dua pertandingan yang bertabrakan waktunya.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRefModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Wasit
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="py-3 px-5">Nama Wasit</th>
                  <th className="py-3 px-4">Lisensi / Sertifikasi</th>
                  <th className="py-3 px-4">Asal Daerah</th>
                  <th className="py-3 px-4">Telepon</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {referees.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-5 font-semibold text-sm text-[#0F172A]">{r.name}</td>
                    <td className="py-3 px-4 font-semibold text-[#172D4A]">{r.certification}</td>
                    <td className="py-3 px-4 text-slate-600">{r.origin}</td>
                    <td className="py-3 px-4 font-mono text-slate-600">{r.phone}</td>
                    <td className="py-3 px-4 font-semibold text-emerald-700">Aktif</td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteReferee(r.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Venues & Courts */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold font-display text-[#0F172A]">Venue & Lapangan Pertandingan</h3>
            <p className="text-xs text-slate-500">
              {venues.length} gedung olahraga · {courts.filter((c) => c.available).length} dari {courts.length} lapangan aktif.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVenueModal(true)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              + Tambah Venue
            </button>
            <button
              type="button"
              onClick={() => setCourtModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#172D4A] hover:bg-[#1e3a5f] rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Lapangan
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="py-3 px-5">Nama Lapangan</th>
                  <th className="py-3 px-4">Venue / GOR</th>
                  <th className="py-3 px-4">Lantai / Permukaan</th>
                  <th className="py-3 px-4">Jam Operasional</th>
                  <th className="py-3 px-4">Ketersediaan</th>
                  <th className="py-3 px-5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {courts.map((c) => {
                  const v = venueMap.get(c.venueId);
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 font-semibold text-sm text-[#0F172A]">{c.name}</td>
                      <td className="py-3 px-4 text-slate-700">
                        {v ? `${v.name} (${v.city})` : '-'}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{c.surface}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                        {c.openTime} – {c.closeTime}
                      </td>
                      <td className="py-3 px-4 font-semibold">
                        <span className={c.available ? 'text-emerald-700' : 'text-slate-400'}>
                          {c.available ? 'Tersedia' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => handleToggleCourt(c.id)}
                          className="text-xs font-semibold text-[#2563EB] hover:underline"
                        >
                          {c.available ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Modals */}
      <Modal open={refModal} onClose={() => setRefModal(false)} title="Tambah Wasit Resmi">
        <form onSubmit={handleAddReferee} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
            <input
              type="text"
              required
              value={rName}
              onChange={(e) => setRName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Sertifikasi</label>
              <select
                value={rCert}
                onChange={(e) => setRCert(e.target.value as Referee['certification'])}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="FIVB">FIVB</option>
                <option value="Nasional A">Nasional A</option>
                <option value="Nasional B">Nasional B</option>
                <option value="Nasional C">Nasional C</option>
                <option value="Daerah">Daerah</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Asal Pengprov / Kota</label>
              <input
                type="text"
                required
                value={rOrigin}
                onChange={(e) => setROrigin(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">No. Telepon</label>
            <input
              type="text"
              required
              value={rPhone}
              onChange={(e) => setRPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRefModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg">
              Batal
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg">
              Simpan Wasit
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={venueModal} onClose={() => setVenueModal(false)} title="Tambah Venue / GOR">
        <form onSubmit={handleAddVenue} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Venue</label>
            <input
              type="text"
              required
              value={vName}
              onChange={(e) => setVName(e.target.value)}
              placeholder="GOR Sritex Arena"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kota</label>
            <input
              type="text"
              required
              value={vCity}
              onChange={(e) => setVCity(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat</label>
            <input
              type="text"
              required
              value={vAddress}
              onChange={(e) => setVAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setVenueModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg">
              Batal
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg">
              Simpan Venue
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={courtModal} onClose={() => setCourtModal(false)} title="Tambah Lapangan Baru">
        <form onSubmit={handleAddCourt} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Venue / GOR</label>
            <select
              value={cVenueId}
              onChange={(e) => setCVenueId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.city})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lapangan</label>
              <input
                type="text"
                required
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                placeholder="Lapangan 4"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Permukaan</label>
              <input
                type="text"
                value={cSurface}
                onChange={(e) => setCSurface(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jam Buka</label>
              <input type="time" value={cOpen} onChange={(e) => setCOpen(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jam Tutup</label>
              <input type="time" value={cClose} onChange={(e) => setCClose(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCourtModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg">
              Batal
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg">
              Simpan Lapangan
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
