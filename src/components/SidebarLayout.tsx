import React, { useState } from 'react';
import {
  LayoutDashboard,
  Building2,
  Trophy,
  FolderKanban,
  Users,
  Shuffle,
  CalendarClock,
  Activity,
  BarChart3,
  GitBranch,
  UserCheck,
  AlertTriangle,
  FileSpreadsheet,
  Settings,
  Globe,
  LogOut,
  Menu,
  X,
  ChevronDown,
} from 'lucide-react';
import type { Category, Organization, RoleType, Tournament, User } from '../types/volley';
import { ROLE_LABEL } from '../utils/format';

export type NavSection =
  | 'dashboard'
  | 'organizations'
  | 'tournaments'
  | 'categories'
  | 'teams'
  | 'drawing'
  | 'fixtures'
  | 'matches'
  | 'standings'
  | 'brackets'
  | 'operations'
  | 'disciplinary'
  | 'reports'
  | 'settings';

const NAV_GROUPS: Array<{
  label: string;
  items: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    label: 'Utama',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'organizations', label: 'Organisasi', icon: Building2 },
      { id: 'tournaments', label: 'Turnamen', icon: Trophy },
    ],
  },
  {
    label: 'Kompetisi',
    items: [
      { id: 'categories', label: 'Kategori & Aturan', icon: FolderKanban },
      { id: 'teams', label: 'Tim & Atlet', icon: Users },
      { id: 'drawing', label: 'Drawing Pool', icon: Shuffle },
      { id: 'fixtures', label: 'Jadwal & Fixture', icon: CalendarClock },
      { id: 'matches', label: 'Match Center', icon: Activity },
      { id: 'standings', label: 'Klasemen', icon: BarChart3 },
      { id: 'brackets', label: 'Kualifikasi & Bracket', icon: GitBranch },
    ],
  },
  {
    label: 'Operasional',
    items: [
      { id: 'operations', label: 'Wasit & Lapangan', icon: UserCheck },
      { id: 'disciplinary', label: 'Disiplin & Protes', icon: AlertTriangle },
      { id: 'reports', label: 'Laporan & Ekspor', icon: FileSpreadsheet },
    ],
  },
  {
    label: 'Sistem',
    items: [{ id: 'settings', label: 'Pengaturan & Audit', icon: Settings }],
  },
];

const SECTION_TITLE: Record<NavSection, string> = {
  dashboard: 'Dashboard Operasional',
  organizations: 'Manajemen Organisasi',
  tournaments: 'Manajemen Turnamen',
  categories: 'Kategori & Regulasi Kompetisi',
  teams: 'Pendaftaran Tim & Roster Atlet',
  drawing: 'Drawing Engine & Pembagian Pool',
  fixtures: 'Fixture Generator & Jadwal Multi-Lapangan',
  matches: 'Match Center & Pencatatan Skor',
  standings: 'Klasemen & Peringkat Pool',
  brackets: 'Kualifikasi & Knockout Bracket',
  operations: 'Wasit, Venue & Lapangan',
  disciplinary: 'Catatan Disiplin, Kartu & Protes',
  reports: 'Laporan Resmi & Ekspor PDF / Excel',
  settings: 'Pengaturan Akun, RBAC & Audit Logs',
};

const COMPETITION_SECTIONS: NavSection[] = [
  'categories',
  'teams',
  'drawing',
  'fixtures',
  'matches',
  'standings',
  'brackets',
  'reports',
];

