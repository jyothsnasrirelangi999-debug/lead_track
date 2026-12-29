import React, { useMemo, useState } from 'react';
import { Pencil } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useData } from '../../context/DataContext.tsx';
import { parseFriendlyError } from '../../lib/firebase.ts';
import { upsertMonthlyTarget } from '../../services/leadTrackService.ts';
import { computeAgentAchievement } from '../../utils/analytics.ts';
import {
  formatINR,
  formatMonthLabel,
  getISTMonthKey,
  getRecentISTMonths,
} from '../../utils/ist.ts';
import type { Agent } from '../../types/index.ts';
import {
  EmptyState,
  LoadingSkeleton,
  Modal,
  ProgressBar,
  SectionHeader,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
  labelCls,
} from '../../components/UI.tsx';

export const TargetsPage: React.FC = () => {
  const { profile, effectiveScope } = useAuth();
  const { loading, agents, leads, visits, meetings, targets, notify, refresh } = useData();

  const [monthKey, setMonthKey] = useState(getISTMonthKey());
  const months = useMemo(() => getRecentISTMonths(6), []);
  const canEdit = effectiveScope.role === 'master_admin' || effectiveScope.role === 'do';

  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);
  const [leadsTarget, setLeadsTarget] = useState('10');
  const [meetingsTarget, setMeetingsTarget] = useState('6');
  const [policiesTarget, setPoliciesTarget] = useState('4');
  const [premiumTarget, setPremiumTarget] = useState('200000');
  const [saving, setSaving] = useState(false);

  const achievements = useMemo(() => {
    return agents.map((agent) => {
      const target = targets.find((t) => t.agentId === agent.id && t.monthKey === monthKey);
      return {
        agent,
        ach: computeAgentAchievement({
          agent,
          monthKey,
          target,
          leads,
          visits,
          meetings,
        }),
      };
    });
  }, [agents, targets, monthKey, leads, visits, meetings]);

  const openEdit = (agent: Agent) => {
    const existing = targets.find((t) => t.agentId === agent.id && t.monthKey === monthKey);
    setLeadsTarget(String(existing?.leadsTarget ?? 10));
    setMeetingsTarget(String(existing?.meetingsTarget ?? 6));
    setPoliciesTarget(String(existing?.policiesTarget ?? 4));
    setPremiumTarget(String(existing?.premiumTarget ?? 200000));
    setEditingAgent(agent);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !editingAgent) return;
    setSaving(true);
    try {
      await upsertMonthlyTarget({
        agent: editingAgent,
        monthKey,
        leadsTarget: Number(leadsTarget),
        meetingsTarget: Number(meetingsTarget),
        policiesTarget: Number(policiesTarget),
        premiumTarget: Number(premiumTarget),
        actor: profile,
      });
      notify(`Updated ${formatMonthLabel(monthKey)} targets for ${editingAgent.name}.`, 'success');
      setEditingAgent(null);
      await refresh();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <SectionHeader
        title="Monthly Targets"
        subtitle={`${formatMonthLabel(monthKey)} · Asia/Kolkata (IST) · Premium counts actual annual premium of issued policies only.`}
        action={
          <select
            aria-label="Select reporting month"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
            className="rounded-lg border border-slate-700/80 bg-[#0f172a] px-3 py-2 text-xs font-medium text-slate-200 min-h-[40px] focus:border-blue-500 focus:outline-none"
          >
            {months.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label} (IST)
              </option>
            ))}
          </select>
        }
      />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : achievements.length === 0 ? (
        <EmptyState
          title="No agents available"
          description="Add agents to your team to set and monitor monthly IST targets."
        />
      ) : (
        <div className="space-y-4">
          {achievements.map(({ agent, ach }) => {
            const rows = [
              { label: 'Leads Added', target: ach.leadsTarget, actual: ach.leadsActual, pct: ach.leadsPercent, fmt: (v: number) => String(v) },
              { label: 'Meetings Held', target: ach.meetingsTarget, actual: ach.meetingsActual, pct: ach.meetingsPercent, fmt: (v: number) => String(v) },
              { label: 'Policies Issued', target: ach.policiesTarget, actual: ach.policiesActual, pct: ach.policiesPercent, fmt: (v: number) => String(v) },
              { label: 'Actual Premium', target: ach.premiumTarget, actual: ach.premiumActual, pct: ach.premiumPercent, fmt: formatINR },
            ];
            return (
              <div key={agent.id} className="surface-card rounded-xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-50">
                      {agent.name}{' '}
                      <span className="text-xs font-normal text-slate-400">
                        · {agent.code} {!agent.isActive ? '· Deactivated' : ''}
                      </span>
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">{agent.doName || agent.doId}</p>
                  </div>
                  {canEdit && (
                    <button onClick={() => openEdit(agent)} className={btnSecondaryCls}>
                      <Pencil className="w-3.5 h-3.5" />
                      Set Target
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {rows.map((r) => {
                    const remaining = Math.max(0, r.target - r.actual);
                    return (
                      <div key={r.label} className="space-y-2">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs font-medium text-slate-400">{r.label}</span>
                          <span className="text-xs font-semibold font-mono tabular-nums text-slate-100">
                            {r.pct}%
                          </span>
                        </div>
                        <ProgressBar percent={r.pct} />
                        <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-300">
                          <span>Act: {r.fmt(r.actual)}</span>
                          <span>Tgt: {r.fmt(r.target)}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                          Remaining: {r.fmt(remaining)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(editingAgent)}
        onClose={() => setEditingAgent(null)}
        title={`Set Monthly Target — ${editingAgent?.name || ''}`}
        subtitle={`${formatMonthLabel(monthKey)} (IST)`}
        width="sm"
      >
        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label className={labelCls}>Leads Added Target</label>
            <input type="number" min={0} required value={leadsTarget} onChange={(e) => setLeadsTarget(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
          </div>
          <div>
            <label className={labelCls}>Meetings Held Target (Visits + Completed DO Mtgs)</label>
            <input type="number" min={0} required value={meetingsTarget} onChange={(e) => setMeetingsTarget(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
          </div>
          <div>
            <label className={labelCls}>Policies Issued Target</label>
            <input type="number" min={0} required value={policiesTarget} onChange={(e) => setPoliciesTarget(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
          </div>
          <div>
            <label className={labelCls}>Actual Annual Premium Target (INR)</label>
            <input type="number" min={0} step={1000} required value={premiumTarget} onChange={(e) => setPremiumTarget(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditingAgent(null)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : 'Save Target'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
