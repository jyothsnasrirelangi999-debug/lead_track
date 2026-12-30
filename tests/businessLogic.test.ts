import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeAgentAchievement,
  computeAggregateKPIs,
  computeConversionFunnel,
  computeDOPerformance,
  computeStageDistribution,
  EMPTY_FILTERS,
  filterLeads,
  sortByNewest,
} from '../src/utils/analytics.ts';
import {
  csvEscape,
  formatISTDate,
  formatMonthLabel,
  getInactiveDays,
  getISTDateString,
  getISTMonthKey,
  getRecentISTMonths,
  isStaleLead,
  isValidIndianMobile,
  isValidTenDigitMobile,
  safePercent,
} from '../src/utils/ist.ts';
import type {
  Agent,
  AgentVisit,
  DevelopmentOfficer,
  Lead,
  LeadStage,
  MeetingRequest,
  MonthlyTarget,
} from '../src/types/index.ts';

const agentA1: Agent = {
  id: 'agent_a1',
  name: 'Priya Nair',
  code: 'AG-A1',
  email: 'agent.a1@leadtrack.demo',
  doId: 'do_a',
  mobile: '9000020001',
  isActive: true,
};

const agentA2: Agent = {
  id: 'agent_a2',
  name: 'Vikram Deshmukh',
  code: 'AG-A2',
  email: 'agent.a2@leadtrack.demo',
  doId: 'do_a',
  mobile: '9000020002',
  isActive: false,
};

const agentB1: Agent = {
  id: 'agent_b1',
  name: 'Suresh Menon',
  code: 'AG-B1',
  email: 'agent.b1@leadtrack.demo',
  doId: 'do_b',
  mobile: '9000020003',
  isActive: true,
};

const sampleDOs: DevelopmentOfficer[] = [
  { id: 'do_a', name: 'Rajesh Kulkarni', code: 'DO-A', email: 'do.a@leadtrack.demo', mobile: '9000010001', zone: 'Hyderabad Central', isActive: true },
  { id: 'do_b', name: 'Meenakshi Iyer', code: 'DO-B', email: 'do.b@leadtrack.demo', mobile: '9000010002', zone: 'Bengaluru South', isActive: true },
];

const eightStages: LeadStage[] = [
  { id: 'stg_1', name: 'New', category: 'open', sortOrder: 1, isActive: true },
  { id: 'stg_2', name: 'Contacted', category: 'open', sortOrder: 2, isActive: true },
  { id: 'stg_3', name: 'Met', category: 'open', sortOrder: 3, isActive: true },
  { id: 'stg_4', name: 'Canvassing', category: 'open', sortOrder: 4, isActive: true },
  { id: 'stg_5', name: 'DO Meeting', category: 'open', sortOrder: 5, isActive: true },
  { id: 'stg_6', name: 'Proposal Submitted', category: 'open', sortOrder: 6, isActive: true },
  { id: 'stg_7', name: 'Policy Issued', category: 'won', sortOrder: 7, isActive: true },
  { id: 'stg_8', name: 'Lost', category: 'lost', sortOrder: 8, isActive: true },
];

function makeLead(overrides: Partial<Lead>): Lead {
  return {
    id: 'lead_1',
    customerName: 'Test Customer',
    mobile: '9000030001',
    area: 'Madhapur',
    sourceId: 'src_ref',
    sourceName: 'Referral',
    productId: 'prd_end',
    productName: 'Secure Endowment Plan',
    expectedPremium: 100000,
    actualPremium: 0,
    stageId: 'stg_new',
    stageName: 'New',
    stageCategory: 'open',
    assignedAgentId: 'agent_a1',
    doId: 'do_a',
    createdByUid: 'uid_1',
    istMonthKey: '2026-12',
    lastActivityAt: new Date('2026-12-28T10:00:00Z'),
    ...overrides,
  };
}

test('TC12: Indian mobile validation blocks invalid numbers', () => {
  assert.equal(isValidIndianMobile('9000030001'), true);
  assert.equal(isValidIndianMobile(' 6999999999 '), true);
  assert.equal(isValidIndianMobile('12345'), false);
  assert.equal(isValidIndianMobile('5000030001'), false);
  assert.equal(isValidIndianMobile('90000300019'), false);
  assert.equal(isValidIndianMobile('90000abc01'), false);
  assert.equal(isValidTenDigitMobile('5000030001'), true);
  assert.equal(isValidTenDigitMobile('12345'), false);
});

