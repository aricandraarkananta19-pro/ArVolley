import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest, setAuthContext } from './services/api';
import type { Category, Organization, RoleType, User } from './types/volley';
import { AuthScreen, type AuthPayload } from './components/AuthScreen';
import { SidebarLayout, type NavSection } from './components/SidebarLayout';
import { ToastContainer, type ToastItem } from './components/UiPrimitives';
import { DashboardPage } from './pages/DashboardPage';
import { OrganizationsPage } from './pages/OrganizationsPage';
import { TournamentsPage, type EnrichedTournament } from './pages/TournamentsPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { TeamsPage } from './pages/TeamsPage';
import { DrawingPage } from './pages/DrawingPage';
import { FixturesPage } from './pages/FixturesPage';
import { MatchCenterPage } from './pages/MatchCenterPage';
import { StandingsPage } from './pages/StandingsPage';
import { BracketsPage } from './pages/BracketsPage';
import { OperationsPage } from './pages/OperationsPage';
import { DisciplinaryPage } from './pages/DisciplinaryPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { PublicPortalPage } from './pages/PublicPortalPage';

export default function App() {
  // Check if URL directly targets Public Portal (/t/:slug)
  const initialPublicMatch = window.location.pathname.match(/^\/t\/([^/]+)/);
  const [viewMode, setViewMode] = useState<'admin' | 'public'>(
    initialPublicMatch ? 'public' : 'admin'
  );
  const [publicSlug, setPublicSlug] = useState<string>(
    initialPublicMatch ? initialPublicMatch[1] : 'porvos-cup-2027'
  );

  // Auth State (Token held in memory via services/api.ts)
  const [bootstrapping, setBootstrapping] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [activeOrgId, setActiveOrgId] = useState<string>('');
  const [activeRole, setActiveRole] = useState<RoleType>('ORG_OWNER');
  const [organizations, setOrganizations] = useState<
    Array<Organization & { memberRole: RoleType }>
  >([]);

  // Navigation & Competition Context
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [tournaments, setTournaments] = useState<EnrichedTournament[]>([]);
  const [selectedTournamentId, setSelectedTournamentId] = useState<string>('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [focusMatchId, setFocusMatchId] = useState<string | null>(null);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const pushToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const applyAuth = useCallback((payload: AuthPayload) => {
    setAuthContext(payload.token, payload.activeOrganizationId);
    setUser(payload.user);
    setActiveOrgId(payload.activeOrganizationId);
    setActiveRole(payload.activeRole);
    setOrganizations(payload.organizations);
  }, []);

  // Load tournaments & sync selected tournament/category for active org
  const loadTournaments = useCallback(async () => {
    try {
      const res = await apiRequest<{ tournaments: EnrichedTournament[] }>('/tournaments');
      setTournaments(res.tournaments);
      setSelectedTournamentId((prevT) => {
        const validT = res.tournaments.find((t) => t.id === prevT) || res.tournaments[0];
        if (!validT) {
          setSelectedCategoryId('');
          return '';
        }
        setSelectedCategoryId((prevC) => {
          const validC = validT.categories.find((c) => c.id === prevC) || validT.categories[0];
          return validC ? validC.id : '';
        });
        return validT.id;
      });
    } catch {
      setTournaments([]);
    }
  }, []);

  // Land on the professional ArVolley by ARDEV login screen immediately
  useEffect(() => {
    setBootstrapping(false);
  }, []);

  useEffect(() => {
    if (user && activeOrgId) {
      loadTournaments();
    }
  }, [user, activeOrgId, loadTournaments]);

  // Clean switch org handler preserving in-memory Bearer token
  const switchOrganization = async (orgId: string) => {
    try {
      const res = await apiRequest<{ activeOrganizationId: string; activeRole: RoleType }>(
        '/auth/switch-org',
        { method: 'POST', body: { organizationId: orgId } }
      );
      const { getAuthToken } = await import('./services/api');
      setAuthContext(getAuthToken(), res.activeOrganizationId);
      setActiveOrgId(res.activeOrganizationId);
      setActiveRole(res.activeRole);
      setSelectedTournamentId('');
      setSelectedCategoryId('');
      pushToast('info', 'Beralih organisasi aktif.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal berpindah organisasi.');
    }
  };

  const refreshOrganizations = async () => {
    const res = await apiRequest<{
      organizations: Array<Organization & { memberRole: RoleType }>;
    }>('/organizations');
    setOrganizations(res.organizations);
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthContext(null, null);
    setUser(null);
    setTournaments([]);
    pushToast('info', 'Anda telah keluar dari sesi.');
  };

  const handleSelectTournament = (tId: string, goTo?: NavSection) => {
    setSelectedTournamentId(tId);
    const t = tournaments.find((x) => x.id === tId);
    if (t && t.categories.length > 0) {
      setSelectedCategoryId(t.categories[0].id);
    } else {
      setSelectedCategoryId('');
    }
    if (goTo) setActiveSection(goTo);
  };

  const handleSelectCategory = (cId: string, goTo?: NavSection) => {
    setSelectedCategoryId(cId);
    if (goTo) setActiveSection(goTo);
  };

  const handleOpenMatchScore = (matchId: string, tId: string, cId: string) => {
    setSelectedTournamentId(tId);
    setSelectedCategoryId(cId);
    setFocusMatchId(matchId);
    setActiveSection('matches');
  };

  const openPublicPortal = (slug?: string) => {
    const target = slug || tournaments[0]?.slug || 'porvos-cup-2027';
    setPublicSlug(target);
    setViewMode('public');
  };

  if (viewMode === 'public') {
    return (
      <>
        <PublicPortalPage
          initialSlug={publicSlug}
          onBackToAdmin={() => setViewMode('admin')}
          onToast={pushToast}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (bootstrapping) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="text-center space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl px-5 py-3 shadow-sm mx-auto w-fit">
            <img
              src="/assets/aistudio/ArVolley_AV_Volleyball_Logo_a6e7e497.png"
              alt="ArVolley by ArDev"
              referrerPolicy="no-referrer"
              className="h-20 w-auto object-contain block"
            />
          </div>
          <p className="text-xs text-slate-500">Menyiapkan workspace kompetisi...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthScreen
          onAuthenticated={applyAuth}
          onOpenPublicPortal={() => openPublicPortal('porvos-cup-2027')}
          onToast={pushToast}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const selectedTournament = tournaments.find((t) => t.id === selectedTournamentId);
  const categories: Category[] = selectedTournament?.categories || [];
  const selectedCategory = categories.find((c) => c.id === selectedCategoryId);

  return (
    <>
      <SidebarLayout
        activeSection={activeSection}
        onNavigate={setActiveSection}
        user={user}
        activeRole={activeRole}
        organizations={organizations}
        activeOrgId={activeOrgId}
        onSwitchOrg={switchOrganization}
        tournaments={tournaments}
        selectedTournamentId={selectedTournamentId}
        onSelectTournament={(id) => handleSelectTournament(id)}
        categories={categories}
        selectedCategoryId={selectedCategoryId}
        onSelectCategory={(id) => handleSelectCategory(id)}
        onOpenPublicPortal={openPublicPortal}
        onLogout={handleLogout}
      >
        {activeSection === 'dashboard' && (
          <DashboardPage
            orgId={activeOrgId}
            onNavigate={setActiveSection}
            onSelectTournament={handleSelectTournament}
            onOpenMatchScore={handleOpenMatchScore}
            onOpenPublicPortal={openPublicPortal}
          />
        )}

        {activeSection === 'organizations' && (
          <OrganizationsPage
            organizations={organizations}
            activeOrgId={activeOrgId}
            onOrganizationsUpdated={refreshOrganizations}
            onSwitchOrg={switchOrganization}
            onToast={pushToast}
          />
        )}

        {activeSection === 'tournaments' && (
          <TournamentsPage
            tournaments={tournaments}
            onReload={loadTournaments}
            onSelectTournament={handleSelectTournament}
            onOpenPublicPortal={openPublicPortal}
            onToast={pushToast}
          />
        )}

        {activeSection === 'categories' && (
          <CategoriesPage
            tournament={selectedTournament}
            categories={categories}
            onReload={loadTournaments}
            onSelectCategory={handleSelectCategory}
            onToast={pushToast}
          />
        )}

        {activeSection === 'teams' && (
          <TeamsPage
            tournament={selectedTournament}
            category={selectedCategory}
            onToast={pushToast}
          />
        )}

        {activeSection === 'drawing' && (
          <DrawingPage
            tournament={selectedTournament}
            category={selectedCategory}
            onNavigate={setActiveSection}
            onToast={pushToast}
          />
        )}

        {activeSection === 'fixtures' && (
          <FixturesPage
            tournament={selectedTournament}
            category={selectedCategory}
            onToast={pushToast}
          />
        )}

        {activeSection === 'matches' && (
          <MatchCenterPage
            category={selectedCategory}
            initialMatchId={focusMatchId}
            onClearInitialMatch={() => setFocusMatchId(null)}
            onToast={pushToast}
          />
        )}

        {activeSection === 'standings' && (
          <StandingsPage
            tournament={selectedTournament}
            category={selectedCategory}
            onNavigate={setActiveSection}
            onToast={pushToast}
          />
        )}

        {activeSection === 'brackets' && (
          <BracketsPage
            tournament={selectedTournament}
            category={selectedCategory}
            onOpenMatchScore={handleOpenMatchScore}
            onToast={pushToast}
          />
        )}

        {activeSection === 'operations' && (
          <OperationsPage orgId={activeOrgId} onToast={pushToast} />
        )}

        {activeSection === 'disciplinary' && (
          <DisciplinaryPage orgId={activeOrgId} onToast={pushToast} />
        )}

        {activeSection === 'reports' && (
          <ReportsPage category={selectedCategory} onToast={pushToast} />
        )}

        {activeSection === 'settings' && (
          <SettingsPage
            user={user}
            activeRole={activeRole}
            orgId={activeOrgId}
            onRoleSimulated={setActiveRole}
            onUserUpdated={setUser}
            onToast={pushToast}
          />
        )}
      </SidebarLayout>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