export function SidebarLayout({
  activeSection,
  onNavigate,
  user,
  activeRole,
  organizations,
  activeOrgId,
  onSwitchOrg,
  tournaments,
  selectedTournamentId,
  onSelectTournament,
  categories,
  selectedCategoryId,
  onSelectCategory,
  onOpenPublicPortal,
  onLogout,
  children,
}: {
  activeSection: NavSection;
  onNavigate: (s: NavSection) => void;
  user: User;
  activeRole: RoleType;
  organizations: Array<Organization & { memberRole: RoleType }>;
  activeOrgId: string;
  onSwitchOrg: (orgId: string) => void;
  tournaments: Tournament[];
  selectedTournamentId: string;
  onSelectTournament: (id: string) => void;
  categories: Category[];
  selectedCategoryId: string;
  onSelectCategory: (id: string) => void;
  onOpenPublicPortal: (slug?: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeOrg = organizations.find((o) => o.id === activeOrgId);
  const selectedTournament = tournaments.find((t) => t.id === selectedTournamentId);
  const showContextBar = COMPETITION_SECTIONS.includes(activeSection);

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#172D4A] text-white">
      {/* Brand Lockup — official logo */}
      <div className="h-[76px] px-4 flex items-center justify-between gap-2 border-b border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNavigate('dashboard');
            setMobileOpen(false);
          }}
          className="bg-white rounded-lg px-2.5 py-1 shadow-sm flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-blue-400"
          aria-label="ArVolley by ArDev — Ke Dashboard"
        >
          <img
            src="/assets/aistudio/ArVolley_AV_Volleyball_Logo_a6e7e497.png"
            alt="ArVolley by ArDev"
            referrerPolicy="no-referrer"
            className="h-11 w-auto max-w-[180px] object-contain block"
          />
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-slate-300 hover:text-white"
          aria-label="Tutup menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Organization Switcher */}
      <div className="px-4 py-3.5 border-b border-white/10 shrink-0">
        <label className="block text-[11px] font-medium text-slate-400 mb-1.5">
          Organisasi Aktif
        </label>
        <div className="relative">
          <select
            value={activeOrgId}
            onChange={(e) => onSwitchOrg(e.target.value)}
            aria-label="Pilih organisasi aktif"
            className="w-full appearance-none bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-medium rounded-lg pl-3 pr-8 py-2 focus:outline-none focus:ring-2 focus:ring-blue-400 cursor-pointer truncate"
          >
            {organizations.map((org) => (
              <option key={org.id} value={org.id} className="text-slate-900 bg-white">
                {org.name}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-slate-300 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-3 mb-1.5 text-[11px] font-semibold text-slate-400 tracking-wide">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0 opacity-90" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Account Footer */}
      <div className="p-4 border-t border-white/10 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center text-xs font-bold text-white shrink-0">
              {user.avatarInitials}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{user.name}</p>
              <p className="text-[11px] text-slate-300 truncate">{ROLE_LABEL[activeRole]}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Keluar"
            aria-label="Keluar akun"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-[272px] max-w-[85vw] h-full z-10 shadow-xl">
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Single-Row Top Bar Contract */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka navigasi"
              className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 truncate max-w-[180px]">
                {activeOrg?.shortName || 'Organisasi'}
              </span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-bold text-[#0F172A] truncate">
                {SECTION_TITLE[activeSection]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onOpenPublicPortal(selectedTournament?.slug)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#172D4A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 text-[#2563EB]" />
              Portal Publik
            </button>
          </div>
        </header>

        {/* Contextual Tournament & Category Selector Bar for Competition Views */}
        {showContextBar && (
          <div className="bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2.5 min-w-[200px] flex-1 sm:flex-initial">
              <label className="text-xs font-medium text-slate-500 whitespace-nowrap">
                Turnamen
              </label>
              <select
                value={selectedTournamentId}
                onChange={(e) => onSelectTournament(e.target.value)}
                className="flex-1 sm:w-60 px-3 py-1.5 text-xs font-semibold text-[#0F172A] bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              >
                {tournaments.length === 0 ? (
                  <option value="">Belum ada turnamen</option>
                ) : (
                  tournaments.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            {activeSection !== 'categories' && (
              <div className="flex items-center gap-2.5 min-w-[180px] flex-1 sm:flex-initial">
                <label className="text-xs font-medium text-slate-500 whitespace-nowrap">
                  Kategori
                </label>
                <select
                  value={selectedCategoryId}
                  onChange={(e) => onSelectCategory(e.target.value)}
                  className="flex-1 sm:w-52 px-3 py-1.5 text-xs font-semibold text-[#0F172A] bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                >
                  {categories.length === 0 ? (
                    <option value="">Belum ada kategori</option>
                  ) : (
                    categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.ageGroup})
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            {selectedTournament && (
              <div className="hidden xl:flex items-center gap-2 text-xs text-slate-500 ml-auto">
                <span>{selectedTournament.location}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {selectedTournament.startDate} – {selectedTournament.endDate}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
