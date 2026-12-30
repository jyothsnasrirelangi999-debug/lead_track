import type {
  Agent,
  AgentVisit,
  DevelopmentOfficer,
  Lead,
  LeadFilters,
  LeadStage,
  MeetingRequest,
  MonthlyTarget,
  TargetAchievement,
} from '../types/index.ts';
import { getISTDateString, isStaleLead, safePercent, toDate } from './ist.ts';

export const EMPTY_FILTERS: LeadFilters = {
  search: '',
  monthKey: '',
  doId: '',
  agentId: '',
  stageId: '',
  stageCategory: '',
  productId: '',
  sourceId: '',
  area: '',
  staleOnly: false,
  dateFrom: '',
  dateTo: '',
};

export function filterLeads(leads: Lead[], filters: LeadFilters, now: Date = new Date()): Lead[] {
  const q = filters.search.trim().toLowerCase();
  const areaFilter = filters.area.trim().toLowerCase();

  return leads.filter((lead) => {
    if (filters.monthKey && lead.istMonthKey !== filters.monthKey) return false;
    if (filters.doId && lead.doId !== filters.doId) return false;
    if (filters.agentId && lead.assignedAgentId !== filters.agentId) return false;
    if (filters.stageId && lead.stageId !== filters.stageId) return false;
    if (filters.stageCategory && lead.stageCategory !== filters.stageCategory) return false;
    if (filters.productId && lead.productId !== filters.productId) return false;
    if (filters.sourceId && lead.sourceId !== filters.sourceId) return false;
    if (areaFilter && !lead.area.toLowerCase().includes(areaFilter)) return false;
    if (filters.staleOnly && !isStaleLead(lead, now)) return false;

    if (filters.dateFrom || filters.dateTo) {
      const createdDate = getISTDateString(lead.createdAt ?? new Date());
      if (filters.dateFrom && createdDate < filters.dateFrom) return false;
      if (filters.dateTo && createdDate > filters.dateTo) return false;
    }

    if (q) {
      const hay = [
        lead.customerName,
        lead.mobile,
        lead.area,
        lead.occupation ?? '',
        lead.productName ?? '',
        lead.sourceName ?? '',
        lead.assignedAgentName ?? '',
        lead.doName ?? '',
        lead.stageName,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}

/**
 * Exact target vs actual rules:
 * - Leads Added: count of leads created by agent during selected IST month (istMonthKey === monthKey)
 * - Meetings Held: logged agent visits + completed meeting requests during selected IST month (no double counting)
 * - Policies Issued: count of leads CURRENTLY in Policy Issued ('won') stage (attributed to selected month when monthKey matches)
 * - Premium: sum of actualPremium ONLY for leads CURRENTLY in 'won' stage (NEVER expectedPremium!)
 */
export function computeAgentAchievement(params: {
  agent: Agent;
  monthKey: string;
  target: MonthlyTarget | undefined;
  leads: Lead[];
  visits: AgentVisit[];
  meetings: MeetingRequest[];
}): TargetAchievement {
  const { agent, monthKey, target, leads, visits, meetings } = params;

  const agentLeads = leads.filter((l) => l.assignedAgentId === agent.id);

  // Leads added during month
  const leadsActual = monthKey
    ? agentLeads.filter((l) => l.istMonthKey === monthKey).length
    : agentLeads.length;

  // Meetings held = unique visits in month + completed DO/Admin meetings in month
  const visitCount = visits.filter(
    (v) => v.agentId === agent.id && (!monthKey || v.istMonthKey === monthKey)
  ).length;
  const completedMeetingCount = meetings.filter(
    (m) =>
      m.agentId === agent.id &&
      m.status === 'completed' &&
      (!monthKey || m.istMonthKey === monthKey)
  ).length;
  const meetingsActual = visitCount + completedMeetingCount;

  // Policies currently in Policy Issued ('won') stage
  const wonLeads = agentLeads.filter((l) => l.stageCategory === 'won');
  const policiesInMonth = monthKey
    ? wonLeads.filter((l) => (l.issuedMonthKey || l.istMonthKey) === monthKey)
    : wonLeads;
  const policiesActual = policiesInMonth.length;

  // Strictly actual annual premium only — never expectedPremium
  const premiumActual = policiesInMonth.reduce(
    (sum, l) => sum + (Number.isFinite(l.actualPremium) ? l.actualPremium : 0),
    0
  );

  const leadsTarget = target?.leadsTarget ?? 0;
  const meetingsTarget = target?.meetingsTarget ?? 0;
  const policiesTarget = target?.policiesTarget ?? 0;
  const premiumTarget = target?.premiumTarget ?? 0;

  return {
    agentId: agent.id,
    agentName: agent.name,
    doId: agent.doId,
    monthKey,
    leadsTarget,
    leadsActual,
    leadsPercent: safePercent(leadsActual, leadsTarget),
    meetingsTarget,
    meetingsActual,
    meetingsPercent: safePercent(meetingsActual, meetingsTarget),
    policiesTarget,
    policiesActual,
    policiesPercent: safePercent(policiesActual, policiesTarget),
    premiumTarget,
    premiumActual,
    premiumPercent: safePercent(premiumActual, premiumTarget),
  };
}

export function computeAggregateKPIs(leads: Lead[], now: Date = new Date()) {
  const totalLeads = leads.length;
  const wonLeads = leads.filter((l) => l.stageCategory === 'won');
  const lostLeads = leads.filter((l) => l.stageCategory === 'lost');
  const openLeads = leads.filter((l) => l.stageCategory === 'open');
  const staleLeads = leads.filter((l) => isStaleLead(l, now));
  const newLeads = leads.filter((l) => l.stageName.toLowerCase() === 'new');
  const contactedLeads = leads.filter((l) => l.stageName.toLowerCase() === 'contacted');
  const actualPremium = wonLeads.reduce(
    (sum, l) => sum + (Number.isFinite(l.actualPremium) ? l.actualPremium : 0),
    0
  );
  const expectedPipeline = openLeads.reduce(
    (sum, l) => sum + (Number.isFinite(l.expectedPremium) ? l.expectedPremium : 0),
    0
  );
  const conversionRate = safePercent(wonLeads.length, totalLeads);

  return {
    totalLeads,
    newCount: newLeads.length,
    contactedCount: contactedLeads.length,
    openCount: openLeads.length,
    policiesIssued: wonLeads.length,
    lostCount: lostLeads.length,
    staleCount: staleLeads.length,
    actualPremium,
    expectedPipeline,
    conversionRate,
  };
}

export function computeStageDistribution(leads: Lead[], stages: LeadStage[]) {
  const ordered = [...stages].sort((a, b) => a.sortOrder - b.sortOrder);
  return ordered.map((stage) => {
    const matched = leads.filter((l) => l.stageId === stage.id);
    return {
      stageId: stage.id,
      name: stage.name,
      category: stage.category,
      isActive: stage.isActive,
      count: matched.length,
      value: matched.reduce(
        (sum, l) =>
          sum + (stage.category === 'won' ? l.actualPremium || 0 : l.expectedPremium || 0),
        0
      ),
    };
  });
}

export function computeConversionFunnel(leads: Lead[], stages: LeadStage[]) {
  const activeNonLost = [...stages]
    .filter((s) => s.isActive && s.category !== 'lost')
    .sort((a, b) => a.sortOrder - b.sortOrder);

  // Rank map of each stage in funnel
  const rankMap = new Map<string, number>();
  activeNonLost.forEach((s, idx) => rankMap.set(s.id, idx));

  const lostIds = new Set(stages.filter((s) => s.category === 'lost').map((s) => s.id));

  return activeNonLost.map((stage, idx) => {
    const reached = leads.filter((l) => {
      if (lostIds.has(l.stageId)) return idx === 0; // entered top of funnel
      const leadRank = rankMap.get(l.stageId);
      return leadRank !== undefined && leadRank >= idx;
    }).length;
    const currentCount = leads.filter((l) => l.stageId === stage.id).length;
    const topCount = leads.length || 0;
    return {
      stageId: stage.id,
      name: stage.name,
      reached,
      currentCount,
      rate: safePercent(reached, topCount),
    };
  });
}

export function computeDOPerformance(params: {
  dos: DevelopmentOfficer[];
  agents: Agent[];
  leads: Lead[];
  monthKey?: string;
  now?: Date;
}) {
  const { dos, agents, leads, monthKey, now = new Date() } = params;
  return dos.map((d) => {
    const teamAgents = agents.filter((a) => a.doId === d.id);
    const allTeamLeads = leads.filter((l) => l.doId === d.id);
    const teamLeads = monthKey
      ? allTeamLeads.filter(
          (l) =>
            l.istMonthKey === monthKey ||
            (l.stageCategory === 'won' && (l.issuedMonthKey || l.istMonthKey) === monthKey)
        )
      : allTeamLeads;
    const kpis = computeAggregateKPIs(teamLeads, now);
    const issuedInMonth = monthKey
      ? allTeamLeads.filter(
          (l) => l.stageCategory === 'won' && (l.issuedMonthKey || l.istMonthKey) === monthKey
        )
      : allTeamLeads.filter((l) => l.stageCategory === 'won');
    const actualPremium = issuedInMonth.reduce(
      (sum, l) => sum + (Number.isFinite(l.actualPremium) ? l.actualPremium : 0),
      0
    );
    const leadsAddedInMonth = monthKey
      ? allTeamLeads.filter((l) => l.istMonthKey === monthKey).length
      : allTeamLeads.length;
    return {
      doId: d.id,
      name: d.name,
      code: d.code,
      zone: d.zone || '—',
      isActive: d.isActive,
      totalAgents: teamAgents.length,
      activeAgents: teamAgents.filter((a) => a.isActive).length,
      ...kpis,
      totalLeads: leadsAddedInMonth,
      policiesIssued: issuedInMonth.length,
      actualPremium,
      conversionRate: safePercent(issuedInMonth.length, leadsAddedInMonth),
    };
  });
}

export function sortByNewest<T extends { createdAt?: unknown }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const da = toDate(a.createdAt as never)?.getTime() ?? 0;
    const db = toDate(b.createdAt as never)?.getTime() ?? 0;
    return db - da;
  });
}