test('TC19: Target of 4 policies with 1 issued displays exactly 25% and ignores expectedPremium', () => {
  const leads: Lead[] = [
    makeLead({
      id: 'l1',
      stageCategory: 'won',
      stageName: 'Policy Issued',
      expectedPremium: 150000,
      actualPremium: 80000,
      issuedMonthKey: '2026-12',
    }),
    makeLead({
      id: 'l2',
      stageCategory: 'open',
      expectedPremium: 200000,
      actualPremium: 0,
    }),
  ];
  const visits: AgentVisit[] = [
    {
      id: 'v1',
      leadId: 'l1',
      doId: 'do_a',
      agentId: 'agent_a1',
      visitDate: '2026-12-15',
      summary: 'Follow-up visit',
      istMonthKey: '2026-12',
      createdByUid: 'uid_1',
    },
  ];
  const meetings: MeetingRequest[] = [
    {
      id: 'm1',
      agentId: 'agent_a1',
      doId: 'do_a',
      recipientRole: 'do',
      recipientId: 'do_a',
      meetingDate: '2026-12-16',
      meetingTime: '11:00',
      purpose: 'Case review',
      status: 'completed',
      istMonthKey: '2026-12',
      createdByUid: 'uid_1',
    },
    {
      id: 'm2',
      agentId: 'agent_a1',
      doId: 'do_a',
      recipientRole: 'do',
      recipientId: 'do_a',
      meetingDate: '2026-12-17',
      meetingTime: '11:00',
      purpose: 'Pending review',
      status: 'pending',
      istMonthKey: '2026-12',
      createdByUid: 'uid_1',
    },
  ];
  const target: MonthlyTarget = {
    id: 't1',
    agentId: 'agent_a1',
    doId: 'do_a',
    monthKey: '2026-12',
    leadsTarget: 10,
    meetingsTarget: 4,
    policiesTarget: 4,
    premiumTarget: 160000,
    setByUid: 'admin',
  };

  const ach = computeAgentAchievement({
    agent: agentA1,
    monthKey: '2026-12',
    target,
    leads,
    visits,
    meetings,
  });

  assert.equal(ach.policiesActual, 1);
  assert.equal(ach.policiesPercent, 25);
  assert.equal(ach.premiumActual, 80000); // NOT 150000 or 350000!
  assert.equal(ach.premiumPercent, 50);
  assert.equal(ach.meetingsActual, 2); // 1 visit + 1 completed meeting (pending excluded!)
  assert.equal(ach.leadsActual, 2);
});

test('TC19b: Agent achievement isolates months, agents, and excludes non-completed meeting statuses', () => {
  const leads: Lead[] = [
    makeLead({ id: 'l_prev_won', assignedAgentId: 'agent_a1', istMonthKey: '2026-11', issuedMonthKey: '2026-12', stageCategory: 'won', actualPremium: 70000 }),
    makeLead({ id: 'l_other_month', assignedAgentId: 'agent_a1', istMonthKey: '2026-11', issuedMonthKey: '2026-11', stageCategory: 'won', actualPremium: 50000 }),
    makeLead({ id: 'l_other_agent', assignedAgentId: 'agent_b1', doId: 'do_b', istMonthKey: '2026-12', issuedMonthKey: '2026-12', stageCategory: 'won', actualPremium: 90000 }),
  ];
  const visits: AgentVisit[] = [
    { id: 'v1', leadId: 'l1', doId: 'do_a', agentId: 'agent_a1', visitDate: '2026-12-05', summary: 'In month', istMonthKey: '2026-12', createdByUid: 'u1' },
    { id: 'v2', leadId: 'l1', doId: 'do_a', agentId: 'agent_a1', visitDate: '2026-11-28', summary: 'Prev month', istMonthKey: '2026-11', createdByUid: 'u1' },
    { id: 'v3', leadId: 'l2', doId: 'do_b', agentId: 'agent_b1', visitDate: '2026-12-05', summary: 'Other agent', istMonthKey: '2026-12', createdByUid: 'u2' },
  ];
  const meetings: MeetingRequest[] = (['pending', 'accepted', 'rescheduled', 'declined', 'completed'] as const).map(
    (status, i) => ({
      id: `m_${i}`,
      agentId: 'agent_a1',
      doId: 'do_a',
      recipientRole: 'do',
      recipientId: 'do_a',
      meetingDate: '2026-12-10',
      meetingTime: '10:00',
      purpose: `Meeting ${status}`,
      status,
      istMonthKey: '2026-12',
      createdByUid: 'u1',
    })
  );
  meetings.push({
    id: 'm_prev',
    agentId: 'agent_a1',
    doId: 'do_a',
    recipientRole: 'do',
    recipientId: 'do_a',
    meetingDate: '2026-11-10',
    meetingTime: '10:00',
    purpose: 'Prev month completed',
    status: 'completed',
    istMonthKey: '2026-11',
    createdByUid: 'u1',
  });

  const ach = computeAgentAchievement({
    agent: agentA1,
    monthKey: '2026-12',
    target: undefined,
    leads,
    visits,
    meetings,
  });

  assert.equal(ach.leadsActual, 0);
  assert.equal(ach.policiesActual, 1); // issued in 2026-12 even though created in 2026-11
  assert.equal(ach.premiumActual, 70000);
  assert.equal(ach.meetingsActual, 2); // 1 visit in Dec + 1 completed meeting in Dec
  assert.equal(ach.policiesPercent, 0); // zero target => 0, never NaN
});

