import { doc, getDoc, serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type { Profile } from '../types/index.ts';
import { getISTDateString, getISTMonthKey } from '../utils/ist.ts';

function daysAgoTimestamp(days: number): Timestamp {
  return Timestamp.fromDate(new Date(Date.now() - days * 86_400_000));
}

function daysFromToday(offset: number): string {
  return getISTDateString(new Date(Date.now() + offset * 86_400_000));
}

async function docExists(collectionName: string, docId: string): Promise<boolean> {
  const snap = await getDoc(doc(db, collectionName, docId));
  return snap.exists();
}

/**
 * Explicit Master-Admin-triggered one-time seed with realistic fictional data.
 * Splits writes into small sequential batches so each batch stays well under
 * Firestore's 20-document-lookup security rule limit (exists/existsAfter), and
 * skips documents that already exist so retries recover cleanly.
 */
export async function seedLeadTrackSampleData(actor: Profile): Promise<void> {
  const monthKey = getISTMonthKey(new Date());
  const [curYear, curMonth] = monthKey.split('-').map(Number);
  const prevMonthKey = getISTMonthKey(new Date(Date.UTC(curYear, curMonth - 2, 15, 6, 30, 0)));

  // Batch 1: Catalogs (stages, products, sources), DOs, Agents, Role Invites
  const catalogBatch = writeBatch(db);
  let catalogWrites = 0;

  const stages = [
    { id: 'stg_new', name: 'New', category: 'open', sortOrder: 1 },
    { id: 'stg_contacted', name: 'Contacted', category: 'open', sortOrder: 2 },
    { id: 'stg_met', name: 'Met', category: 'open', sortOrder: 3 },
    { id: 'stg_canvassing', name: 'Canvassing', category: 'open', sortOrder: 4 },
    { id: 'stg_do_meeting', name: 'DO Meeting', category: 'open', sortOrder: 5 },
    { id: 'stg_proposal', name: 'Proposal Submitted', category: 'open', sortOrder: 6 },
    { id: 'stg_issued', name: 'Policy Issued', category: 'won', sortOrder: 7 },
    { id: 'stg_lost', name: 'Lost', category: 'lost', sortOrder: 8 },
  ];
  for (const s of stages) {
    if (!(await docExists('lead_stages', s.id))) {
      catalogBatch.set(doc(db, 'lead_stages', s.id), {
        ...s,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      catalogWrites++;
    }
  }

  const products = [
    { id: 'prd_endowment', name: 'Secure Endowment Plan', category: 'Savings', description: 'Guaranteed maturity savings with life cover', sortOrder: 1 },
    { id: 'prd_term', name: 'Pure Term Shield', category: 'Protection', description: 'High-cover pure term protection plan', sortOrder: 2 },
    { id: 'prd_child', name: 'Child Education Future', category: 'Child Plan', description: 'Milestone payouts for higher education', sortOrder: 3 },
    { id: 'prd_pension', name: 'Golden Annuity Pension', category: 'Retirement', description: 'Lifelong pension and retirement corpus', sortOrder: 4 },
    { id: 'prd_moneyback', name: 'Flexi Money Back 20', category: 'Savings', description: 'Periodic survival payouts every 5 years', sortOrder: 5 },
  ];
  for (const p of products) {
    if (!(await docExists('products', p.id))) {
      catalogBatch.set(doc(db, 'products', p.id), {
        ...p,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      catalogWrites++;
    }
  }

  const sources = [
    { id: 'src_referral', name: 'Referral', sortOrder: 1 },
    { id: 'src_coldcall', name: 'Cold Call', sortOrder: 2 },
    { id: 'src_walkin', name: 'Walk-in', sortOrder: 3 },
    { id: 'src_social', name: 'Social Media', sortOrder: 4 },
    { id: 'src_existing', name: 'Existing Client', sortOrder: 5 },
  ];
  for (const s of sources) {
    if (!(await docExists('lead_sources', s.id))) {
      catalogBatch.set(doc(db, 'lead_sources', s.id), {
        ...s,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      catalogWrites++;
    }
  }

  const dos = [
    { id: 'do_a', name: 'Rajesh Kulkarni', code: 'DO-A', email: 'do.a@leadtrack.demo', zone: 'Hyderabad Central', mobile: '9000010001' },
    { id: 'do_b', name: 'Meenakshi Iyer', code: 'DO-B', email: 'do.b@leadtrack.demo', zone: 'Bengaluru South', mobile: '9000010002' },
  ];
  for (const d of dos) {
    if (!(await docExists('development_officers', d.id))) {
      catalogBatch.set(doc(db, 'development_officers', d.id), {
        ...d,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      catalogWrites++;
    }
    if (!(await docExists('role_invites', d.email))) {
      catalogBatch.set(doc(db, 'role_invites', d.email), {
        email: d.email,
        fullName: d.name,
        role: 'do',
        doId: d.id,
        agentId: '',
        isActive: true,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      catalogWrites++;
    }
  }

  const agents = [
    { id: 'agent_a1', name: 'Priya Nair', code: 'AG-A1', email: 'agent.a1@leadtrack.demo', doId: 'do_a', doName: 'Rajesh Kulkarni', mobile: '9000020001', area: 'Madhapur' },
    { id: 'agent_a2', name: 'Vikram Deshmukh', code: 'AG-A2', email: 'agent.a2@leadtrack.demo', doId: 'do_a', doName: 'Rajesh Kulkarni', mobile: '9000020002', area: 'Gachibowli' },
    { id: 'agent_b1', name: 'Suresh Menon', code: 'AG-B1', email: 'agent.b1@leadtrack.demo', doId: 'do_b', doName: 'Meenakshi Iyer', mobile: '9000020003', area: 'Jayanagar' },
  ];
  for (const a of agents) {
    if (!(await docExists('agents', a.id))) {
      catalogBatch.set(doc(db, 'agents', a.id), {
        ...a,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      catalogWrites++;
    }
    if (!(await docExists('role_invites', a.email))) {
      catalogBatch.set(doc(db, 'role_invites', a.email), {
        email: a.email,
        fullName: a.name,
        role: 'agent',
        doId: a.doId,
        agentId: a.id,
        isActive: true,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      catalogWrites++;
    }
  }

  if (catalogWrites > 0) {
    try {
      await catalogBatch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'seed_catalog');
    }
  }

  // Batches 2..8: Fictional Leads in chunks of 2 (stays safely under Firestore's 20-lookup rule limit)
  const sampleLeads = [
    // Agent A1 (6 leads: 1 issued -> 25% of target 4!)
    { id: 'lead_demo_01', name: 'Ananya Reddy', mobile: '9000030001', area: 'Madhapur', occ: 'Software Architect', src: sources[0], prd: products[0], exp: 85000, act: 82000, stg: stages[6], ag: agents[0], notes: 'Policy issued for 20-year savings plan.', next: '', daysAgo: 2, mKey: monthKey, issued: true },
    { id: 'lead_demo_02', name: 'Karthik Rao', mobile: '9000030002', area: 'Kondapur', occ: 'Product Manager', src: sources[3], prd: products[1], exp: 42000, act: 0, stg: stages[5], ag: agents[0], notes: 'Proposal documents submitted, awaiting medical check.', next: daysFromToday(2), daysAgo: 1, mKey: monthKey, issued: false },
    { id: 'lead_demo_03', name: 'Kavitha Sharma', mobile: '9000030003', area: 'Hitech City', occ: 'Dentist', src: sources[4], prd: products[2], exp: 120000, act: 0, stg: stages[4], ag: agents[0], notes: 'Joint presentation requested with DO.', next: daysFromToday(1), daysAgo: 3, mKey: monthKey, issued: false },
    { id: 'lead_demo_04', name: 'Nikhil Varma', mobile: '9000030004', area: 'Madhapur', occ: 'Chartered Accountant', src: sources[1], prd: products[3], exp: 150000, act: 0, stg: stages[2], ag: agents[0], notes: 'Initial meeting completed; waiting for spouse review.', next: daysFromToday(-3), daysAgo: 19, mKey: prevMonthKey, issued: false },
    { id: 'lead_demo_05', name: 'Deepa Joshi', mobile: '9000030005', area: 'Kukatpally', occ: 'School Principal', src: sources[2], prd: products[4], exp: 60000, act: 0, stg: stages[0], ag: agents[0], notes: 'Walk-in inquiry about periodic payout options.', next: daysFromToday(3), daysAgo: 0, mKey: monthKey, issued: false },
    { id: 'lead_demo_06', name: 'Ramesh Babu', mobile: '9000030006', area: 'Miyapur', occ: 'Retail Owner', src: sources[1], prd: products[0], exp: 50000, act: 0, stg: stages[7], ag: agents[0], notes: 'Postponed purchase indefinitely due to expansion.', next: '', daysAgo: 24, mKey: prevMonthKey, issued: false },

    // Agent A2 (4 leads)
    { id: 'lead_demo_07', name: 'Sneha Chatterjee', mobile: '9000030007', area: 'Gachibowli', occ: 'Data Scientist', src: sources[0], prd: products[1], exp: 55000, act: 54000, stg: stages[6], ag: agents[1], notes: 'Annual term shield issued.', next: '', daysAgo: 4, mKey: monthKey, issued: true },
    { id: 'lead_demo_08', name: 'Manoj Tiwari', mobile: '9000030008', area: 'Financial District', occ: 'VP Operations', src: sources[4], prd: products[3], exp: 220000, act: 0, stg: stages[3], ag: agents[1], notes: 'Comparing annuity payout timelines.', next: daysFromToday(4), daysAgo: 2, mKey: monthKey, issued: false },
    { id: 'lead_demo_09', name: 'Pooja Malhotra', mobile: '9000030009', area: 'Jubilee Hills', occ: 'Interior Designer', src: sources[3], prd: products[2], exp: 95000, act: 0, stg: stages[1], ag: agents[1], notes: 'Called once; asked to reconnect next week.', next: daysFromToday(-5), daysAgo: 17, mKey: prevMonthKey, issued: false },
    { id: 'lead_demo_10', name: 'Harish Gowda', mobile: '9000030010', area: 'Gachibowli', occ: 'Civil Engineer', src: sources[2], prd: products[0], exp: 75000, act: 0, stg: stages[0], ag: agents[1], notes: 'New referral lead awaiting first call.', next: daysFromToday(1), daysAgo: 1, mKey: monthKey, issued: false },

    // Agent B1 (4 leads — isolated under DO-B!)
    { id: 'lead_demo_11', name: 'Arvind Subramanian', mobile: '9000030011', area: 'Jayanagar', occ: 'Cardiologist', src: sources[0], prd: products[3], exp: 300000, act: 295000, stg: stages[6], ag: agents[2], notes: 'Issued retirement corpus plan.', next: '', daysAgo: 5, mKey: monthKey, issued: true },
    { id: 'lead_demo_12', name: 'Divya Krishnan', mobile: '9000030012', area: 'Indiranagar', occ: 'UX Director', src: sources[3], prd: products[1], exp: 48000, act: 48000, stg: stages[6], ag: agents[2], notes: 'Term plan issued.', next: '', daysAgo: 6, mKey: monthKey, issued: true },
    { id: 'lead_demo_13', name: 'Siddharth Hegde', mobile: '9000030013', area: 'JP Nagar', occ: 'Founder', src: sources[4], prd: products[0], exp: 180000, act: 0, stg: stages[5], ag: agents[2], notes: 'Reviewing final benefit illustration.', next: daysFromToday(2), daysAgo: 2, mKey: monthKey, issued: false },
    { id: 'lead_demo_14', name: 'Lakshmi Narayanan', mobile: '9000030014', area: 'Banashankari', occ: 'Professor', src: sources[1], prd: products[4], exp: 65000, act: 0, stg: stages[3], ag: agents[2], notes: 'Follow up pending for over two weeks.', next: daysFromToday(-8), daysAgo: 21, mKey: prevMonthKey, issued: false },
  ];

  const CHUNK_SIZE = 2;
  for (let i = 0; i < sampleLeads.length; i += CHUNK_SIZE) {
    const chunk = sampleLeads.slice(i, i + CHUNK_SIZE);
    const leadBatch = writeBatch(db);
    let leadWrites = 0;
    for (const l of chunk) {
      const lockId = `${l.ag.doId}_${l.mobile}`;
      if (!(await docExists('leads', l.id)) && !(await docExists('team_mobiles', lockId))) {
        leadBatch.set(doc(db, 'team_mobiles', lockId), {
          doId: l.ag.doId,
          mobile: l.mobile,
          leadId: l.id,
          createdAt: serverTimestamp(),
        });
        leadBatch.set(doc(db, 'leads', l.id), {
          id: l.id,
          customerName: l.name,
          mobile: l.mobile,
          area: l.area,
          occupation: l.occ,
          sourceId: l.src.id,
          sourceName: l.src.name,
          productId: l.prd.id,
          productName: l.prd.name,
          expectedPremium: l.exp,
          actualPremium: l.act,
          stageId: l.stg.id,
          stageName: l.stg.name,
          stageCategory: l.stg.category,
          notes: l.notes,
          nextFollowUpDate: l.next,
          assignedAgentId: l.ag.id,
          assignedAgentName: l.ag.name,
          doId: l.ag.doId,
          doName: l.ag.doName,
          createdByUid: actor.uid,
          idempotencyKey: l.id,
          istMonthKey: l.mKey,
          issuedAt: l.issued ? new Date().toISOString() : '',
          issuedMonthKey: l.issued ? monthKey : '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastActivityAt: l.daysAgo === 0 ? serverTimestamp() : daysAgoTimestamp(l.daysAgo),
        });
        leadWrites += 2;
      }
      if (!(await docExists('lead_stage_history', `lsh_${l.id}_init`))) {
        leadBatch.set(doc(db, 'lead_stage_history', `lsh_${l.id}_init`), {
          id: `lsh_${l.id}_init`,
          leadId: l.id,
          doId: l.ag.doId,
          assignedAgentId: l.ag.id,
          fromStageId: '',
          fromStageName: 'Created',
          toStageId: l.stg.id,
          toStageName: l.stg.name,
          changedByUid: actor.uid,
          changedByName: actor.fullName,
          note: 'Initial stage recorded.',
          istMonthKey: l.mKey,
          createdAt: serverTimestamp(),
        });
        leadWrites++;
      }
    }
    if (leadWrites > 0) {
      try {
        await leadBatch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `seed_leads_${i}`);
      }
    }
  }

  // Separate small batches so each commit stays well under Firestore's 20-lookup rule limit
  const targets = [
    { id: `agent_a1_${monthKey}`, agentId: 'agent_a1', agentName: 'Priya Nair', doId: 'do_a', monthKey, leadsTarget: 12, meetingsTarget: 8, policiesTarget: 4, premiumTarget: 250000 },
    { id: `agent_a2_${monthKey}`, agentId: 'agent_a2', agentName: 'Vikram Deshmukh', doId: 'do_a', monthKey, leadsTarget: 10, meetingsTarget: 6, policiesTarget: 3, premiumTarget: 180000 },
    { id: `agent_b1_${monthKey}`, agentId: 'agent_b1', agentName: 'Suresh Menon', doId: 'do_b', monthKey, leadsTarget: 10, meetingsTarget: 6, policiesTarget: 4, premiumTarget: 350000 },
  ];
  const targetsBatch = writeBatch(db);
  let targetWrites = 0;
  for (const t of targets) {
    if (!(await docExists('monthly_targets', t.id))) {
      targetsBatch.set(doc(db, 'monthly_targets', t.id), {
        ...t,
        setByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      targetWrites++;
    }
  }
  if (targetWrites > 0) {
    try {
      await targetsBatch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'seed_targets');
    }
  }

  const visits = [
    { id: 'vis_demo_01', leadId: 'lead_demo_01', leadName: 'Ananya Reddy', doId: 'do_a', agentId: 'agent_a1', agentName: 'Priya Nair', visitDate: daysFromToday(-2), location: 'Madhapur', summary: 'Completed policy documentation and KYC handover.', outcome: 'Proceeded to Policy Issued' },
    { id: 'vis_demo_02', leadId: 'lead_demo_03', leadName: 'Kavitha Sharma', doId: 'do_a', agentId: 'agent_a1', agentName: 'Priya Nair', visitDate: daysFromToday(-1), location: 'Hitech City', summary: 'Explained child education milestone payouts.', outcome: 'Requested joint DO session' },
    { id: 'vis_demo_03', leadId: 'lead_demo_07', leadName: 'Sneha Chatterjee', doId: 'do_a', agentId: 'agent_a2', agentName: 'Vikram Deshmukh', visitDate: daysFromToday(-4), location: 'Gachibowli', summary: 'Finalized term cover options.', outcome: 'Application approved' },
    { id: 'vis_demo_04', leadId: 'lead_demo_11', leadName: 'Arvind Subramanian', doId: 'do_b', agentId: 'agent_b1', agentName: 'Suresh Menon', visitDate: daysFromToday(-3), location: 'Jayanagar', summary: 'Reviewed retirement corpus projection.', outcome: 'Policy issued' },
  ];
  const visitsBatch = writeBatch(db);
  let visitWrites = 0;
  for (const v of visits) {
    if (!(await docExists('agent_visits', v.id))) {
      visitsBatch.set(doc(db, 'agent_visits', v.id), {
        ...v,
        istMonthKey: monthKey,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
      });
      visitWrites++;
    }
  }
  if (visitWrites > 0) {
    try {
      await visitsBatch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'seed_visits');
    }
  }

  const followUps = [
    { id: 'fu_demo_01', leadId: 'lead_demo_02', leadName: 'Karthik Rao', doId: 'do_a', agentId: 'agent_a1', agentName: 'Priya Nair', scheduledDate: daysFromToday(2), scheduledTime: '11:00', purpose: 'Confirm medical appointment completion', status: 'pending' },
    { id: 'fu_demo_02', leadId: 'lead_demo_03', leadName: 'Kavitha Sharma', doId: 'do_a', agentId: 'agent_a1', agentName: 'Priya Nair', scheduledDate: daysFromToday(1), scheduledTime: '15:30', purpose: 'Share revised child plan schedule', status: 'pending' },
    { id: 'fu_demo_03', leadId: 'lead_demo_05', leadName: 'Deepa Joshi', doId: 'do_a', agentId: 'agent_a1', agentName: 'Priya Nair', scheduledDate: daysFromToday(3), scheduledTime: '10:30', purpose: 'Introductory call on money back plan', status: 'pending' },
    { id: 'fu_demo_04', leadId: 'lead_demo_08', leadName: 'Manoj Tiwari', doId: 'do_a', agentId: 'agent_a2', agentName: 'Vikram Deshmukh', scheduledDate: daysFromToday(4), scheduledTime: '16:00', purpose: 'Compare pension payout tables', status: 'pending' },
    { id: 'fu_demo_05', leadId: 'lead_demo_13', leadName: 'Siddharth Hegde', doId: 'do_b', agentId: 'agent_b1', agentName: 'Suresh Menon', scheduledDate: daysFromToday(2), scheduledTime: '12:00', purpose: 'Collect signed proposal annexure', status: 'pending' },
  ];
  const followUpsBatch = writeBatch(db);
  let followUpWrites = 0;
  for (const f of followUps) {
    if (!(await docExists('follow_ups', f.id))) {
      followUpsBatch.set(doc(db, 'follow_ups', f.id), {
        ...f,
        outcome: '',
        istMonthKey: monthKey,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      followUpWrites++;
    }
  }
  if (followUpWrites > 0) {
    try {
      await followUpsBatch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'seed_followups');
    }
  }

  const meetings = [
    { id: 'mtg_demo_01', agentId: 'agent_a1', agentName: 'Priya Nair', doId: 'do_a', recipientRole: 'do', recipientId: 'do_a', leadId: 'lead_demo_03', leadName: 'Kavitha Sharma', meetingDate: daysFromToday(1), meetingTime: '17:00', purpose: 'Joint DO consultation for Child Education plan', status: 'pending', outcome: '' },
    { id: 'mtg_demo_02', agentId: 'agent_a1', agentName: 'Priya Nair', doId: 'do_a', recipientRole: 'do', recipientId: 'do_a', leadId: 'lead_demo_01', leadName: 'Ananya Reddy', meetingDate: daysFromToday(-3), meetingTime: '11:30', purpose: 'Pre-issuance underwriting review', status: 'completed', outcome: 'Approved all documents for issuance.' },
    { id: 'mtg_demo_03', agentId: 'agent_a2', agentName: 'Vikram Deshmukh', doId: 'do_a', recipientRole: 'master_admin', recipientId: 'master_admin', leadId: 'lead_demo_08', leadName: 'Manoj Tiwari', meetingDate: daysFromToday(2), meetingTime: '14:00', purpose: 'High-value annuity case structuring guidance', status: 'pending', outcome: '' },
    { id: 'mtg_demo_04', agentId: 'agent_b1', agentName: 'Suresh Menon', doId: 'do_b', recipientRole: 'do', recipientId: 'do_b', leadId: 'lead_demo_13', leadName: 'Siddharth Hegde', meetingDate: daysFromToday(3), meetingTime: '10:00', purpose: 'Final proposal sign-off discussion', status: 'accepted', outcome: '' },
  ];
  const metaBatch = writeBatch(db);
  let metaWrites = 0;
  for (const m of meetings) {
    if (!(await docExists('meeting_requests', m.id))) {
      metaBatch.set(doc(db, 'meeting_requests', m.id), {
        ...m,
        rescheduledDate: '',
        rescheduledTime: '',
        declineReason: '',
        istMonthKey: monthKey,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      metaWrites++;
    }
  }

  if (!(await docExists('lead_notes', 'note_demo_01'))) {
    metaBatch.set(doc(db, 'lead_notes', 'note_demo_01'), {
      id: 'note_demo_01',
      leadId: 'lead_demo_02',
      doId: 'do_a',
      assignedAgentId: 'agent_a1',
      authorUid: actor.uid,
      authorName: 'Priya Nair',
      content: 'Customer prefers morning calls after 10:30 AM IST. Confirm nominee details before next meeting.',
      createdAt: serverTimestamp(),
    });
    metaWrites++;
  }

  if (!(await docExists('audit_logs', 'aud_seed_init'))) {
    metaBatch.set(doc(db, 'audit_logs', 'aud_seed_init'), {
      id: 'aud_seed_init',
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRole: 'master_admin',
      action: 'seed_initialized',
      entityType: 'app_meta',
      entityId: 'seed_state',
      doId: '',
      summary: 'Initialized LeadTrack sample organization data (2 DOs, 3 agents, 14 fictional leads).',
      createdAt: serverTimestamp(),
    });
    metaWrites++;
  }

  metaBatch.set(doc(db, 'app_meta', 'seed_state'), {
    id: 'seed_state',
    seeded: true,
    seededBy: actor.uid,
    schemaVersion: 1,
    updatedAt: serverTimestamp(),
  });
  metaWrites++;

  if (metaWrites > 0) {
    try {
      await metaBatch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'seed_meta');
    }
  }
}
