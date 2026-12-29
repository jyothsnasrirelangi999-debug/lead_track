import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRightLeft, Download, Filter, Plus, Search, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useData } from '../../context/DataContext.tsx';
import { reassignLeads } from '../../services/leadTrackService.ts';
import { parseFriendlyError } from '../../lib/firebase.ts';
import { EMPTY_FILTERS, filterLeads } from '../../utils/analytics.ts';
import {
  downloadCSV,
  formatINR,
  formatISTDate,
  getInactiveDays,
  getRecentISTMonths,
  isStaleLead,
} from '../../utils/ist.ts';
import type { Lead, LeadFilters, StageCategory } from '../../types/index.ts';
import {
  EmptyState,
  LoadingSkeleton,
  Modal,
  SectionHeader,
  StatusText,
  btnBlueCls,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
  labelCls,
} from '../../components/UI.tsx';
import { LeadFormModal } from './LeadFormModal.tsx';

export const LeadsPage: React.FC = () => {
  const { profile, effectiveScope } = useAuth();
  const { loading, leads, dos, agents, stages, products, sources, pendingDrafts, notify, refresh } =
    useData();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [addOpen, setAddOpen] = useState(false);
  const [showFilters, setShowFilters] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [targetAgentId, setTargetAgentId] = useState('');
  const [reassigning, setReassigning] = useState(false);

  const stageNameParam = searchParams.get('stageName') || '';
  const matchedStageFromName = stageNameParam
    ? stages.find((s) => s.name.toLowerCase() === stageNameParam.toLowerCase())?.id || ''
    : '';

  const filters: LeadFilters = useMemo(
    () => ({
      ...EMPTY_FILTERS,
      search: searchParams.get('q') || '',
      monthKey: searchParams.get('month') || '',
      doId: searchParams.get('doId') || '',
      agentId: searchParams.get('agentId') || '',
      stageId: searchParams.get('stageId') || matchedStageFromName,
      stageCategory: (searchParams.get('category') as '' | StageCategory) || '',
      productId: searchParams.get('productId') || '',
      sourceId: searchParams.get('sourceId') || '',
      area: searchParams.get('area') || '',
      staleOnly: searchParams.get('stale') === '1',
      dateFrom: searchParams.get('from') || '',
      dateTo: searchParams.get('to') || '',
    }),
    [searchParams, matchedStageFromName]
  );

  const setFilterParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (key === 'stageId') next.delete('stageName');
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
  };

  const clearAllFilters = () => {
    setSearchParams({}, { replace: true });
  };

  const filteredLeads = useMemo(() => filterLeads(leads, filters), [leads, filters]);
  const months = useMemo(() => getRecentISTMonths(6), []);
  const areas = useMemo(
    () => Array.from(new Set(leads.map((l) => l.area).filter(Boolean))).sort(),
    [leads]
  );

  const canReassign = effectiveScope.role === 'master_admin' || effectiveScope.role === 'do';
  const activeAgents = agents.filter((a) => a.isActive);

  const handleExportCSV = () => {
    const headers = [
      'Lead ID',
      'Customer Name',
      'Mobile',
      'Area',
      'Occupation',
      'Stage',
      'Category',
      'Product',
      'Source',
      'Expected Annual Premium (INR)',
      'Actual Annual Premium (INR)',
      'Assigned Agent',
      'Development Officer',
      'Next Follow-Up (IST)',
      'IST Month',
      'Inactive Days',
      'Stale',
    ];
    const rows = filteredLeads.map((l) => [
      l.id,
      l.customerName,
      l.mobile,
      l.area,
      l.occupation || '',
      l.stageName,
      l.stageCategory,
      l.productName || '',
      l.sourceName || '',
      l.expectedPremium,
      l.actualPremium,
      l.assignedAgentName || l.assignedAgentId,
      l.doName || l.doId,
      l.nextFollowUpDate || '',
      l.istMonthKey,
      getInactiveDays(l),
      isStaleLead(l) ? 'Yes' : 'No',
    ]);
    downloadCSV(`leadtrack-leads-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    notify(`Exported ${filteredLeads.length} filtered lead record(s) to CSV.`, 'success');
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleAllVisible = () => {
    if (selectedIds.length === filteredLeads.length) setSelectedIds([]);
    else setSelectedIds(filteredLeads.map((l) => l.id));
  };

  const handleBulkReassign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !targetAgentId) return;
    const targetAgent = activeAgents.find((a) => a.id === targetAgentId);
    if (!targetAgent) return;
    const toMove: Lead[] = filteredLeads.filter((l) => selectedIds.includes(l.id));
    setReassigning(true);
    try {
      const doName = dos.find((d) => d.id === targetAgent.doId)?.name || targetAgent.doName || targetAgent.doId;
      await reassignLeads({
        leadsToMove: toMove,
        targetAgent,
        targetDOName: doName,
        actor: profile,
      });
      notify(`Reassigned ${toMove.length} lead(s) to ${targetAgent.name}. History preserved.`, 'success');
      setSelectedIds([]);
      setReassignOpen(false);
      await refresh();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    } finally {
      setReassigning(false);
    }
  };

  const activeFilterCount = Object.entries(filters).filter(([k, v]) => {
    if (k === 'staleOnly') return Boolean(v);
    return Boolean(v);
  }).length;

  return (
    <div>
      <SectionHeader
        title="Leads"
        subtitle={`${filteredLeads.length} matching record${filteredLeads.length === 1 ? '' : 's'}${
          pendingDrafts.length > 0 ? ` · ${pendingDrafts.length} queued offline` : ''
        }`}
        action={
          <>
            <button onClick={() => setShowFilters((p) => !p)} className={btnSecondaryCls}>
              <Filter className="w-4 h-4" />
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </button>
            <button
              onClick={handleExportCSV}
              disabled={filteredLeads.length === 0}
              className={btnSecondaryCls}
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
            <button onClick={() => setAddOpen(true)} className={btnBlueCls}>
              <Plus className="w-4 h-4" />
              Add Lead
            </button>
          </>
        }
      />

      {/* Combined Filters Panel */}
      {showFilters && (
        <div className="surface-card rounded-xl p-4 mb-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative sm:col-span-2 lg:col-span-1">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={filters.search}
                onChange={(e) => setFilterParam('q', e.target.value)}
                placeholder="Search name, mobile, area..."
                className={`${inputCls} pl-9`}
              />
            </div>

            <select
              aria-label="Filter by month"
              value={filters.monthKey}
              onChange={(e) => setFilterParam('month', e.target.value)}
              className={inputCls}
            >
              <option value="">All IST Months</option>
              {months.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>

            {effectiveScope.role === 'master_admin' && (
              <select
                aria-label="Filter by Development Officer"
                value={filters.doId}
                onChange={(e) => setFilterParam('doId', e.target.value)}
                className={inputCls}
              >
                <option value="">All Development Officers</option>
                {dos.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            )}

            {effectiveScope.role !== 'agent' && (
              <select
                aria-label="Filter by Agent"
                value={filters.agentId}
                onChange={(e) => setFilterParam('agentId', e.target.value)}
                className={inputCls}
              >
                <option value="">All Agents</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.code})
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Filter by Stage"
              value={filters.stageId}
              onChange={(e) => setFilterParam('stageId', e.target.value)}
              className={inputCls}
            >
              <option value="">All Stages</option>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Product"
              value={filters.productId}
              onChange={(e) => setFilterParam('productId', e.target.value)}
              className={inputCls}
            >
              <option value="">All Products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Source"
              value={filters.sourceId}
              onChange={(e) => setFilterParam('sourceId', e.target.value)}
              className={inputCls}
            >
              <option value="">All Sources</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Area"
              value={filters.area}
              onChange={(e) => setFilterParam('area', e.target.value)}
              className={inputCls}
            >
              <option value="">All Areas</option>
              {areas.map((ar) => (
                <option key={ar} value={ar}>
                  {ar}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filters.staleOnly}
                  onChange={(e) => setFilterParam('stale', e.target.checked ? '1' : '')}
                  className="rounded border-slate-600 bg-[#0b1120]"
                />
                Stale only (14+ days)
              </label>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span>Date:</span>
                <input
                  type="date"
                  aria-label="From date"
                  value={filters.dateFrom}
                  onChange={(e) => setFilterParam('from', e.target.value)}
                  className="rounded-md border border-slate-700/80 bg-[#0b1120] px-2 py-1 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
                />
                <span>to</span>
                <input
                  type="date"
                  aria-label="To date"
                  value={filters.dateTo}
                  onChange={(e) => setFilterParam('to', e.target.value)}
                  className="rounded-md border border-slate-700/80 bg-[#0b1120] px-2 py-1 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-100"
              >
                <X className="w-3.5 h-3.5" />
                Clear all filters
              </button>
            )}
          </div>
        </div>
      )}

      {/* Bulk Reassign Bar */}
      {canReassign && selectedIds.length > 0 && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-blue-950/60 border border-blue-500/30 text-blue-100 flex items-center justify-between gap-3">
          <span className="text-xs font-medium">
            {selectedIds.length} lead{selectedIds.length > 1 ? 's' : ''} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-3 py-1.5 rounded-lg text-xs text-blue-200/80 hover:text-white"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => {
                setTargetAgentId(activeAgents[0]?.id || '');
                setReassignOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              Reassign Selected
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : filteredLeads.length === 0 ? (
        <EmptyState
          title="No matching leads found"
          description={
            activeFilterCount > 0
              ? 'Try clearing or adjusting your active filter combination.'
              : 'Add your first customer lead to start tracking progression and follow-ups.'
          }
          action={
            activeFilterCount > 0 ? (
              <button onClick={clearAllFilters} className={btnSecondaryCls}>
                Clear Filters
              </button>
            ) : (
              <button onClick={() => setAddOpen(true)} className={btnBlueCls}>
                <Plus className="w-4 h-4" />
                Add First Lead
              </button>
            )
          }
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block surface-card rounded-xl overflow-hidden">
            <div className="overflow-x-auto table-scroll">
              <table className="w-full text-sm">
                <thead className="bg-[#0b1120] text-xs font-medium text-slate-400 border-b border-slate-800/80">
                  <tr>
                    {canReassign && (
                      <th className="w-10 px-4 py-3 text-left">
                        <input
                          type="checkbox"
                          aria-label="Select all visible leads"
                          checked={selectedIds.length === filteredLeads.length && filteredLeads.length > 0}
                          onChange={toggleAllVisible}
                          className="rounded border-slate-600 bg-[#0b1120]"
                        />
                      </th>
                    )}
                    <th className="text-left px-4 py-3">Customer</th>
                    <th className="text-left px-4 py-3">Area · Product</th>
                    <th className="text-left px-4 py-3">Stage</th>
                    <th className="text-right px-4 py-3">Expected</th>
                    <th className="text-right px-4 py-3">Actual</th>
                    {effectiveScope.role !== 'agent' && (
                      <th className="text-left px-4 py-3">Agent</th>
                    )}
                    <th className="text-left px-4 py-3">Next Follow-Up</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredLeads.map((lead) => {
                    const stale = isStaleLead(lead);
                    const tone =
                      lead.stageCategory === 'won'
                        ? 'green'
                        : lead.stageCategory === 'lost'
                          ? 'red'
                          : stale
                            ? 'amber'
                            : 'blue';
                    return (
                      <tr
                        key={lead.id}
                        className="hover:bg-slate-800/45 transition-colors cursor-pointer"
                        onClick={() => navigate(`/leads/${lead.id}`)}
                      >
                        {canReassign && (
                          <td
                            className="px-4 py-3"
                            onClick={(e) => {
                              e.stopPropagation();
                            }}
                          >
                            <input
                              type="checkbox"
                              aria-label={`Select ${lead.customerName}`}
                              checked={selectedIds.includes(lead.id)}
                              onChange={() => toggleSelect(lead.id)}
                              className="rounded border-slate-600 bg-[#0b1120]"
                            />
                          </td>
                        )}
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-100">{lead.customerName}</div>
                          <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                            {lead.mobile} · {lead.sourceName || 'Source'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-slate-200">{lead.area}</div>
                          <div className="text-xs text-slate-400 mt-0.5">{lead.productName}</div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusText label={lead.stageName} tone={tone} />
                          {stale && (
                            <div className="text-[11px] text-amber-400 mt-0.5 font-mono tabular-nums">
                              {getInactiveDays(lead)}d inactive
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">
                          {formatINR(lead.expectedPremium)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-emerald-400">
                          {lead.stageCategory === 'won' ? formatINR(lead.actualPremium) : '—'}
                        </td>
                        {effectiveScope.role !== 'agent' && (
                          <td className="px-4 py-3 text-xs text-slate-300">
                            <div>{lead.assignedAgentName || lead.assignedAgentId}</div>
                            {effectiveScope.role === 'master_admin' && (
                              <div className="text-slate-400">{lead.doName || lead.doId}</div>
                            )}
                          </td>
                        )}
                        <td className="px-4 py-3 text-xs font-mono tabular-nums text-slate-300">
                          {lead.nextFollowUpDate ? formatISTDate(lead.nextFollowUpDate) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card List (360px friendly, zero horizontal overflow) */}
          <div className="md:hidden space-y-3">
            {filteredLeads.map((lead) => {
              const stale = isStaleLead(lead);
              const tone =
                lead.stageCategory === 'won'
                  ? 'green'
                  : lead.stageCategory === 'lost'
                    ? 'red'
                    : stale
                      ? 'amber'
                      : 'blue';
              return (
                <button
                  key={lead.id}
                  type="button"
                  onClick={() => navigate(`/leads/${lead.id}`)}
                  className="w-full text-left surface-card rounded-xl p-4 hover:border-slate-600/80 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-100 truncate">
                        {lead.customerName}
                      </div>
                      <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                        {lead.mobile} · {lead.area}
                      </div>
                    </div>
                    <StatusText label={lead.stageName} tone={tone} />
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400 gap-2">
                    <span className="truncate">{lead.productName}</span>
                    <span className="font-mono tabular-nums font-medium text-slate-100 shrink-0">
                      {lead.stageCategory === 'won'
                        ? formatINR(lead.actualPremium)
                        : formatINR(lead.expectedPremium)}
                    </span>
                  </div>
                  {stale && (
                    <div className="mt-1.5 text-[11px] font-medium text-amber-400">
                      Stale · {getInactiveDays(lead)} days since last activity
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}

      <LeadFormModal open={addOpen} onClose={() => setAddOpen(false)} />

      <Modal
        open={reassignOpen}
        onClose={() => setReassignOpen(false)}
        title={`Reassign ${selectedIds.length} Lead(s)`}
        subtitle="Stage history, notes, and visits remain preserved."
        width="sm"
      >
        <form onSubmit={handleBulkReassign} className="space-y-4">
          <div>
            <label className={labelCls} htmlFor="reassign-target">
              Target Agent
            </label>
            <select
              id="reassign-target"
              required
              value={targetAgentId}
              onChange={(e) => setTargetAgentId(e.target.value)}
              className={inputCls}
            >
              <option value="">Select agent</option>
              {activeAgents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.code}) · {a.doName || a.doId}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReassignOpen(false)}
              className={btnSecondaryCls}
            >
              Cancel
            </button>
            <button type="submit" disabled={reassigning} className={btnPrimaryCls}>
              {reassigning ? 'Reassigning...' : 'Confirm Reassign'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