test('TC20: Moving an issued policy backwards decreases counts and actual premium', () => {
  const won = makeLead({
    stageCategory: 'won',
    actualPremium: 90000,
    issuedMonthKey: '2026-12',
  });
  const reverted = makeLead({
    stageCategory: 'open',
    actualPremium: 0,
    issuedMonthKey: '',
  });
  assert.equal(computeAggregateKPIs([won]).policiesIssued, 1);
  assert.equal(computeAggregateKPIs([won]).actualPremium, 90000);
  assert.equal(computeAggregateKPIs([reverted]).policiesIssued, 0);
  assert.equal(computeAggregateKPIs([reverted]).actualPremium, 0);
});

test('TC21: Combined filters produce matching subsets including search, IST date range, and staleOnly', () => {
  const now = new Date('2026-12-29T00:00:00Z');
  const leads = [
    makeLead({
      id: 'l1',
      customerName: 'Ananya Reddy',
      doId: 'do_a',
      assignedAgentId: 'agent_a1',
      area: 'Madhapur',
      occupation: 'Software Architect',
      productId: 'prd_1',
      sourceId: 'src_1',
      stageId: 'stg_1',
      stageCategory: 'open',
      createdAt: new Date('2026-12-10T18:45:00Z'), // 2026-12-11 IST
      lastActivityAt: new Date('2026-12-10T00:00:00Z'), // stale (19d)
    }),
    makeLead({
      id: 'l2',
      customerName: 'Karthik Rao',
      doId: 'do_a',
      assignedAgentId: 'agent_a2',
      area: 'Gachibowli',
      productId: 'prd_1',
      sourceId: 'src_2',
      stageId: 'stg_1',
      stageCategory: 'open',
      createdAt: new Date('2026-12-15T10:00:00Z'),
      lastActivityAt: new Date('2026-12-27T00:00:00Z'),
    }),
    makeLead({
      id: 'l3',
      customerName: 'Arvind Subramanian',
      doId: 'do_b',
      assignedAgentId: 'agent_b1',
      area: 'Madhapur',
      productId: 'prd_1',
      sourceId: 'src_1',
      stageId: 'stg_1',
      stageCategory: 'won',
      lastActivityAt: new Date('2026-11-01T00:00:00Z'), // won -> never stale
    }),
  ];
  const combined = filterLeads(
    leads,
    {
      ...EMPTY_FILTERS,
      doId: 'do_a',
      agentId: 'agent_a1',
      area: 'madha',
      productId: 'prd_1',
      sourceId: 'src_1',
      stageId: 'stg_1',
      stageCategory: 'open',
      staleOnly: true,
      dateFrom: '2026-12-11',
      dateTo: '2026-12-11',
      search: 'architect',
    },
    now
  );
  assert.equal(combined.length, 1);
  assert.equal(combined[0].id, 'l1');

  const staleOnly = filterLeads(leads, { ...EMPTY_FILTERS, staleOnly: true }, now);
  assert.deepEqual(staleOnly.map((l) => l.id), ['l1']);
});

