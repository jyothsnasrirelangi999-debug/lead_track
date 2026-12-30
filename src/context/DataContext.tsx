import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  getPendingOfflineLeads,
  removeOfflineLead,
  saveCacheSnapshot,
  updateOfflineLeadStatus,
} from '../lib/offlineQueue.ts';
import { parseFriendlyError } from '../lib/firebase.ts';
import {
  fetchWorkspaceData,
  syncOfflineDraft,
  type OrgSnapshot,
} from '../services/leadTrackService.ts';
import type {
  Agent,
  AgentVisit,
  AuditLog,
  DevelopmentOfficer,
  FollowUp,
  Lead,
  LeadSource,
  LeadStage,
  MeetingRequest,
  MonthlyTarget,
  OfflineLeadDraft,
  Product,
} from '../types/index.ts';
import { useOnlineStatus } from '../hooks/usePWAInstall.ts';
import { useAuth } from './AuthContext.tsx';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface DataContextValue {
  loading: boolean;
  error: string;
  isOnline: boolean;
  isSyncing: boolean;
  isSeeded: boolean;
  // Scoped datasets matching effective role / preview perspective
  dos: DevelopmentOfficer[];
  agents: Agent[];
  allAgentsUnscoped: Agent[];
  leads: Lead[];
  stages: LeadStage[];
  products: Product[];
  sources: LeadSource[];
  visits: AgentVisit[];
  followUps: FollowUp[];
  meetings: MeetingRequest[];
  targets: MonthlyTarget[];
  auditLogs: AuditLog[];
  pendingDrafts: OfflineLeadDraft[];
  toasts: ToastItem[];
  notify: (message: string, type?: ToastItem['type']) => void;
  dismissToast: (id: string) => void;
  refresh: () => Promise<void>;
  syncNow: () => Promise<void>;
}

const DataContext = createContext<DataContextValue | null>(null);

