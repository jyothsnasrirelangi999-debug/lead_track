import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { DataProvider } from './context/DataContext.tsx';
import { AppLayout } from './layouts/AppLayout.tsx';
import { LoginPage } from './features/auth/LoginPage.tsx';
import { DashboardPage } from './features/dashboard/DashboardPage.tsx';
import { LeadsPage } from './features/leads/LeadsPage.tsx';
import { LeadDetailPage } from './features/leads/LeadDetailPage.tsx';
import { StaleLeadsPage } from './features/leads/StaleLeadsPage.tsx';
import { MeetingsPage } from './features/meetings/MeetingsPage.tsx';
import { TargetsPage } from './features/targets/TargetsPage.tsx';
import { TeamPage } from './features/agents/TeamPage.tsx';
import { ReportsPage } from './features/reports/ReportsPage.tsx';
import { SettingsPage } from './features/settings/SettingsPage.tsx';
import type { UserRole } from './types/index.ts';

const RoleGuard: React.FC<{ allow: UserRole[]; children: React.ReactNode }> = ({
  allow,
  children,
}) => {
  const { effectiveScope } = useAuth();
  if (!allow.includes(effectiveScope.role)) {
    return (
      <div className="max-w-md mx-auto mt-16 surface-card border-rose-500/30 rounded-xl p-8 text-center">
        <h1 className="text-lg font-semibold text-slate-100">Access Denied</h1>
        <p className="text-sm text-slate-400 mt-2">
          Your role does not have permission to access this administrative page.
        </p>
      </div>
    );
  }
  return <>{children}</>;
};

const AppRoutes: React.FC = () => {
  const { authReady, profile } = useAuth();

  if (!authReady) {
    return (
      <div className="min-h-screen app-canvas flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center shadow-lg shadow-blue-950/60">
            <span className="text-xs font-bold tracking-tight text-white">LT</span>
          </div>
          <div className="text-sm font-medium text-slate-400">Loading LeadTrack...</div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <DataProvider>
      <Routes>
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="leads" element={<LeadsPage />} />
          <Route path="leads/:leadId" element={<LeadDetailPage />} />
          <Route path="stale-leads" element={<StaleLeadsPage />} />
          <Route path="meetings" element={<MeetingsPage />} />
          <Route path="targets" element={<TargetsPage />} />
          <Route
            path="team"
            element={
              <RoleGuard allow={['master_admin', 'do']}>
                <TeamPage />
              </RoleGuard>
            }
          />
          <Route
            path="reports"
            element={
              <RoleGuard allow={['master_admin', 'do']}>
                <ReportsPage />
              </RoleGuard>
            }
          />
          <Route
            path="settings"
            element={
              <RoleGuard allow={['master_admin']}>
                <SettingsPage />
              </RoleGuard>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </DataProvider>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