test('TC22: IST month-end and date-formatting boundaries handle Asia/Kolkata accurately', () => {
  // 2026-12-31 18:45 UTC = 2027-01-01 00:15 IST
  assert.equal(getISTMonthKey('2026-12-31T18:45:00Z'), '2027-01');
  assert.equal(getISTDateString('2026-12-31T18:45:00Z'), '2027-01-01');
  // 2026-12-31 18:20 UTC = 2026-12-31 23:50 IST
  assert.equal(getISTMonthKey('2026-12-31T18:20:00Z'), '2026-12');
  assert.equal(getISTDateString('2026-12-31T18:20:00Z'), '2026-12-31');
  assert.equal(formatMonthLabel('2026-12'), 'December 2026');
  assert.equal(formatMonthLabel(''), 'All Months');
  assert.equal(formatISTDate('2026-12-01'), '01 Dec 2026');
  assert.equal(formatISTDate(null), '—');
  const recent = getRecentISTMonths(6);
  assert.equal(recent.length, 6);
  assert.match(recent[0].key, /^\d{4}-\d{2}$/);
});

test('Previous-month UTC formula never overflows on day 31', () => {
  const march31Key = getISTMonthKey(new Date(Date.UTC(2026, 2, 31, 6, 30, 0)));
  const [y1, m1] = march31Key.split('-').map(Number);
  assert.equal(getISTMonthKey(new Date(Date.UTC(y1, m1 - 2, 15, 6, 30, 0))), '2026-02');

  const jan31Key = getISTMonthKey(new Date(Date.UTC(2027, 0, 31, 6, 30, 0)));
  const [y2, m2] = jan31Key.split('-').map(Number);
  assert.equal(getISTMonthKey(new Date(Date.UTC(y2, m2 - 2, 15, 6, 30, 0))), '2026-12');
});

test('TC23: Empty data and zero targets never return NaN', () => {
  const kpis = computeAggregateKPIs([]);
  assert.equal(kpis.totalLeads, 0);
  assert.equal(kpis.conversionRate, 0);
  assert.equal(kpis.actualPremium, 0);
  assert.equal(kpis.expectedPipeline, 0);
  assert.equal(safePercent(0, 0), 0);
  assert.equal(safePercent(5, 0), 0);
  assert.equal(safePercent(Number.NaN, 10), 0);
  assert.equal(Number.isNaN(kpis.conversionRate), false);
});

test('Stage distribution orders all 8 stages and separates actual vs expected premium', () => {
  const leads: Lead[] = [
    makeLead({ id: 'l1', stageId: 'stg_1', stageName: 'New', stageCategory: 'open', expectedPremium: 50000, actualPremium: 0 }),
    makeLead({ id: 'l2', stageId: 'stg_7', stageName: 'Policy Issued', stageCategory: 'won', expectedPremium: 120000, actualPremium: 95000 }),
    makeLead({ id: 'l3', stageId: 'stg_8', stageName: 'Lost', stageCategory: 'lost', expectedPremium: 40000, actualPremium: 0 }),
  ];
  const dist = computeStageDistribution(leads, [...eightStages].reverse());
  assert.equal(dist.length, 8);
  assert.deepEqual(dist.map((d) => d.name), eightStages.map((s) => s.name));
  assert.equal(dist[0].value, 50000);
  assert.equal(dist[6].value, 95000); // actualPremium for won
  assert.equal(dist[7].count, 1);
  assert.equal(dist[3].count, 0);
});

test('Conversion funnel excludes lost from downstream stages and handles empty leads', () => {
  assert.equal(computeConversionFunnel([], eightStages)[0].rate, 0);

  const leads: Lead[] = [
    makeLead({ id: 'l1', stageId: 'stg_1', stageCategory: 'open' }),
    makeLead({ id: 'l2', stageId: 'stg_5', stageCategory: 'open' }),
    makeLead({ id: 'l3', stageId: 'stg_7', stageCategory: 'won' }),
    makeLead({ id: 'l4', stageId: 'stg_8', stageCategory: 'lost' }),
  ];
  const stagesWithInactive: LeadStage[] = [
    ...eightStages,
    { id: 'stg_old', name: 'Archived', category: 'open', sortOrder: 9, isActive: false },
  ];
  const funnel = computeConversionFunnel(leads, stagesWithInactive);
  assert.equal(funnel.length, 7); // 7 active non-lost stages
  assert.equal(funnel[0].reached, 4); // All 4 entered top of funnel
  assert.equal(funnel[4].reached, 2); // DO Meeting reached by stg_5 + stg_7 (not lost)
  assert.equal(funnel[6].reached, 1); // Policy Issued
  assert.equal(funnel[6].rate, 25); // 1 / 4 = 25%
});