const EMPTY_ORG: OrgSnapshot = {
  dos: [],
  agents: [],
  leads: [],
  stages: [],
  products: [],
  sources: [],
  visits: [],
  followUps: [],
  meetings: [],
  targets: [],
  auditLogs: [],
  isSeeded: false,
};

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { profile, effectiveScope, setPendingOfflineCount } = useAuth();
  const isOnline = useOnlineStatus();
  const [raw, setRaw] = useState<OrgSnapshot>(EMPTY_ORG);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pendingDrafts, setPendingDrafts] = useState<OfflineLeadDraft[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const syncingRef = useRef(false);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((message: string, type: ToastItem['type'] = 'success') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const loadPending = useCallback(async () => {
    const items = await getPendingOfflineLeads();
    setPendingDrafts(items);
    setPendingOfflineCount(items.length);
  }, [setPendingOfflineCount]);

  const refresh = useCallback(async () => {
    if (!profile) {
      setRaw(EMPTY_ORG);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await fetchWorkspaceData(profile);
      setRaw(data);
      // Save sanitized offline read snapshot in IndexedDB (cleared automatically on logout)
      await saveCacheSnapshot('workspace_leads', data.leads);
    } catch (err) {
      setError(parseFriendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    if (profile) {
      refresh();
      loadPending();
    } else {
      setRaw(EMPTY_ORG);
      setPendingDrafts([]);
    }
  }, [profile, refresh, loadPending]);

  const syncNow = useCallback(async () => {
    if (!profile || !isOnline || syncingRef.current) return;
    const queue = await getPendingOfflineLeads();
    if (queue.length === 0) return;

    const firstStage = [...raw.stages]
      .filter((s) => s.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder)[0];
    if (!firstStage) return;

    syncingRef.current = true;
    setIsSyncing(true);
    let syncedCount = 0;
    let duplicateCount = 0;
    let failedCount = 0;

    try {
      for (const draft of queue) {
        await updateOfflineLeadStatus(draft.idempotencyKey, 'syncing');
        try {
          await syncOfflineDraft(draft, firstStage, profile);
          await removeOfflineLead(draft.idempotencyKey);
          syncedCount += 1;
        } catch (err) {
          const msg = parseFriendlyError(err);
          if (err instanceof Error && err.message.includes('DUPLICATE_MOBILE_TEAM')) {
            await updateOfflineLeadStatus(draft.idempotencyKey, 'error', 'Duplicate mobile number in DO team');
            duplicateCount += 1;
          } else {
            await updateOfflineLeadStatus(draft.idempotencyKey, 'error', msg);
            failedCount += 1;
          }
        }
      }

      await loadPending();
      if (syncedCount > 0) {
        notify(`Synced ${syncedCount} offline lead${syncedCount > 1 ? 's' : ''}.`, 'success');
        await refresh();
      }
      if (duplicateCount > 0) {
        notify(`${duplicateCount} offline lead(s) blocked due to duplicate mobile in team.`, 'error');
      } else if (failedCount > 0) {
        notify(`${failedCount} offline lead(s) failed to sync and remain queued.`, 'error');
      }
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
    }
  }, [profile, isOnline, raw.stages, loadPending, notify, refresh]);

  // Automatic synchronization when connectivity returns (TC25)
  const hasPendingDrafts = pendingDrafts.some((d) => d.syncStatus === 'pending');
  useEffect(() => {
    if (isOnline && profile && raw.stages.length > 0 && hasPendingDrafts) {
      syncNow();
    }
  }, [isOnline, profile, raw.stages.length, hasPendingDrafts, syncNow]);

  // Apply role-based / preview scoping cleanly on derived views
  const scoped = useMemo(() => {
    const { role, doId, agentId } = effectiveScope;
    if (role === 'master_admin') {
      return {
        dos: raw.dos,
        agents: raw.agents,
        leads: raw.leads,
        visits: raw.visits,
        followUps: raw.followUps,
        meetings: raw.meetings,
        targets: raw.targets,
        auditLogs: raw.auditLogs,
      };
    }
    if (role === 'do' && doId) {
      return {
        dos: raw.dos.filter((d) => d.id === doId),
        agents: raw.agents.filter((a) => a.doId === doId),
        leads: raw.leads.filter((l) => l.doId === doId),
        visits: raw.visits.filter((v) => v.doId === doId),
        followUps: raw.followUps.filter((f) => f.doId === doId),
        meetings: raw.meetings.filter((m) => m.doId === doId && m.recipientRole === 'do'),
        targets: raw.targets.filter((t) => t.doId === doId),
        auditLogs: raw.auditLogs.filter((a) => a.doId === doId),
      };
    }
    if (role === 'agent' && agentId) {
      return {
        dos: raw.dos.filter((d) => d.id === doId),
        agents: raw.agents.filter((a) => a.id === agentId),
        leads: raw.leads.filter((l) => l.assignedAgentId === agentId),
        visits: raw.visits.filter((v) => v.agentId === agentId),
        followUps: raw.followUps.filter((f) => f.agentId === agentId),
        meetings: raw.meetings.filter((m) => m.agentId === agentId),
        targets: raw.targets.filter((t) => t.agentId === agentId),
        auditLogs: [],
      };
    }
    return {
      dos: [],
      agents: [],
      leads: [],
      visits: [],
      followUps: [],
      meetings: [],
      targets: [],
      auditLogs: [],
    };
  }, [raw, effectiveScope]);

  return (
    <DataContext.Provider
      value={{
        loading,
        error,
        isOnline,
        isSyncing,
        isSeeded: raw.isSeeded,
        dos: scoped.dos,
        agents: scoped.agents,
        allAgentsUnscoped: raw.agents,
        leads: scoped.leads,
        stages: raw.stages,
        products: raw.products,
        sources: raw.sources,
        visits: scoped.visits,
        followUps: scoped.followUps,
        meetings: scoped.meetings,
        targets: scoped.targets,
        auditLogs: scoped.auditLogs,
        pendingDrafts,
        toasts,
        notify,
        dismissToast,
        refresh,
        syncNow,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
