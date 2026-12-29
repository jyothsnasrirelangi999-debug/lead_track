import React, { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  Eye,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Target,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useData } from '../context/DataContext.tsx';
import { PWAInstallButton, SyncStatusBar } from '../components/PWAInstallButton.tsx';
import { Modal, ToastStack, btnDangerCls, btnSecondaryCls } from '../components/UI.tsx';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: ('master_admin' | 'do' | 'agent')[];
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, roles: ['master_admin', 'do', 'agent'] },
  { to: '/leads', label: 'Leads', icon: UserCheck, roles: ['master_admin', 'do', 'agent'] },
  { to: '/stale-leads', label: 'Stale Leads', icon: AlertTriangle, roles: ['master_admin', 'do', 'agent'] },
  { to: '/meetings', label: 'Meetings', icon: CalendarClock, roles: ['master_admin', 'do', 'agent'] },
  { to: '/targets', label: 'Targets', icon: Target, roles: ['master_admin', 'do', 'agent'] },
  { to: '/team', label: 'Team', icon: Users, roles: ['master_admin', 'do'] },
  { to: '/reports', label: 'Reports', icon: BarChart3, roles: ['master_admin', 'do'] },
  { to: '/settings', label: 'Settings', icon: Settings, roles: ['master_admin'] },
];