test('DO performance scopes leads, issued count, actual premium, and conversion rate by IST monthKey', () => {
  const leads: Lead[] = [
    makeLead({ id: 'la1', doId: 'do_a', assignedAgentId: 'agent_a1', istMonthKey: '2026-12', issuedMonthKey: '2026-12', stageCategory: 'won', actualPremium: 80000 }),
    makeLead({ id: 'la2', doId: 'do_a', assignedAgentId: 'agent_a2', istMonthKey: '2026-11', issuedMonthKey: '2026-11', stageCategory: 'won', actualPremium: 60000 }),
    makeLead({ id: 'lb1', doId: 'do_b', assignedAgentId: 'agent_b1', istMonthKey: '2026-12', stageCategory: 'open', expectedPremium: 200000, actualPremium: 0 }),
  ];
  const perf = computeDOPerformance({
    dos: sampleDOs,
    agents: [agentA1, agentA2, agentB1],
    leads,
    monthKey: '2026-12',
  });
  assert.equal(perf[0].totalAgents, 2);
  assert.equal(perf[0].activeAgents, 1);
  assert.equal(perf[0].totalLeads, 1); // Dec only
  assert.equal(perf[0].policiesIssued, 1);
  assert.equal(perf[0].actualPremium, 80000); // Nov 60000 excluded
  assert.equal(perf[0].conversionRate, 100);
  assert.equal(perf[1].totalLeads, 1);
  assert.equal(perf[1].policiesIssued, 0);
  assert.equal(perf[1].actualPremium, 0);
  assert.equal(perf[1].conversionRate, 0);
});

test('sortByNewest orders records descending without mutating input', () => {
  const items = [
    { id: 'old', createdAt: new Date('2026-12-01T00:00:00Z') },
    { id: 'missing' },
    { id: 'new', createdAt: '2026-12-20T00:00:00Z' },
  ];
  const sorted = sortByNewest(items);
  assert.deepEqual(sorted.map((x) => x.id), ['new', 'old', 'missing']);
  assert.deepEqual(items.map((x) => x.id), ['old', 'missing', 'new']);
});

test('Stale lead threshold: 14+ days open is stale; Policy Issued and Lost are never stale', () => {
  const now = new Date('2026-12-29T00:00:00Z');
  const open15d = makeLead({
    stageCategory: 'open',
    lastActivityAt: new Date('2026-12-14T00:00:00Z'),
  });
  const open10d = makeLead({
    stageCategory: 'open',
    lastActivityAt: new Date('2026-12-19T00:00:00Z'),
  });
  const won30d = makeLead({
    stageCategory: 'won',
    lastActivityAt: new Date('2026-11-29T00:00:00Z'),
  });
  const lost30d = makeLead({
    stageCategory: 'lost',
    lastActivityAt: new Date('2026-11-29T00:00:00Z'),
  });
  assert.equal(getInactiveDays(open15d, now), 15);
  assert.equal(isStaleLead(open15d, now), true);
  assert.equal(isStaleLead(open10d, now), false);
  assert.equal(isStaleLead(won30d, now), false);
  assert.equal(isStaleLead(lost30d, now), false);
});

test('CSV export neutralizes spreadsheet formula injection and handles quoting', () => {
  assert.equal(csvEscape('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(csvEscape('+1+2'), "'+1+2");
  assert.equal(csvEscape('-1-2'), "'-1-2");
  assert.equal(csvEscape('@cmd'), "'@cmd");
  assert.equal(csvEscape('Hello, "World"'), '"Hello, ""World"""');
  assert.equal(csvEscape('line1\nline2'), '"line1\nline2"');
  assert.equal(csvEscape(null), '');
  assert.equal(csvEscape(undefined), '');
});
