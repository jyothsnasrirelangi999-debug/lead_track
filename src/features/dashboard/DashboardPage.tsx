import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Database, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useData } from '../../context/DataContext.tsx';
import { seedLeadTrackSampleData } from '../../services/seedService.ts';
import { parseFriendlyError } from '../../lib/firebase.ts';
import {
  computeAgentAchievement,
  computeAggregateKPIs,
  computeConversionFunnel,
  computeDOPerformance,
  computeStageDistribution,
} from '../../utils/analytics.ts';
import {
  formatINR,
  formatISTDate,
  formatMonthLabel,
  getISTDateString,
  getISTMonthKey,
  getRecentISTMonths,
} from '../../utils/ist.ts';
import {
  EmptyState,
  LoadingSkeleton,
  MetricCard,
  ProgressBar,
  SectionHeader,
  StatusText,
  btnBlueCls,
  btnPrimaryCls,
  btnSecondaryCls,
} from '../../components/UI.tsx';
import { LeadFormModal } from '../leads/LeadFormModal.tsx';

export const DashboardPage: React.FC = () => {
  const { profile, effectiveScope } = useAuth();
  const {
    loading,
    error,
    isSeeded,
    dos,
    agents,
    leads,
    stages,
    visits,
    followUps,
    meetings,
    targets,
    refresh,
    notify,
  } = useData();
  const navigate = useNavigate();

  const [monthKey, setMonthKey] = useState(getISTMonthKey());
  const [addLeadOpen, setAddLeadOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const months = useMemo(() => getRecentISTMonths(6), []);

  const kpis = useMemo(() => computeAggregateKPIs(leads), [leads]);
  const stageDist = useMemo(() => computeStageDistribution(leads, stages), [leads, stages]);
  const funnel = useMemo(() => computeConversionFunnel(leads, stages), [leads, stages]);
  const doPerf = useMemo(
    () => computeDOPerformance({ dos, agents, leads }),
    [dos, agents, leads]
  );

  const agentAchievements = useMemo(() => {
    return agents.map((agent) => {
      const target = targets.find((t) => t.agentId === agent.id && t.monthKey === monthKey);
      return computeAgentAchievement({
        agent,
        monthKey,
        target,
        leads,
        visits,
        meetings,
      });
    });
  }, [agents, targets, monthKey, leads, visits, meetings]);

  const rankedAgents = useMemo(
    () =>
      [...agentAchievements].sort(
        (a, b) => b.premiumActual - a.premiumActual || b.policiesActual - a.policiesActual
      ),
    [agentAchievements]
  );

  const pendingMeetings = meetings.filter((m) => m.status === 'pending');
  const todayIST = getISTDateString();
  const upcomingFollowUps = followUps
    .filter((f) => f.status === 'pending' && f.scheduledDate >= todayIST)
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
    .slice(0, 6);

  const monthTotals = useMemo(() => {
    return agentAchievements.reduce(
      (acc, item) => ({
        leadsTarget: acc.leadsTarget + item.leadsTarget,
        leadsActual: acc.leadsActual + item.leadsActual,
        meetingsTarget: acc.meetingsTarget + item.meetingsTarget,
        meetingsActual: acc.meetingsActual + item.meetingsActual,
        policiesTarget: acc.policiesTarget + item.policiesTarget,
        policiesActual: acc.policiesActual + item.policiesActual,
        premiumTarget: acc.premiumTarget + item.premiumTarget,
        premiumActual: acc.premiumActual + item.premiumActual,
      }),
      {
        leadsTarget: 0,
        leadsActual: 0,
        meetingsTarget: 0,
        meetingsActual: 0,
        policiesTarget: 0,
        policiesActual: 0,
        premiumTarget: 0,
        premiumActual: 0,
      }
    );
  }, [agentAchievements]);

  const handleSeed = async () => {
    if (!profile) return;
    setSeeding(true);
    try {
      await seedLeadTrackSampleData(profile);
      notify('Sample organization data created successfully.', 'success');
      await refresh();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    } finally {
      setSeeding(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 surface-card rounded-xl animate-pulse" />
          ))}
        </div>
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (error) {
    return (
      <EmptyState
        title="Unable to load dashboard"
        description={error}
        action={
          <button onClick={refresh} className={btnPrimaryCls}>
            Retry
          </button>
        }
      />
    );
  }

  // First-run Master Admin database seed option (explicit user click only)
  if (effectiveScope.role === 'master_admin' && !isSeeded && stages.length === 0) {
    return (
      <div>
        <SectionHeader
          title="Welcome to LeadTrack"
          subtitle="Initialize your workspace with default lead stages, products, sources, and sample fictional teams."
        />
        <div className="surface-card rounded-xl p-8 max-w-2xl">
          <div className="w-10 h-10 rounded-lg bg-blue-500/15 border border-blue-500/25 text-blue-400 flex items-center justify-center mb-4">
            <Database className="w-5 h-5" />
          </div>
          <h2 className="text-base font-semibold text-slate-50">Set up LeadTrack organization data</h2>
          <p className="text-sm text-slate-400 mt-2 leading-relaxed">
            This one-time action creates the 8 ordered pipeline stages (New through Policy Issued
            and Lost), 5 insurance products, 5 lead sources, 2 Development Officers (DO-A and
            DO-B), 3 agents (A1, A2, B1), 14 fictional leads including stale and issued cases,
            visits, follow-ups, meeting requests, and monthly IST targets.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button onClick={handleSeed} disabled={seeding} className={btnBlueCls}>
              <Database className="w-4 h-4" />
              {seeding ? 'Initializing data...' : 'Initialize Sample Data'}
            </button>
            <button onClick={() => navigate('/settings')} className={btnSecondaryCls}>
              Configure Manually
            </button>
          </div>
        </div>
      </div>
    );
  }

  const monthSelect = (
    <select
      aria-label="Reporting month (IST)"
      value={monthKey}
      onChange={(e) => setMonthKey(e.target.value)}
      className="rounded-lg border border-slate-700/80 bg-[#0f172a] px-3 py-2 text-xs font-medium text-slate-200 focus:border-blue-500 focus:outline-none min-h-[40px]"
    >
      {months.map((m) => (
        <option key={m.key} value={m.key}>
          {m.label} (IST)
        </option>
      ))}
    </select>
  );

  // =========================================================================
  // AGENT DASHBOARD
  // =========================================================================
  if (effectiveScope.role === 'agent') {
    const myAch = agentAchievements[0];
    return (
      <div>
        <SectionHeader
          title="Agent Dashboard"
          subtitle={`${formatMonthLabel(monthKey)} · Asia/Kolkata (IST)`}
          action={
            <>
              {monthSelect}
              <button onClick={() => setAddLeadOpen(true)} className={btnBlueCls}>
                <Plus className="w-4 h-4" />
                Add New Lead
              </button>
            </>
          }
        />

        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          <MetricCard
            label="My Total Leads"
            value={kpis.totalLeads}
            detail="Click to view all"
            onClick={() => navigate('/leads')}
          />
          <MetricCard
            label="New Leads"
            value={kpis.newCount}
            tone="blue"
            detail="Awaiting contact"
            onClick={() => navigate('/leads?stageName=New')}
          />
          <MetricCard
            label="Contacted Leads"
            value={kpis.contactedCount}
            detail="Initial outreach done"
            onClick={() => navigate('/leads?stageName=Contacted')}
          />
          <MetricCard
            label="Active Opportunities"
            value={kpis.openCount}
            detail={`Expected ${formatINR(kpis.expectedPipeline)}`}
            onClick={() => navigate('/leads?category=open')}
          />
          <MetricCard
            label="Policies Issued"
            value={kpis.policiesIssued}
            tone="green"
            detail={`Actual ${formatINR(kpis.actualPremium)}`}
            onClick={() => navigate('/leads?category=won')}
          />
          <MetricCard
            label="Lost Leads"
            value={kpis.lostCount}
            tone="red"
            detail="Closed lost"
            onClick={() => navigate('/leads?category=lost')}
          />
        </div>

        {/* Monthly Target Progress */}
        {myAch && (
          <section className="mt-6 surface-card rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-50">Monthly Targets vs Actual</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Premium achievement uses actual annual premium of issued policies only.
                </p>
              </div>
              <button
                onClick={() => navigate('/targets')}
                className="text-xs font-medium text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 whitespace-nowrap"
              >
                View Details <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {[
                { label: 'Leads Added', actual: myAch.leadsActual, target: myAch.leadsTarget, pct: myAch.leadsPercent, fmt: (v: number) => String(v) },
                { label: 'Meetings Held', actual: myAch.meetingsActual, target: myAch.meetingsTarget, pct: myAch.meetingsPercent, fmt: (v: number) => String(v) },
                { label: 'Policies Issued', actual: myAch.policiesActual, target: myAch.policiesTarget, pct: myAch.policiesPercent, fmt: (v: number) => String(v) },
                { label: 'Actual Premium', actual: myAch.premiumActual, target: myAch.premiumTarget, pct: myAch.premiumPercent, fmt: formatINR },
              ].map((m) => (
                <div key={m.label} className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-medium text-slate-400">{m.label}</span>
                    <span className="text-xs font-semibold font-mono tabular-nums text-slate-100">
                      {m.pct}%
                    </span>
                  </div>
                  <ProgressBar percent={m.pct} />
                  <div className="text-xs text-slate-400 font-mono tabular-nums">
                    {m.fmt(m.actual)} / {m.fmt(m.target)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
          {/* Upcoming Follow-ups */}
          <section className="surface-card rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-50">Upcoming Follow-ups</h2>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {upcomingFollowUps.length} pending
              </span>
            </div>
            {upcomingFollowUps.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">No upcoming follow-ups scheduled.</p>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {upcomingFollowUps.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => navigate(`/leads/${f.leadId}`)}
                    className="w-full text-left py-3 flex items-start justify-between gap-3 hover:bg-slate-800/45 -mx-2 px-2 rounded-lg transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-100 truncate">
                        {f.leadName || 'Customer'}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5 truncate">{f.purpose}</div>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-300 shrink-0">
                      {formatISTDate(f.scheduledDate)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Meeting Requests */}
          <section className="surface-card rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-50">My Meeting Requests</h2>
              <button
                onClick={() => navigate('/meetings')}
                className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
              >
                Manage All
              </button>
            </div>
            {meetings.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">No meeting requests submitted yet.</p>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {meetings.slice(0, 5).map((m) => (
                  <div key={m.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-100 truncate">{m.purpose}</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {m.recipientRole === 'do' ? 'Development Officer' : 'Master Admin'} ·{' '}
                        {formatISTDate(m.rescheduledDate || m.meetingDate)}{' '}
                        {m.rescheduledTime || m.meetingTime}
                      </div>
                    </div>
                    <StatusText
                      label={m.status.charAt(0).toUpperCase() + m.status.slice(1)}
                      tone={
                        m.status === 'completed' || m.status === 'accepted'
                          ? 'green'
                          : m.status === 'declined'
                            ? 'red'
                            : m.status === 'rescheduled'
                              ? 'amber'
                              : 'blue'
                      }
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <LeadFormModal open={addLeadOpen} onClose={() => setAddLeadOpen(false)} />
      </div>
    );
  }

  // =========================================================================
  // MASTER ADMIN & DEVELOPMENT OFFICER DASHBOARDS
  // =========================================================================
  const isAdmin = effectiveScope.role === 'master_admin';

  return (
    <div>
      <SectionHeader
        title={isAdmin ? 'Master Admin Dashboard' : 'Development Officer Dashboard'}
        subtitle={`${formatMonthLabel(monthKey)} · Asia/Kolkata (IST)`}
        action={
          <>
            {monthSelect}
            <button onClick={() => setAddLeadOpen(true)} className={btnBlueCls}>
              <Plus className="w-4 h-4" />
              Add Lead
            </button>
          </>
        }
      />

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {isAdmin && (
          <MetricCard
            label="Development Officers"
            value={`${dos.filter((d) => d.isActive).length} / ${dos.length}`}
            detail="Active / Total DOs"
            onClick={() => navigate('/team')}
          />
        )}
        <MetricCard
          label="Agents"
          value={`${agents.filter((a) => a.isActive).length} / ${agents.length}`}
          detail="Active / Total Agents"
          onClick={() => navigate('/team')}
        />
        <MetricCard
          label="Total Leads"
          value={kpis.totalLeads}
          detail={`${kpis.openCount} open · ${kpis.lostCount} lost`}
          onClick={() => navigate('/leads')}
        />
        <MetricCard
          label="Policies Issued"
          value={kpis.policiesIssued}
          tone="green"
          detail={`${kpis.conversionRate}% conversion rate`}
          onClick={() => navigate('/leads?category=won')}
        />
        <MetricCard
          label="Actual Premium"
          value={formatINR(kpis.actualPremium)}
          tone="green"
          detail="Issued policies only"
          onClick={() => navigate('/leads?category=won')}
        />
        <MetricCard
          label="Pending Meetings"
          value={pendingMeetings.length}
          tone={pendingMeetings.length > 0 ? 'blue' : 'default'}
          detail={`${meetings.filter((m) => m.status === 'completed').length} completed`}
          onClick={() => navigate('/meetings')}
        />
        <MetricCard
          label="Stale Leads (14d+)"
          value={kpis.staleCount}
          tone={kpis.staleCount > 0 ? 'amber' : 'default'}
          detail="Excludes issued & lost"
          onClick={() => navigate('/stale-leads')}
        />
        {!isAdmin && (
          <MetricCard
            label="Meetings Held"
            value={monthTotals.meetingsActual}
            detail="Visits + completed DO mtgs"
            onClick={() => navigate('/targets')}
          />
        )}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        <section className="surface-card rounded-xl p-5 min-w-0">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-50">Stage-wise Distribution</h2>
              <p className="text-xs text-slate-400 mt-0.5">Click any stage bar to inspect filtered leads</p>
            </div>
          </div>
          {stageDist.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">No pipeline stages configured.</p>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stageDist} margin={{ top: 8, right: 8, left: -16, bottom: 24 }}>
                  <defs>
                    <linearGradient id="stageBarGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#60A5FA" />
                      <stop offset="100%" stopColor="#2563EB" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#94A3B8' }}
                    axisLine={{ stroke: '#334155' }}
                    tickLine={false}
                    angle={-25}
                    textAnchor="end"
                    height={52}
                    interval={0}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#94A3B8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(59, 130, 246, 0.08)' }}
                    contentStyle={{
                      fontSize: '12px',
                      borderRadius: '8px',
                      backgroundColor: '#0B1120',
                      border: '1px solid #334155',
                      color: '#F1F5F9',
                    }}
                    labelStyle={{ color: '#F8FAFC', fontWeight: 600 }}
                    itemStyle={{ color: '#93C5FD' }}
                  />
                  <Bar
                    dataKey="count"
                    name="Leads"
                    fill="url(#stageBarGrad)"
                    radius={[4, 4, 0, 0]}
                    onClick={(entry) => {
                      const stageId = (entry as { payload?: { stageId?: string } })?.payload?.stageId;
                      if (stageId) {
                        navigate(`/leads?stageId=${encodeURIComponent(stageId)}`);
                      }
                    }}
                    className="cursor-pointer"
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Conversion Funnel */}
        <section className="surface-card rounded-xl p-5 min-w-0">
          <h2 className="text-base font-semibold text-slate-50">Conversion Funnel</h2>
          <p className="text-xs text-slate-400 mt-0.5 mb-4">
            Cumulative progression through active pipeline stages
          </p>
          {funnel.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">No active funnel data yet.</p>
          ) : (
            <div className="space-y-3">
              {funnel.map((step) => (
                <button
                  key={step.stageId}
                  type="button"
                  onClick={() => navigate(`/leads?stageId=${encodeURIComponent(step.stageId)}`)}
                  className="w-full text-left group"
                >
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-200 group-hover:text-blue-400 transition-colors">
                      {step.name}
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {step.reached} reached · {step.currentCount} current · {step.rate}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-blue-600 to-sky-400 group-hover:from-blue-500 group-hover:to-emerald-400 transition-colors rounded-full"
                      style={{ width: `${Math.max(step.rate, step.reached > 0 ? 4 : 0)}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* DO-wise Performance (Master Admin) */}
      {isAdmin && (
        <section className="mt-6 surface-card rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-50">DO-wise Performance</h2>
              <p className="text-xs text-slate-400 mt-0.5">Independent team lead totals and issued actual premium</p>
            </div>
          </div>
          <div className="overflow-x-auto table-scroll">
            <table className="w-full text-sm">
              <thead className="bg-[#0b1120] text-xs font-medium text-slate-400 border-b border-slate-800/80">
                <tr>
                  <th className="text-left px-5 py-3">Development Officer</th>
                  <th className="text-left px-4 py-3">Zone</th>
                  <th className="text-right px-4 py-3">Agents</th>
                  <th className="text-right px-4 py-3">Leads</th>
                  <th className="text-right px-4 py-3">Issued</th>
                  <th className="text-right px-4 py-3">Stale</th>
                  <th className="text-right px-5 py-3">Actual Premium</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {doPerf.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-6 text-center text-xs text-slate-400">
                      No Development Officers added yet.
                    </td>
                  </tr>
                ) : (
                  doPerf.map((row) => (
                    <tr
                      key={row.doId}
                      onClick={() => navigate(`/leads?doId=${encodeURIComponent(row.doId)}`)}
                      className="hover:bg-slate-800/45 cursor-pointer transition-colors"
                    >
                      <td className="px-5 py-3 font-medium text-slate-100">
                        {row.name}{' '}
                        <span className="text-xs font-normal text-slate-400">· {row.code}</span>
                      </td>
                      <td className="px-4 py-3 text-slate-300">{row.zone}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">
                        {row.activeAgents}/{row.totalAgents}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-100">
                        {row.totalLeads}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-400 font-medium">
                        {row.policiesIssued}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-400">
                        {row.staleCount}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-50 font-medium">
                        {formatINR(row.actualPremium)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Agent Rankings & Monthly Targets */}
      <section className="mt-6 surface-card rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-50">
              {isAdmin ? 'Agent Rankings & Targets' : 'Team Agent Performance'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Click any agent row to open their permitted lead records
            </p>
          </div>
          <button
            onClick={() => navigate('/targets')}
            className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
          >
            Manage Targets
          </button>
        </div>
        <div className="overflow-x-auto table-scroll">
          <table className="w-full text-sm">
            <thead className="bg-[#0b1120] text-xs font-medium text-slate-400 border-b border-slate-800/80">
              <tr>
                <th className="text-left px-5 py-3">Rank / Agent</th>
                <th className="text-right px-4 py-3">Leads</th>
                <th className="text-right px-4 py-3">Meetings</th>
                <th className="text-right px-4 py-3">Policies</th>
                <th className="text-right px-4 py-3">Actual Premium</th>
                <th className="text-right px-5 py-3">Premium %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {rankedAgents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-xs text-slate-400">
                    No agents assigned yet.
                  </td>
                </tr>
              ) : (
                rankedAgents.map((a, idx) => (
                  <tr
                    key={a.agentId}
                    onClick={() => navigate(`/leads?agentId=${encodeURIComponent(a.agentId)}`)}
                    className="hover:bg-slate-800/45 cursor-pointer transition-colors"
                  >
                    <td className="px-5 py-3 font-medium text-slate-100">
                      <span className="font-mono text-xs text-slate-500 mr-2">#{idx + 1}</span>
                      {a.agentName}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">
                      {a.leadsActual} / {a.leadsTarget}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">
                      {a.meetingsActual} / {a.meetingsTarget}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-100">
                      {a.policiesActual} / {a.policiesTarget}{' '}
                      <span className="text-xs text-slate-400">({a.policiesPercent}%)</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-400 font-medium">
                      {formatINR(a.premiumActual)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-50 font-semibold">
                      {a.premiumPercent}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <LeadFormModal open={addLeadOpen} onClose={() => setAddLeadOpen(false)} />
    </div>
  );
};
