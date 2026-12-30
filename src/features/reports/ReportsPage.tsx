import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useData } from '../../context/DataContext.tsx';
import {
  computeAgentAchievement,
  computeDOPerformance,
  sortByNewest,
} from '../../utils/analytics.ts';
import {
  downloadCSV,
  formatINR,
  formatISTDateTime,
  formatMonthLabel,
  getISTMonthKey,
  getRecentISTMonths,
} from '../../utils/ist.ts';
import { SectionHeader, btnSecondaryCls } from '../../components/UI.tsx';

export const ReportsPage: React.FC = () => {
  const { effectiveScope } = useAuth();
  const { dos, agents, leads, visits, meetings, targets, auditLogs, notify } = useData();
  const [monthKey, setMonthKey] = useState(getISTMonthKey());
  const months = useMemo(() => getRecentISTMonths(6), []);

  const rankings = useMemo(() => {
    return agents
      .map((a) =>
        computeAgentAchievement({
          agent: a,
          monthKey,
          target: targets.find((t) => t.agentId === a.id && t.monthKey === monthKey),
          leads,
          visits,
          meetings,
        })
      )
      .sort((a, b) => b.premiumActual - a.premiumActual || b.policiesActual - a.policiesActual);
  }, [agents, targets, monthKey, leads, visits, meetings]);

  const doPerf = useMemo(
    () => computeDOPerformance({ dos, agents, leads, monthKey }),
    [dos, agents, leads, monthKey]
  );

  const logs = useMemo(() => sortByNewest(auditLogs), [auditLogs]);

  const exportRankings = () => {
    downloadCSV(
      `leadtrack-performance-${monthKey}.csv`,
      [
        'Rank',
        'Agent',
        'Leads Actual',
        'Leads Target',
        'Meetings Actual',
        'Meetings Target',
        'Policies Actual',
        'Policies Target',
        'Policy %',
        'Actual Premium (INR)',
        'Premium Target (INR)',
        'Premium %',
      ],
      rankings.map((r, i) => [
        i + 1,
        r.agentName,
        r.leadsActual,
        r.leadsTarget,
        r.meetingsActual,
        r.meetingsTarget,
        r.policiesActual,
        r.policiesTarget,
        r.policiesPercent,
        r.premiumActual,
        r.premiumTarget,
        r.premiumPercent,
      ])
    );
    notify('Exported performance report CSV.', 'success');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Reports & Audit Logs"
        subtitle={`${formatMonthLabel(monthKey)} · Asia/Kolkata (IST)`}
        action={
          <>
            <select
              aria-label="Report month"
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
            <button onClick={exportRankings} className={btnSecondaryCls}>
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          </>
        }
      />

      {/* Premium Comparison Chart */}
      <section className="surface-card rounded-xl p-5">
        <h2 className="text-base font-semibold text-slate-50">Agent Actual Premium vs Target</h2>
        <p className="text-xs text-slate-400 mt-0.5 mb-4">
          Strictly compares issued policy actual annual premium against monthly target
        </p>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rankings} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
              <defs>
                <linearGradient id="issuedBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#34D399" />
                  <stop offset="100%" stopColor="#059669" />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
              <XAxis
                dataKey="agentName"
                tick={{ fontSize: 11, fill: '#94A3B8' }}
                axisLine={{ stroke: '#334155' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#94A3B8' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(148, 163, 184, 0.06)' }}
                formatter={(v) => formatINR(Number(v) || 0)}
                contentStyle={{
                  fontSize: '12px',
                  borderRadius: '8px',
                  backgroundColor: '#0B1120',
                  border: '1px solid #334155',
                  color: '#F1F5F9',
                }}
                labelStyle={{ color: '#F8FAFC', fontWeight: 600 }}
              />
              <Bar dataKey="premiumTarget" name="Target" fill="#334155" radius={[4, 4, 0, 0]} />
              <Bar dataKey="premiumActual" name="Actual Issued" fill="url(#issuedBarGrad)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {effectiveScope.role === 'master_admin' && (
        <section className="surface-card rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800/80">
            <h2 className="text-base font-semibold text-slate-50">DO Team Comparison</h2>
          </div>
          <div className="overflow-x-auto table-scroll">
            <table className="w-full text-sm">
              <thead className="bg-[#0b1120] text-xs font-medium text-slate-400 border-b border-slate-800/80">
                <tr>
                  <th className="text-left px-5 py-3">Development Officer</th>
                  <th className="text-right px-4 py-3">Total Leads</th>
                  <th className="text-right px-4 py-3">Issued</th>
                  <th className="text-right px-4 py-3">Conversion</th>
                  <th className="text-right px-5 py-3">Actual Premium</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {doPerf.map((d) => (
                  <tr key={d.doId} className="hover:bg-slate-800/35 transition-colors">
                    <td className="px-5 py-3 font-medium text-slate-100">{d.name} · {d.code}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">{d.totalLeads}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-400">{d.policiesIssued}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">{d.conversionRate}%</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums font-medium text-slate-50">{formatINR(d.actualPremium)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Immutable Audit Logs */}
      <section className="surface-card rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800/80">
          <h2 className="text-base font-semibold text-slate-50">Audit Logs ({logs.length})</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Immutable record of account changes, target updates, and lead reassignments
          </p>
        </div>
        <div className="divide-y divide-slate-800/70 max-h-96 overflow-y-auto">
          {logs.length === 0 ? (
            <p className="px-5 py-6 text-xs text-slate-400 text-center">No audit entries yet.</p>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                <div className="text-xs text-slate-200">{log.summary}</div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                  {log.actorName} · {formatISTDateTime(log.createdAt)}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
