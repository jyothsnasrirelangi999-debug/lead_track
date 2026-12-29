import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download } from 'lucide-react';
import { useData } from '../../context/DataContext.tsx';
import {
  downloadCSV,
  formatISTDate,
  getInactiveDays,
  isStaleLead,
  STALE_THRESHOLD_DAYS,
} from '../../utils/ist.ts';
import {
  EmptyState,
  LoadingSkeleton,
  SectionHeader,
  StatusText,
  btnSecondaryCls,
} from '../../components/UI.tsx';

export const StaleLeadsPage: React.FC = () => {
  const { loading, leads, notify } = useData();
  const navigate = useNavigate();

  const staleLeads = useMemo(
    () =>
      leads
        .filter((l) => isStaleLead(l))
        .sort((a, b) => getInactiveDays(b) - getInactiveDays(a)),
    [leads]
  );

  const exportCSV = () => {
    downloadCSV(
      `leadtrack-stale-leads-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Customer', 'Agent', 'Stage', 'Last Activity (IST)', 'Inactive Days', 'Next Follow-Up'],
      staleLeads.map((l) => [
        l.customerName,
        l.assignedAgentName || l.assignedAgentId,
        l.stageName,
        formatISTDate(l.lastActivityAt),
        getInactiveDays(l),
        l.nextFollowUpDate || '',
      ])
    );
    notify(`Exported ${staleLeads.length} stale lead(s).`, 'success');
  };

  return (
    <div>
      <SectionHeader
        title="Stale Leads"
        subtitle={`Open leads inactive for ${STALE_THRESHOLD_DAYS}+ days. Policy Issued and Lost leads are excluded.`}
        action={
          <button
            onClick={exportCSV}
            disabled={staleLeads.length === 0}
            className={btnSecondaryCls}
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        }
      />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : staleLeads.length === 0 ? (
        <EmptyState
          title="No stale leads"
          description="Every active open lead has recorded a stage update, note, visit, or follow-up within the past 14 days."
        />
      ) : (
        <div className="surface-card rounded-xl overflow-hidden">
          <div className="overflow-x-auto table-scroll">
            <table className="w-full text-sm">
              <thead className="bg-[#0b1120] text-xs font-medium text-slate-400 border-b border-slate-800/80">
                <tr>
                  <th className="text-left px-5 py-3">Customer</th>
                  <th className="text-left px-4 py-3">Agent</th>
                  <th className="text-left px-4 py-3">Stage</th>
                  <th className="text-left px-4 py-3">Last Activity</th>
                  <th className="text-right px-4 py-3">Inactive Days</th>
                  <th className="text-left px-5 py-3">Next Follow-Up</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {staleLeads.map((l) => (
                  <tr
                    key={l.id}
                    onClick={() => navigate(`/leads/${l.id}`)}
                    className="hover:bg-slate-800/45 cursor-pointer transition-colors"
                  >
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-100">{l.customerName}</div>
                      <div className="text-xs text-slate-400">{l.area}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      {l.assignedAgentName || l.assignedAgentId}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText label={l.stageName} tone="amber" />
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-300">
                      {formatISTDate(l.lastActivityAt)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-amber-400">
                      {getInactiveDays(l)} days
                    </td>
                    <td className="px-5 py-3 font-mono tabular-nums text-xs text-slate-300">
                      {l.nextFollowUpDate ? formatISTDate(l.nextFollowUpDate) : 'Not set'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
