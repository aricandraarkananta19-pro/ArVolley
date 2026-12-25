import React, { useState } from 'react';
import {
  Globe,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User as UserIcon,
  Building2,
  Phone,
  CheckCircle2,
  ArrowLeft,
} from 'lucide-react';
import { apiRequest } from '../services/api';
import type { Organization, RoleType, User } from '../types/volley';

export interface AuthPayload {
  token: string;
  user: User;
  activeOrganizationId: string;
  activeRole: RoleType;
  organizations: Array<Organization & { memberRole: RoleType }>;
}

const ARENA_HERO_SRC = '/src/assets/images/arvolley_arena_hero_1798221136876.jpg';

export function AuthScreen({
  onAuthenticated,
  onOpenPublicPortal,
  onToast,
}: {
  onAuthenticated: (payload: AuthPayload) => void;
  onOpenPublicPortal: () => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [imgError, setImgError] = useState(false);

  // Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Register fields
  const [regName, setRegName] = useState('');
  const [regOrg, setRegOrg] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  // Forgot email
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSent, setForgotSent] = useState(false);

  const switchMode = (next: 'login' | 'register' | 'forgot') => {
    setFormError(null);
    setMode(next);
  };

  const handleDemoEnter = async () => {
    setFormError(null);
    setLoading(true);
    try {
      const data = await apiRequest<AuthPayload>('/auth/demo-session', {
        method: 'POST',
        skipAuth: true,
      });
      onAuthenticated(data);
      onToast('success', 'Masuk ke workspace ARDEV Sports & PBVSI Semarang.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memulai sesi.';
      setFormError(msg);
      onToast('error', msg);
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setLoading(true);
    try {
      const data = await apiRequest<AuthPayload>('/auth/login', {
        method: 'POST',
        body: { email, password },
        skipAuth: true,
      });
      onAuthenticated(data);
      onToast('success', `Selamat datang kembali, ${data.user.name}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Email atau kata sandi salah.';
      setFormError(msg);
      onToast('error', msg);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setLoading(true);
    try {
      const data = await apiRequest<AuthPayload>('/auth/register', {
        method: 'POST',
        body: {
          name: regName,
          organizationName: regOrg,
          phone: regPhone,
          email: regEmail,
          password: regPassword,
        },
        skipAuth: true,
      });
      onAuthenticated(data);
      onToast('success', `Organisasi "${regOrg}" berhasil didaftarkan.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Registrasi gagal.';
      setFormError(msg);
      onToast('error', msg);
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail.trim()) return;
    setForgotSent(true);
    onToast('info', 'Instruksi pemulihan kata sandi telah dicatat untuk email tersebut.');
  };

  return (
    <div className="min-h-screen bg-white grid grid-cols-1 lg:grid-cols-12">
      {/* Left Visual Showcase Panel (Architectural Arena Photography) */}
      <section className="relative lg:col-span-7 bg-[#0B1728] text-white flex flex-col justify-between overflow-hidden min-h-[300px] lg:min-h-screen">
        {/* Background Championship Arena Image with Graceful Fallback */}
        {!imgError ? (
          <img
            src={ARENA_HERO_SRC}
            alt="Arena kejuaraan bola voli indoor dengan lapangan Taraflex biru dan net profesional"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="absolute inset-0 w-full h-full object-cover object-center scale-[1.01]"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-[#0B1728] via-[#172D4A] to-[#1D4ED8]/60"
          />
        )}

        {/* Measured Deep-Navy Scrim for WCAG AA Contrast */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#081220]/95 via-[#0F2038]/55 to-[#081220]/70"
        />

        {/* Top Brand Row */}
        <div className="relative z-10 px-6 sm:px-10 lg:px-12 pt-7 lg:pt-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-9 h-9 rounded-lg bg-[#2563EB] flex items-center justify-center font-display font-extrabold text-white text-sm tracking-tight shadow-sm">
              AV
            </div>
            <span className="font-display text-[17px] font-bold tracking-tight text-white whitespace-nowrap">
              ArVolley by ARDEV
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenPublicPortal}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white/95 bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg backdrop-blur-sm transition-colors whitespace-nowrap shrink-0"
          >
            <Globe className="w-3.5 h-3.5" />
            Portal Publik
          </button>
        </div>

        {/* Bottom Editorial Statement & Capabilities Strip */}
        <div className="relative z-10 px-6 sm:px-10 lg:px-12 pb-8 lg:pb-12 pt-16">
          <div className="max-w-xl">
            <p className="text-xs font-medium tracking-wide text-blue-300">
              Platform Manajemen Kompetisi Bola Voli · Multi-Organisasi
            </p>
            <h1 className="mt-3 text-2xl sm:text-3xl lg:text-[40px] font-bold font-display leading-[1.15] tracking-tight text-white">
              Standar profesional untuk setiap turnamen bola voli.
            </h1>
            <p className="mt-4 text-sm sm:text-[15px] text-slate-200/90 leading-relaxed max-w-lg">
              Satu sistem terintegrasi bagi klub, PBV, dan panitia untuk mengelola pendaftaran, pengundian pool, jadwal multi-lapangan, pengesahan skor FIVB, hingga bagan juara secara akurat.
            </p>
          </div>

          {/* Clean Hairline 3-Column Metrics Strip */}
          <div className="mt-8 pt-6 border-t border-white/15 grid grid-cols-3 gap-6 max-w-xl">
            <div>
              <p className="text-lg sm:text-xl font-bold font-mono tabular-nums text-white">
                4 – 64+
              </p>
              <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5">
                Kapasitas tim fleksibel
              </p>
            </div>
            <div>
              <p className="text-lg sm:text-xl font-bold font-mono tabular-nums text-white">
                6 Format
              </p>
              <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5">
                Pool, RR &amp; Knockout
              </p>
            </div>
            <div>
              <p className="text-lg sm:text-xl font-bold font-mono tabular-nums text-white">
                FIVB
              </p>
              <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5">
                Validasi skor &amp; rasio
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Right Precision Authentication Panel */}
      <main className="lg:col-span-5 bg-[#F8FAFC] lg:bg-white flex flex-col justify-between px-6 sm:px-10 lg:px-14 py-8 lg:py-10">
        {/* Top Utility Row */}
        <div className="flex items-center justify-between lg:justify-end">
          <span className="lg:hidden text-xs font-medium text-slate-500">
            Portal Panitia
          </span>
          <button
            type="button"
            onClick={onOpenPublicPortal}
            className="sm:hidden inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5" />
            Lihat Portal Publik
          </button>
          <span className="hidden lg:inline text-xs text-slate-400">
            Akses Panitia &amp; Penyelenggara
          </span>
        </div>

        {/* Centered Form Container */}
        <div className="w-full max-w-[400px] mx-auto my-8 lg:my-auto bg-white lg:bg-transparent border border-slate-200 lg:border-0 rounded-xl lg:rounded-none p-6 sm:p-8 lg:p-0">
          {/* Header */}
          <div className="mb-7">
            <h2 className="text-2xl font-bold font-display tracking-tight text-[#0F172A]">
              {mode === 'login'
                ? 'Masuk ke ArVolley'
                : mode === 'register'
                ? 'Daftarkan Organisasi'
                : 'Pulihkan Kata Sandi'}
            </h2>
            <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">
              {mode === 'login'
                ? 'Masuk menggunakan akun penyelenggara Anda untuk mengelola turnamen aktif.'
                : mode === 'register'
                ? 'Buat ruang kerja organisasi baru yang terisolasi untuk klub, sekolah, atau PBV Anda.'
                : 'Masukkan alamat email terdaftar untuk mencatat permintaan pemulihan akses.'}
            </p>
          </div>

          {/* Clean Underline / Segmented Mode Tabs */}
          {mode !== 'forgot' && (
            <div
              role="tablist"
              aria-label="Pilih mode autentikasi"
              className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-6"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-slate-600 hover:text-[#0F172A]'
                }`}
              >
                Masuk Akun
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => switchMode('register')}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-slate-600 hover:text-[#0F172A]'
                }`}
              >
                Daftar Baru
              </button>
            </div>
          )}

          {/* Inline Error Feedback */}
          {formError && (
            <div
              role="alert"
              className="mb-5 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800 leading-snug"
            >
              {formError}
            </div>
          )}

          {/* LOGIN FORM */}
          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Email Organisasi
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@organisasi.id"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Kata Sandi
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotSent(false);
                      switchMode('forgot');
                    }}
                    className="text-xs font-medium text-[#2563EB] hover:text-blue-700 hover:underline whitespace-nowrap"
                  >
                    Lupa kata sandi?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full pl-10 pr-10 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-1 py-2.5 px-4 bg-[#172D4A] hover:bg-[#1e3a5f] text-white text-sm font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#172D4A] disabled:opacity-60 whitespace-nowrap"
              >
                {loading ? 'Memverifikasi akun...' : 'Masuk ke Dashboard'}
              </button>

              {/* Hairline Divider */}
              <div className="relative py-2.5">
                <div className="absolute inset-0 flex items-center" aria-hidden="true">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center">
                  <span className="bg-white px-3 text-[11px] font-medium text-slate-400">
                    atau jelajahi workspace contoh
                  </span>
                </div>
              </div>

              {/* Clean Secondary Demo Workspace Action */}
              <button
                type="button"
                disabled={loading}
                onClick={handleDemoEnter}
                className="w-full py-2.5 px-4 bg-white hover:bg-blue-50/60 text-[#172D4A] border border-slate-300 hover:border-[#2563EB] text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#2563EB] disabled:opacity-60 whitespace-nowrap"
              >
                <span>Masuk Demo PORVOS CUP 2027</span>
                <ArrowRight className="w-4 h-4 text-[#2563EB]" />
              </button>

              <p className="text-[11px] text-slate-400 text-center pt-1 leading-relaxed">
                Workspace demo dilengkapi 2 organisasi, 3 turnamen aktif, data tim, drawing pool, dan live scoring.
              </p>
            </form>
          )}

          {/* REGISTER FORM */}
          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label
                  htmlFor="reg-org"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Nama Organisasi / Klub / PBV
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="reg-org"
                    type="text"
                    required
                    value={regOrg}
                    onChange={(e) => setRegOrg(e.target.value)}
                    placeholder="Contoh: PBVSI Kab. Banyumas"
                    className="w-full pl-10 pr-3.5 py-2 text-sm text-[#0F172A] placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Nama Penanggung Jawab
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="reg-name"
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Nama lengkap"
                    className="w-full pl-10 pr-3.5 py-2 text-sm text-[#0F172A] placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="reg-email"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Email Resmi
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="admin@klub.id"
                      className="w-full pl-9 pr-3 py-2 text-sm text-[#0F172A] placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="reg-phone"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    No. Telepon
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="reg-phone"
                      type="text"
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="+62 812-..."
                      className="w-full pl-9 pr-3 py-2 text-sm text-[#0F172A] placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Kata Sandi (min. 6 karakter)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="reg-password"
                    type={showRegPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Buat kata sandi aman"
                    className="w-full pl-10 pr-10 py-2 text-sm text-[#0F172A] placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword((prev) => !prev)}
                    aria-label={showRegPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5"
                  >
                    {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-2.5 px-4 bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#2563EB] disabled:opacity-60 whitespace-nowrap"
              >
                {loading ? 'Mendaftarkan organisasi...' : 'Buat Organisasi & Masuk'}
              </button>
            </form>
          )}

          {/* FORGOT PASSWORD FORM */}
          {mode === 'forgot' && (
            <form onSubmit={handleForgot} className="space-y-4">
              {forgotSent ? (
                <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 flex items-start gap-3 text-xs text-emerald-900 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    Permintaan pemulihan untuk <strong className="font-semibold">{forgotEmail}</strong> telah dicatat. Silakan hubungi administrator organisasi Anda untuk aktivasi ulang akses.
                  </div>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="forgot-email"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Email Akun Terdaftar
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="forgot-email"
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="nama@organisasi.id"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center gap-3 pt-1">
                {!forgotSent && (
                  <button
                    type="submit"
                    className="flex-1 py-2.5 px-4 bg-[#172D4A] hover:bg-[#1e3a5f] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
                  >
                    Kirim Permintaan
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Kembali
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Quiet Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-400 pt-4 border-t border-slate-100 lg:border-0">
          <span>© 2026 ArVolley by ARDEV</span>
          <span>Autentikasi aman · Isolasi data organisasi</span>
        </footer>
      </main>
    </div>
  );
}
