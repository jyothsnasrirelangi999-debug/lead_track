import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeAgentAchievement,
  computeAggregateKPIs,
  EMPTY_FILTERS,
  filterLeads,
} from '../src/utils/analytics.ts';
import {
  csvEscape,
  getInactiveDays,
  getISTMonthKey,
  isStaleLead,
  isValidIndianMobile,
  safePercent,
} from '../src/utils/ist.ts';
import type { Agent, AgentVisit, Lead, MeetingRequest, MonthlyTarget } from '../src/types/index.ts';

const agentA1: Agent = {
  id: 'agent_a1',
  name: 'Priya Nair',
  code: 'AG-A1',
  email: 'agent.a1@leadtrack.demo',
  doId: 'do_a',
  mobile: '9000020001',
  isActive: true,
};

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
  assert.equal(isValidIndianMobile('12345'), false);
  assert.equal(isValidIndianMobile('5000030001'), false);
  assert.equal(isValidIndianMobile('90000abc01'), false);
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

test('TC21: Combined filters produce matching subsets', () => {
  const leads = [
    makeLead({ id: 'l1', doId: 'do_a', area: 'Madhapur', productId: 'prd_1', stageId: 'stg_1' }),
    makeLead({ id: 'l2', doId: 'do_a', area: 'Gachibowli', productId: 'prd_1', stageId: 'stg_1' }),
    makeLead({ id: 'l3', doId: 'do_b', area: 'Madhapur', productId: 'prd_1', stageId: 'stg_1' }),
  ];
  const result = filterLeads(leads, {
    ...EMPTY_FILTERS,
    doId: 'do_a',
    area: 'Madhapur',
    productId: 'prd_1',
    stageId: 'stg_1',
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'l1');
});

test('TC22: IST month-end boundary assigns 2026-12-31T18:45:00Z to 2027-01', () => {
  // 2026-12-31 18:45 UTC = 2027-01-01 00:15 IST
  assert.equal(getISTMonthKey('2026-12-31T18:45:00Z'), '2027-01');
  // 2026-12-31 18:20 UTC = 2026-12-31 23:50 IST
  assert.equal(getISTMonthKey('2026-12-31T18:20:00Z'), '2026-12');
});

test('TC23: Empty data and zero targets never return NaN', () => {
  const kpis = computeAggregateKPIs([]);
  assert.equal(kpis.totalLeads, 0);
  assert.equal(kpis.conversionRate, 0);
  assert.equal(safePercent(0, 0), 0);
  assert.equal(safePercent(5, 0), 0);
  assert.equal(Number.isNaN(kpis.conversionRate), false);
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

test('CSV export neutralizes spreadsheet formula injection', () => {
  assert.equal(csvEscape('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(csvEscape('Hello, "World"'), '"Hello, ""World"""');
});