export const AppLayout: React.FC = () => {
  const { profile, effectiveScope, setPreviewScope, pendingOfflineCount, logout } = useAuth();
  const { dos, allAgentsUnscoped, toasts, dismissToast } = useData();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const location = useLocation();

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(effectiveScope.role));
  const mobileBottomNav = visibleNav.slice(0, 4);

  const handleLogoutClick = () => {
    if (pendingOfflineCount > 0) {
      setLogoutModalOpen(true);
    } else {
      logout(true);
    }
  };

  const handlePreviewChange = (value: string) => {
    if (value === 'master_admin') {
      setPreviewScope(null);
      return;
    }
    if (value.startsWith('do:')) {
      const doId = value.slice(3);
      const found = dos.find((d) => d.id === doId);
      setPreviewScope({
        role: 'do',
        doId,
        isPreviewing: true,
        label: found ? `${found.name} (${found.code})` : doId,
      });
      return;
    }
    if (value.startsWith('agent:')) {
      const agentId = value.slice(6);
      const found = allAgentsUnscoped.find((a) => a.id === agentId);
      if (found) {
        setPreviewScope({
          role: 'agent',
          doId: found.doId,
          agentId: found.id,
          isPreviewing: true,
          label: `${found.name} (${found.code})`,
        });
      }
    }
  };

  const previewValue = !effectiveScope.isPreviewing
    ? 'master_admin'
    : effectiveScope.role === 'do'
      ? `do:${effectiveScope.doId}`
      : `agent:${effectiveScope.agentId}`;

  const roleBadgeLabel =
    effectiveScope.role === 'master_admin'
      ? 'Master Admin'
      : effectiveScope.role === 'do'
        ? 'Development Officer'
        : 'Agent';

  return (
    <div className="min-h-screen app-canvas text-slate-100 flex flex-col lg:flex-row">
      <ToastStack items={toasts} onDismiss={dismissToast} />

      {/* Mobile Drawer Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#020617]/75 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Desktop & Mobile Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-[#0b1120] border-r border-slate-800/80 text-slate-100 flex flex-col shrink-0 transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-14 px-5 flex items-center justify-between border-b border-slate-800/80 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-md bg-gradient-to-br from-blue-500 to-blue-700 shadow-sm shadow-blue-950 flex items-center justify-center shrink-0">
              <span className="text-xs font-bold tracking-tight text-white">LT</span>
            </div>
            <span className="text-base font-semibold tracking-tight text-slate-50 whitespace-nowrap">
              LeadTrack
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active =
              item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap border ${
                  active
                    ? 'bg-blue-500/12 text-white border-blue-500/25'
                    : 'border-transparent text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-400' : 'text-slate-500'}`} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        {/* Master Admin Perspective Preview Switcher */}
        {profile?.role === 'master_admin' && (dos.length > 0 || allAgentsUnscoped.length > 0) && (
          <div className="px-3 py-3 border-t border-slate-800/80">
            <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400 mb-1.5 px-1">
              <Eye className="w-3 h-3" />
              View Perspective
            </label>
            <select
              value={previewValue}
              onChange={(e) => handlePreviewChange(e.target.value)}
              className="w-full rounded-lg bg-[#0f172a] border border-slate-700/80 text-xs text-slate-100 px-2.5 py-2 focus:outline-none focus:border-blue-500"
            >
              <option value="master_admin">Master Admin (All Data)</option>
              {dos.length > 0 && (
                <optgroup label="Development Officers">
                  {dos.map((d) => (
                    <option key={d.id} value={`do:${d.id}`}>
                      {d.code} · {d.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {allAgentsUnscoped.length > 0 && (
                <optgroup label="Agents">
                  {allAgentsUnscoped.map((a) => (
                    <option key={a.id} value={`agent:${a.id}`}>
                      {a.code} · {a.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        )}

        {/* User Footer */}
        <div className="p-3 border-t border-slate-800/80 shrink-0">
          <div className="px-2 py-1.5 mb-2">
            <div className="text-sm font-medium text-slate-100 truncate">{profile?.fullName}</div>
            <div className="text-xs text-slate-400 truncate">{roleBadgeLabel}</div>
          </div>
          <button
            type="button"
            onClick={handleLogoutClick}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition-colors"
          >
            <LogOut className="w-4 h-4 text-slate-500" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Top Bar */}
        <header className="sticky top-0 z-30 h-14 bg-[#0b1120]/85 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden min-h-[40px] min-w-[40px] -ml-2 flex items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-slate-300 truncate">
              {effectiveScope.isPreviewing ? (
                <span>
                  Previewing <strong className="text-slate-50">{effectiveScope.label}</strong>
                </span>
              ) : (
                <span className="whitespace-nowrap">{roleBadgeLabel} Workspace</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {effectiveScope.isPreviewing && (
              <button
                type="button"
                onClick={() => setPreviewScope(null)}
                className="px-2.5 py-1.5 rounded-lg border border-blue-500/35 bg-blue-500/15 text-xs font-medium text-blue-300 hover:bg-blue-500/25 whitespace-nowrap"
              >
                Exit Preview
              </button>
            )}
            <PWAInstallButton compact />
          </div>
        </header>

        <SyncStatusBar />

        <main className="flex-1 p-4 sm:p-6 pb-20 lg:pb-8 max-w-[1440px] w-full mx-auto min-w-0">
          <Outlet />
        </main>

        {/* Compact Mobile Bottom Navigation Bar */}
        <nav
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#0b1120]/92 backdrop-blur-md border-t border-slate-800/80 grid grid-cols-4 h-14"
          aria-label="Mobile navigation"
        >
          {mobileBottomNav.map((item) => {
            const Icon = item.icon;
            const active =
              item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  active ? 'text-blue-400' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate max-w-full px-1">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      {/* Unsynced Offline Leads Logout Warning (TC26) */}
      <Modal
        open={logoutModalOpen}
        onClose={() => setLogoutModalOpen(false)}
        title="Unsynced offline leads found"
        subtitle="Signing out will clear cached lead data on this device."
        width="sm"
      >
        <p className="text-sm text-slate-300 leading-relaxed">
          You have <strong className="font-mono tabular-nums text-slate-50">{pendingOfflineCount}</strong> lead
          {pendingOfflineCount > 1 ? 's' : ''} saved offline that have not synced yet. Signing out
          and wiping device storage will discard unsynced records.
        </p>
        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 mt-5">
          <button
            type="button"
            onClick={() => setLogoutModalOpen(false)}
            className={btnSecondaryCls}
          >
            Cancel &amp; Sync Later
          </button>
          <button
            type="button"
            onClick={() => {
              setLogoutModalOpen(false);
              logout(true);
            }}
            className={btnDangerCls}
          >
            Sign Out &amp; Clear Device Data
          </button>
        </div>
      </Modal>
    </div>
  );
};
