import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase.ts';
import type {
  Agent,
  AgentVisit,
  AuditLog,
  DevelopmentOfficer,
  FollowUp,
  FollowUpStatus,
  Lead,
  LeadNote,
  LeadSource,
  LeadStage,
  LeadStageHistory,
  MeetingRequest,
  MonthlyTarget,
  OfflineLeadDraft,
  Product,
  Profile,
  StageCategory,
  UserRole,
} from '../types/index.ts';
import { getISTMonthKey } from '../utils/ist.ts';

function slugId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function cleanOptional<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export async function writeAuditLog(params: {
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  doId?: string;
  summary: string;
}): Promise<void> {
  const id = slugId('aud');
  try {
    await setDoc(
      doc(db, 'audit_logs', id),
      cleanOptional({
        id,
        actorUid: params.actorUid,
        actorName: params.actorName.slice(0, 120),
        actorRole: params.actorRole,
        action: params.action.slice(0, 64),
        entityType: params.entityType.slice(0, 64),
        entityId: params.entityId,
        doId: params.doId || '',
        summary: params.summary.slice(0, 500),
        createdAt: serverTimestamp(),
      })
    );
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

export async function ensureUserProfile(user: {
  uid: string;
  email: string | null;
  displayName: string | null;
}): Promise<Profile | null> {
  const email = (user.email || '').toLowerCase();
  if (!email) return null;

  const profileRef = doc(db, 'profiles', user.uid);
  try {
    const snap = await getDoc(profileRef);
    if (snap.exists()) {
      return snap.data() as Profile;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `profiles/${user.uid}`);
  }

  // Bootstrapped Master Admin account
  if (email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    const profile: Record<string, unknown> = {
      uid: user.uid,
      email,
      fullName: (user.displayName || 'Master Admin').slice(0, 120),
      role: 'master_admin',
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(profileRef, profile);
      const created = await getDoc(profileRef);
      return created.data() as Profile;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `profiles/${user.uid}`);
    }
  }

  // Check if user has a pre-authorized role invite
  let inviteSnap;
  try {
    inviteSnap = await getDoc(doc(db, 'role_invites', email));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `role_invites/${email}`);
  }
  if (!inviteSnap.exists()) {
    return null; // No public self-registration allowed
  }

  const invite = inviteSnap.data() as {
    email: string;
    fullName: string;
    role: UserRole;
    doId?: string;
    agentId?: string;
    isActive: boolean;
  };
  const profile: Record<string, unknown> = cleanOptional({
    uid: user.uid,
    email,
    fullName: (invite.fullName || user.displayName || 'Team Member').slice(0, 120),
    role: invite.role,
    doId: invite.doId,
    agentId: invite.agentId,
    isActive: invite.isActive,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(profileRef, profile);
    const created = await getDoc(profileRef);
    return created.data() as Profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `profiles/${user.uid}`);
  }
}

export interface OrgSnapshot {
  dos: DevelopmentOfficer[];
  agents: Agent[];
  leads: Lead[];
  stages: LeadStage[];
  products: Product[];
  sources: LeadSource[];
  visits: AgentVisit[];
  followUps: FollowUp[];
  meetings: MeetingRequest[];
  targets: MonthlyTarget[];
  auditLogs: AuditLog[];
  isSeeded: boolean;
}

export async function fetchWorkspaceData(profile: Profile): Promise<OrgSnapshot> {
  const isAdmin = profile.role === 'master_admin';
  const isDO = profile.role === 'do';
  const doId = profile.doId || '';
  const agentId = profile.agentId || '';

  const safeList = async <T>(col: string, constraints: Parameters<typeof query>[1][]): Promise<T[]> => {
    try {
      const q = query(collection(db, col), ...constraints);
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as T);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, col);
    }
  };

  const metaCheck = async (): Promise<boolean> => {
    try {
      const snap = await getDoc(doc(db, 'app_meta', 'seed_state'));
      return snap.exists() && Boolean((snap.data() as { seeded?: boolean }).seeded);
    } catch {
      return false;
    }
  };

  const [isSeeded, stages, products, sources] = await Promise.all([
    metaCheck(),
    safeList<LeadStage>('lead_stages', [limit(50)]),
    safeList<Product>('products', [limit(100)]),
    safeList<LeadSource>('lead_sources', [limit(100)]),
  ]);

  let dos: DevelopmentOfficer[] = [];
  let agents: Agent[] = [];
  let leads: Lead[] = [];
  let visits: AgentVisit[] = [];
  let followUps: FollowUp[] = [];
  let meetings: MeetingRequest[] = [];
  let targets: MonthlyTarget[] = [];
  let auditLogs: AuditLog[] = [];

  if (isAdmin) {
    [dos, agents, leads, visits, followUps, meetings, targets, auditLogs] = await Promise.all([
      safeList<DevelopmentOfficer>('development_officers', [limit(100)]),
      safeList<Agent>('agents', [limit(250)]),
      safeList<Lead>('leads', [limit(500)]),
      safeList<AgentVisit>('agent_visits', [limit(500)]),
      safeList<FollowUp>('follow_ups', [limit(500)]),
      safeList<MeetingRequest>('meeting_requests', [limit(300)]),
      safeList<MonthlyTarget>('monthly_targets', [limit(300)]),
      safeList<AuditLog>('audit_logs', [limit(150)]),
    ]);
  } else if (isDO && doId) {
    [dos, agents, leads, visits, followUps, meetings, targets, auditLogs] = await Promise.all([
      safeList<DevelopmentOfficer>('development_officers', [where('id', '==', doId), limit(5)]),
      safeList<Agent>('agents', [where('doId', '==', doId), limit(100)]),
      safeList<Lead>('leads', [where('doId', '==', doId), limit(500)]),
      safeList<AgentVisit>('agent_visits', [where('doId', '==', doId), limit(500)]),
      safeList<FollowUp>('follow_ups', [where('doId', '==', doId), limit(500)]),
      safeList<MeetingRequest>('meeting_requests', [
        where('doId', '==', doId),
        where('recipientRole', '==', 'do'),
        limit(300),
      ]),
      safeList<MonthlyTarget>('monthly_targets', [where('doId', '==', doId), limit(300)]),
      safeList<AuditLog>('audit_logs', [where('doId', '==', doId), limit(100)]),
    ]);
  } else if (doId && agentId) {
    [dos, agents, leads, visits, followUps, meetings, targets] = await Promise.all([
      safeList<DevelopmentOfficer>('development_officers', [where('id', '==', doId), limit(5)]),
      safeList<Agent>('agents', [where('id', '==', agentId), limit(5)]),
      safeList<Lead>('leads', [
        where('doId', '==', doId),
        where('assignedAgentId', '==', agentId),
        limit(500),
      ]),
      safeList<AgentVisit>('agent_visits', [
        where('doId', '==', doId),
        where('agentId', '==', agentId),
        limit(500),
      ]),
      safeList<FollowUp>('follow_ups', [
        where('doId', '==', doId),
        where('agentId', '==', agentId),
        limit(500),
      ]),
      safeList<MeetingRequest>('meeting_requests', [
        where('doId', '==', doId),
        where('agentId', '==', agentId),
        limit(300),
      ]),
      safeList<MonthlyTarget>('monthly_targets', [
        where('doId', '==', doId),
        where('agentId', '==', agentId),
        limit(100),
      ]),
    ]);
  }

  return {
    dos,
    agents,
    leads,
    stages: [...stages].sort((a, b) => a.sortOrder - b.sortOrder),
    products: [...products].sort((a, b) => a.sortOrder - b.sortOrder),
    sources: [...sources].sort((a, b) => a.sortOrder - b.sortOrder),
    visits,
    followUps,
    meetings,
    targets,
    auditLogs,
    isSeeded,
  };
}

export async function fetchLeadDetails(
  leadId: string,
  viewerScope?: { role: UserRole; doId?: string; agentId?: string }
): Promise<{
  lead: Lead | null;
  history: LeadStageHistory[];
  notes: LeadNote[];
  visits: AgentVisit[];
  followUps: FollowUp[];
}> {
  const leadSnap = await getDoc(doc(db, 'leads', leadId));
  if (!leadSnap.exists()) {
    return { lead: null, history: [], notes: [], visits: [], followUps: [] };
  }
  const lead = leadSnap.data() as Lead;
  const isAgentViewer = viewerScope?.role === 'agent';
  const agentFilterId = viewerScope?.agentId || lead.assignedAgentId;

  const historyConstraints = isAgentViewer
    ? [where('leadId', '==', leadId), where('doId', '==', lead.doId), where('assignedAgentId', '==', agentFilterId), limit(100)]
    : [where('leadId', '==', leadId), where('doId', '==', lead.doId), limit(100)];

  const notesConstraints = isAgentViewer
    ? [where('leadId', '==', leadId), where('doId', '==', lead.doId), where('assignedAgentId', '==', agentFilterId), limit(100)]
    : [where('leadId', '==', leadId), where('doId', '==', lead.doId), limit(100)];

  const visitsConstraints = isAgentViewer
    ? [where('leadId', '==', leadId), where('doId', '==', lead.doId), where('agentId', '==', agentFilterId), limit(100)]
    : [where('leadId', '==', leadId), where('doId', '==', lead.doId), limit(100)];

  const fuConstraints = isAgentViewer
    ? [where('leadId', '==', leadId), where('doId', '==', lead.doId), where('agentId', '==', agentFilterId), limit(100)]
    : [where('leadId', '==', leadId), where('doId', '==', lead.doId), limit(100)];

  const [histSnap, notesSnap, visitsSnap, fuSnap] = await Promise.all([
    getDocs(query(collection(db, 'lead_stage_history'), ...historyConstraints)),
    getDocs(query(collection(db, 'lead_notes'), ...notesConstraints)),
    getDocs(query(collection(db, 'agent_visits'), ...visitsConstraints)),
    getDocs(query(collection(db, 'follow_ups'), ...fuConstraints)),
  ]);

  return {
    lead,
    history: histSnap.docs.map((d) => d.data() as LeadStageHistory),
    notes: notesSnap.docs.map((d) => d.data() as LeadNote),
    visits: visitsSnap.docs.map((d) => d.data() as AgentVisit),
    followUps: fuSnap.docs.map((d) => d.data() as FollowUp),
  };
}

export async function createLeadAtomic(params: {
  idempotencyKey?: string;
  customerName: string;
  mobile: string;
  area: string;
  occupation?: string;
  source: LeadSource;
  product: Product;
  expectedPremium: number;
  notes?: string;
  nextFollowUpDate?: string;
  firstStage: LeadStage;
  assignedAgent: Agent;
  doName: string;
  actor: Profile;
  istMonthKey?: string;
}): Promise<{ id: string; alreadyExisted: boolean }> {
  const mobile = params.mobile.trim();
  const lockId = `${params.assignedAgent.doId}_${mobile}`;
  const leadId = params.idempotencyKey ? `lead_${params.idempotencyKey}` : slugId('lead');

  // Exactly-once idempotency check for offline sync retries (TC25)
  if (params.idempotencyKey) {
    try {
      const existingLead = await getDoc(doc(db, 'leads', leadId));
      if (existingLead.exists()) {
        return { id: leadId, alreadyExisted: true };
      }
    } catch {
      // Proceed to batch create if doc does not exist
    }
  }

  // Team-scoped duplicate mobile check (never exposes other agent's lead details or notes)
  try {
    const lockSnap = await getDoc(doc(db, 'team_mobiles', lockId));
    if (lockSnap.exists()) {
      throw new Error('DUPLICATE_MOBILE_TEAM');
    }
  } catch (err) {
    if (err instanceof Error && err.message === 'DUPLICATE_MOBILE_TEAM') throw err;
    // Let atomic writeBatch below enforce existence check via Firestore rules
  }

  const monthKey = params.istMonthKey || getISTMonthKey(new Date());
  const histId = slugId('lsh');
  const batch = writeBatch(db);

  batch.set(doc(db, 'team_mobiles', lockId), {
    doId: params.assignedAgent.doId,
    mobile,
    leadId,
    createdAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'leads', leadId),
    cleanOptional({
      id: leadId,
      customerName: params.customerName.trim().slice(0, 120),
      mobile,
      area: params.area.trim().slice(0, 100),
      occupation: (params.occupation || '').trim().slice(0, 100),
      sourceId: params.source.id,
      sourceName: params.source.name.slice(0, 80),
      productId: params.product.id,
      productName: params.product.name.slice(0, 120),
      expectedPremium: Math.max(0, Number(params.expectedPremium) || 0),
      actualPremium: 0,
      stageId: params.firstStage.id,
      stageName: params.firstStage.name.slice(0, 64),
      stageCategory: params.firstStage.category,
      notes: (params.notes || '').trim().slice(0, 2000),
      nextFollowUpDate: params.nextFollowUpDate || '',
      assignedAgentId: params.assignedAgent.id,
      assignedAgentName: params.assignedAgent.name.slice(0, 120),
      doId: params.assignedAgent.doId,
      doName: params.doName.slice(0, 120),
      createdByUid: params.actor.uid,
      idempotencyKey: params.idempotencyKey || leadId,
      istMonthKey: monthKey,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastActivityAt: serverTimestamp(),
    })
  );

  batch.set(
    doc(db, 'lead_stage_history', histId),
    cleanOptional({
      id: histId,
      leadId,
      doId: params.assignedAgent.doId,
      assignedAgentId: params.assignedAgent.id,
      fromStageId: '',
      fromStageName: 'Created',
      toStageId: params.firstStage.id,
      toStageName: params.firstStage.name,
      changedByUid: params.actor.uid,
      changedByName: params.actor.fullName.slice(0, 120),
      note: 'Lead created in initial stage.',
      istMonthKey: monthKey,
      createdAt: serverTimestamp(),
    })
  );

  try {
    await batch.commit();
  } catch (err) {
    if (err instanceof Error && (err.message.includes('permission-denied') || err.message.includes('Missing or insufficient permissions'))) {
      // Check if duplicate lock caused rejection
      try {
        const check = await getDoc(doc(db, 'team_mobiles', lockId));
        if (check.exists()) throw new Error('DUPLICATE_MOBILE_TEAM');
      } catch (inner) {
        if (inner instanceof Error && inner.message === 'DUPLICATE_MOBILE_TEAM') throw inner;
      }
    }
    handleFirestoreError(err, OperationType.CREATE, `leads/${leadId}`);
  }

  return { id: leadId, alreadyExisted: false };
}

export async function syncOfflineDraft(
  draft: OfflineLeadDraft,
  firstStage: LeadStage,
  actor: Profile
): Promise<{ id: string; alreadyExisted: boolean }> {
  return createLeadAtomic({
    idempotencyKey: draft.idempotencyKey,
    customerName: draft.customerName,
    mobile: draft.mobile,
    area: draft.area,
    occupation: draft.occupation,
    source: {
      id: draft.sourceId,
      name: draft.sourceName,
      sortOrder: 0,
      isActive: true,
    },
    product: {
      id: draft.productId,
      name: draft.productName,
      sortOrder: 0,
      isActive: true,
    },
    expectedPremium: draft.expectedPremium,
    notes: draft.notes,
    nextFollowUpDate: draft.nextFollowUpDate,
    firstStage,
    assignedAgent: {
      id: draft.assignedAgentId,
      name: draft.assignedAgentName,
      code: '',
      email: actor.email,
      doId: draft.doId,
      doName: draft.doName,
      mobile: '9000000000',
      isActive: true,
    },
    doName: draft.doName,
    actor,
    istMonthKey: draft.istMonthKey,
  });
}

export async function changeLeadStage(params: {
  lead: Lead;
  newStage: LeadStage;
  actualPremium?: number;
  note?: string;
  actor: Profile;
}): Promise<void> {
  const { lead, newStage, actor } = params;
  const histId = slugId('lsh');
  const monthKey = getISTMonthKey(new Date());
  const isWon = newStage.category === 'won';
  const wasWon = lead.stageCategory === 'won';
  const nextActualPremium = isWon
    ? Math.max(0, Number(params.actualPremium ?? lead.actualPremium) || 0)
    : wasWon
      ? 0 // Moving an issued policy backwards resets its issued actual premium attribution
      : lead.actualPremium || 0;

  const batch = writeBatch(db);
  batch.update(doc(db, 'leads', lead.id), {
    stageId: newStage.id,
    stageName: newStage.name,
    stageCategory: newStage.category,
    actualPremium: nextActualPremium,
    issuedAt: isWon ? new Date().toISOString() : '',
    issuedMonthKey: isWon ? monthKey : '',
    updatedAt: serverTimestamp(),
    lastActivityAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'lead_stage_history', histId),
    cleanOptional({
      id: histId,
      leadId: lead.id,
      doId: lead.doId,
      assignedAgentId: lead.assignedAgentId,
      fromStageId: lead.stageId,
      fromStageName: lead.stageName,
      toStageId: newStage.id,
      toStageName: newStage.name,
      changedByUid: actor.uid,
      changedByName: actor.fullName.slice(0, 120),
      note: (params.note || (isWon ? `Policy issued (actual annual premium: Rs. ${nextActualPremium})` : '')).slice(0, 500),
      istMonthKey: monthKey,
      createdAt: serverTimestamp(),
    })
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `leads/${lead.id}`);
  }
}

export async function updateLeadFields(params: {
  leadId: string;
  updates: {
    customerName?: string;
    area?: string;
    occupation?: string;
    sourceId?: string;
    sourceName?: string;
    productId?: string;
    productName?: string;
    expectedPremium?: number;
    actualPremium?: number;
    notes?: string;
    nextFollowUpDate?: string;
  };
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'leads', params.leadId), {
      ...cleanOptional(params.updates as Record<string, unknown>),
      updatedAt: serverTimestamp(),
      lastActivityAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `leads/${params.leadId}`);
  }
}

export async function addLeadNote(params: {
  lead: Lead;
  content: string;
  actor: Profile;
}): Promise<void> {
  const noteId = slugId('note');
  const batch = writeBatch(db);
  batch.set(doc(db, 'lead_notes', noteId), {
    id: noteId,
    leadId: params.lead.id,
    doId: params.lead.doId,
    assignedAgentId: params.lead.assignedAgentId,
    authorUid: params.actor.uid,
    authorName: params.actor.fullName.slice(0, 120),
    content: params.content.trim().slice(0, 2000),
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'leads', params.lead.id), {
    updatedAt: serverTimestamp(),
    lastActivityAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `lead_notes/${noteId}`);
  }
}

export async function logAgentVisit(params: {
  lead: Lead;
  visitDate: string;
  location: string;
  summary: string;
  outcome: string;
  actor: Profile;
}): Promise<void> {
  const visitId = slugId('vis');
  const monthKey = params.visitDate.slice(0, 7);
  const batch = writeBatch(db);
  batch.set(doc(db, 'agent_visits', visitId), {
    id: visitId,
    leadId: params.lead.id,
    leadName: params.lead.customerName.slice(0, 120),
    doId: params.lead.doId,
    agentId: params.lead.assignedAgentId,
    agentName: (params.lead.assignedAgentName || params.actor.fullName).slice(0, 120),
    visitDate: params.visitDate,
    location: params.location.trim().slice(0, 160),
    summary: params.summary.trim().slice(0, 1000),
    outcome: params.outcome.trim().slice(0, 500),
    istMonthKey: monthKey,
    createdByUid: params.actor.uid,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'leads', params.lead.id), {
    updatedAt: serverTimestamp(),
    lastActivityAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `agent_visits/${visitId}`);
  }
}

export async function scheduleFollowUp(params: {
  lead: Lead;
  scheduledDate: string;
  scheduledTime?: string;
  purpose: string;
  actor: Profile;
}): Promise<void> {
  const fuId = slugId('fu');
  const monthKey = params.scheduledDate.slice(0, 7);
  const batch = writeBatch(db);
  batch.set(doc(db, 'follow_ups', fuId), {
    id: fuId,
    leadId: params.lead.id,
    leadName: params.lead.customerName.slice(0, 120),
    doId: params.lead.doId,
    agentId: params.lead.assignedAgentId,
    agentName: (params.lead.assignedAgentName || params.actor.fullName).slice(0, 120),
    scheduledDate: params.scheduledDate,
    scheduledTime: params.scheduledTime || '10:00',
    purpose: params.purpose.trim().slice(0, 500),
    status: 'pending',
    outcome: '',
    istMonthKey: monthKey,
    createdByUid: params.actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'leads', params.lead.id), {
    nextFollowUpDate: params.scheduledDate,
    updatedAt: serverTimestamp(),
    lastActivityAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `follow_ups/${fuId}`);
  }
}

export async function updateFollowUpStatus(params: {
  followUp: FollowUp;
  status: FollowUpStatus;
  outcome?: string;
}): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'follow_ups', params.followUp.id), {
    status: params.status,
    outcome: (params.outcome || '').trim().slice(0, 500),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'leads', params.followUp.leadId), {
    updatedAt: serverTimestamp(),
    lastActivityAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `follow_ups/${params.followUp.id}`);
  }
}

export async function createMeetingRequest(params: {
  agent: Agent;
  recipientRole: 'do' | 'master_admin';
  recipientId: string;
  lead?: Lead;
  meetingDate: string;
  meetingTime: string;
  purpose: string;
  actor: Profile;
}): Promise<void> {
  const id = slugId('mtg');
  const monthKey = params.meetingDate.slice(0, 7);
  try {
    await setDoc(doc(db, 'meeting_requests', id), {
      id,
      agentId: params.agent.id,
      agentName: params.agent.name.slice(0, 120),
      doId: params.agent.doId,
      recipientRole: params.recipientRole,
      recipientId: params.recipientId,
      leadId: params.lead?.id || '',
      leadName: params.lead?.customerName || '',
      meetingDate: params.meetingDate,
      meetingTime: params.meetingTime,
      rescheduledDate: '',
      rescheduledTime: '',
      purpose: params.purpose.trim().slice(0, 600),
      status: 'pending',
      declineReason: '',
      outcome: '',
      istMonthKey: monthKey,
      createdByUid: params.actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `meeting_requests/${id}`);
  }
}

export async function updateMeetingRequest(params: {
  meetingId: string;
  status: MeetingRequest['status'];
  rescheduledDate?: string;
  rescheduledTime?: string;
  declineReason?: string;
  outcome?: string;
}): Promise<void> {
  if (params.status === 'declined' && (!params.declineReason || params.declineReason.trim().length < 2)) {
    throw new Error('A decline reason (at least 2 characters) is required.');
  }
  if (params.status === 'completed' && (!params.outcome || params.outcome.trim().length < 2)) {
    throw new Error('A meeting outcome (at least 2 characters) is required.');
  }
  if (params.status === 'rescheduled' && (!params.rescheduledDate || !params.rescheduledTime)) {
    throw new Error('Both rescheduled date and time are required.');
  }

  try {
    await updateDoc(doc(db, 'meeting_requests', params.meetingId), {
      ...cleanOptional({
        status: params.status,
        rescheduledDate: params.rescheduledDate,
        rescheduledTime: params.rescheduledTime,
        declineReason: params.declineReason?.trim().slice(0, 500),
        outcome: params.outcome?.trim().slice(0, 1000),
        istMonthKey: params.rescheduledDate ? params.rescheduledDate.slice(0, 7) : undefined,
      }),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `meeting_requests/${params.meetingId}`);
  }
}

export async function upsertMonthlyTarget(params: {
  agent: Agent;
  monthKey: string;
  leadsTarget: number;
  meetingsTarget: number;
  policiesTarget: number;
  premiumTarget: number;
  actor: Profile;
}): Promise<void> {
  const id = `${params.agent.id}_${params.monthKey}`;
  const ref = doc(db, 'monthly_targets', id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        agentName: params.agent.name.slice(0, 120),
        leadsTarget: Math.max(0, Number(params.leadsTarget) || 0),
        meetingsTarget: Math.max(0, Number(params.meetingsTarget) || 0),
        policiesTarget: Math.max(0, Number(params.policiesTarget) || 0),
        premiumTarget: Math.max(0, Number(params.premiumTarget) || 0),
        setByUid: params.actor.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id,
        agentId: params.agent.id,
        agentName: params.agent.name.slice(0, 120),
        doId: params.agent.doId,
        monthKey: params.monthKey,
        leadsTarget: Math.max(0, Number(params.leadsTarget) || 0),
        meetingsTarget: Math.max(0, Number(params.meetingsTarget) || 0),
        policiesTarget: Math.max(0, Number(params.policiesTarget) || 0),
        premiumTarget: Math.max(0, Number(params.premiumTarget) || 0),
        setByUid: params.actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog({
      actorUid: params.actor.uid,
      actorName: params.actor.fullName,
      actorRole: params.actor.role,
      action: 'target_set',
      entityType: 'monthly_targets',
      entityId: id,
      doId: params.agent.doId,
      summary: `Set ${params.monthKey} target for ${params.agent.name}: ${params.policiesTarget} policies, Rs. ${params.premiumTarget}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `monthly_targets/${id}`);
  }
}

export async function createOrUpdateDO(params: {
  existing?: DevelopmentOfficer;
  name: string;
  code: string;
  email: string;
  zone: string;
  mobile: string;
  isActive: boolean;
  agents: Agent[];
  actor: Profile;
}): Promise<void> {
  if (params.existing && !params.isActive) {
    const activeChildren = params.agents.filter((a) => a.doId === params.existing!.id && a.isActive);
    if (activeChildren.length > 0) {
      throw new Error('DO_HAS_ACTIVE_AGENTS');
    }
  }
  const id = params.existing?.id || slugId('do');
  const emailLower = params.email.trim().toLowerCase();
  const batch = writeBatch(db);

  if (params.existing) {
    batch.update(doc(db, 'development_officers', id), {
      name: params.name.trim().slice(0, 120),
      code: params.code.trim().slice(0, 32),
      email: emailLower,
      zone: params.zone.trim().slice(0, 80),
      mobile: params.mobile.trim(),
      isActive: params.isActive,
      updatedAt: serverTimestamp(),
    });
    const invRef = doc(db, 'role_invites', emailLower);
    const invSnap = await getDoc(invRef);
    if (invSnap.exists()) {
      batch.update(invRef, {
        fullName: params.name.trim().slice(0, 120),
        isActive: params.isActive,
        updatedAt: serverTimestamp(),
      });
    }
    // Sync linked DO profile isActive so open sessions lose access immediately upon deactivation
    const profSnap = await getDocs(
      query(collection(db, 'profiles'), where('doId', '==', id), limit(10))
    );
    profSnap.docs.forEach((pd) => {
      const data = pd.data() as Profile;
      if (data.role === 'do') {
        batch.update(doc(db, 'profiles', pd.id), {
          isActive: params.isActive,
          fullName: params.name.trim().slice(0, 120),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } else {
    batch.set(doc(db, 'development_officers', id), {
      id,
      name: params.name.trim().slice(0, 120),
      code: params.code.trim().slice(0, 32),
      email: emailLower,
      zone: params.zone.trim().slice(0, 80),
      mobile: params.mobile.trim(),
      isActive: params.isActive,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'role_invites', emailLower), {
      email: emailLower,
      fullName: params.name.trim().slice(0, 120),
      role: 'do',
      doId: id,
      agentId: '',
      isActive: params.isActive,
      createdByUid: params.actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `development_officers/${id}`);
  }

  await writeAuditLog({
    actorUid: params.actor.uid,
    actorName: params.actor.fullName,
    actorRole: params.actor.role,
    action: params.existing ? 'do_updated' : 'do_created',
    entityType: 'development_officers',
    entityId: id,
    doId: id,
    summary: `${params.existing ? 'Updated' : 'Created'} Development Officer ${params.name} (${params.code})`,
  });
}

export async function createOrUpdateAgent(params: {
  existing?: Agent;
  name: string;
  code: string;
  email: string;
  doId: string;
  doName: string;
  mobile: string;
  area: string;
  isActive: boolean;
  actor: Profile;
}): Promise<void> {
  const id = params.existing?.id || slugId('agent');
  const emailLower = params.email.trim().toLowerCase();
  const batch = writeBatch(db);

  if (params.existing) {
    batch.update(doc(db, 'agents', id), {
      name: params.name.trim().slice(0, 120),
      code: params.code.trim().slice(0, 32),
      email: emailLower,
      ...(params.actor.role === 'master_admin' ? { doId: params.doId, doName: params.doName } : {}),
      mobile: params.mobile.trim(),
      area: params.area.trim().slice(0, 100),
      isActive: params.isActive,
      updatedAt: serverTimestamp(),
    });
    const invRef = doc(db, 'role_invites', emailLower);
    const invSnap = await getDoc(invRef);
    if (invSnap.exists()) {
      batch.update(invRef, {
        fullName: params.name.trim().slice(0, 120),
        ...(params.actor.role === 'master_admin' ? { doId: params.doId } : {}),
        isActive: params.isActive,
        updatedAt: serverTimestamp(),
      });
    }
    // Sync linked profile isActive (and DO team if Master Admin moved agent) so open sessions update immediately (TC04)
    const profSnap = await getDocs(query(collection(db, 'profiles'), where('agentId', '==', id), limit(5)));
    profSnap.docs.forEach((pd) => {
      batch.update(doc(db, 'profiles', pd.id), {
        isActive: params.isActive,
        fullName: params.name.trim().slice(0, 120),
        ...(params.actor.role === 'master_admin' ? { doId: params.doId } : {}),
        updatedAt: serverTimestamp(),
      });
    });
  } else {
    batch.set(doc(db, 'agents', id), {
      id,
      name: params.name.trim().slice(0, 120),
      code: params.code.trim().slice(0, 32),
      email: emailLower,
      doId: params.doId,
      doName: params.doName,
      mobile: params.mobile.trim(),
      area: params.area.trim().slice(0, 100),
      isActive: params.isActive,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'role_invites', emailLower), {
      email: emailLower,
      fullName: params.name.trim().slice(0, 120),
      role: 'agent',
      doId: params.doId,
      agentId: id,
      isActive: params.isActive,
      createdByUid: params.actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `agents/${id}`);
  }

  await writeAuditLog({
    actorUid: params.actor.uid,
    actorName: params.actor.fullName,
    actorRole: params.actor.role,
    action: params.existing ? (params.isActive ? 'agent_updated' : 'agent_deactivated') : 'agent_created',
    entityType: 'agents',
    entityId: id,
    doId: params.doId,
    summary: `${params.existing ? (params.isActive ? 'Updated' : 'Deactivated') : 'Created'} Agent ${params.name} (${params.code})`,
  });
}

export interface MasterAdminInvite {
  email: string;
  fullName: string;
  isActive: boolean;
  isOwner?: boolean;
}

export async function fetchMasterAdminInvites(): Promise<MasterAdminInvite[]> {
  try {
    const q = query(collection(db, 'role_invites'), where('role', '==', 'master_admin'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as { email: string; fullName: string; isActive: boolean };
      return {
        email: data.email,
        fullName: data.fullName,
        isActive: data.isActive,
        isOwner: data.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase(),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'role_invites');
  }
}

export async function createOrUpdateMasterAdmin(params: {
  email: string;
  fullName: string;
  isActive: boolean;
  isEdit: boolean;
  actor: Profile;
}): Promise<void> {
  if (params.actor.role !== 'master_admin') {
    throw new Error('Only Master Admin can manage administrator accounts.');
  }
  const emailLower = params.email.trim().toLowerCase();
  const cleanName = params.fullName.trim().slice(0, 120);
  if (!emailLower || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
    throw new Error('Enter a valid Google email address.');
  }
  if (cleanName.length < 2) {
    throw new Error('Full name must be at least 2 characters.');
  }
  if (!params.isActive && emailLower === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    throw new Error('The primary owner account cannot be deactivated.');
  }
  if (!params.isActive && emailLower === params.actor.email.toLowerCase()) {
    throw new Error('You cannot deactivate your own active administrator account.');
  }

  const invRef = doc(db, 'role_invites', emailLower);
  const invSnap = await getDoc(invRef);
  const batch = writeBatch(db);

  if (invSnap.exists()) {
    const existingData = invSnap.data() as { role?: UserRole };
    if (!params.isEdit && existingData.role && existingData.role !== 'master_admin') {
      throw new Error('This email is already assigned to a DO or Agent account.');
    }
    batch.update(invRef, {
      fullName: cleanName,
      role: 'master_admin',
      doId: '',
      agentId: '',
      isActive: params.isActive,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(invRef, {
      email: emailLower,
      fullName: cleanName,
      role: 'master_admin',
      doId: '',
      agentId: '',
      isActive: params.isActive,
      createdByUid: params.actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Sync any existing live profile so deactivation/reactivation takes effect immediately
  const profSnap = await getDocs(
    query(collection(db, 'profiles'), where('email', '==', emailLower), limit(5))
  );
  profSnap.docs.forEach((pd) => {
    batch.update(doc(db, 'profiles', pd.id), {
      fullName: cleanName,
      role: 'master_admin',
      doId: '',
      agentId: '',
      isActive: params.isActive,
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `role_invites/${emailLower}`);
  }

  const safeEntityId = `admin_${emailLower.replace(/[^a-z0-9]/g, '_').slice(0, 64)}`;
  await writeAuditLog({
    actorUid: params.actor.uid,
    actorName: params.actor.fullName,
    actorRole: params.actor.role,
    action: params.isEdit
      ? params.isActive
        ? 'admin_updated'
        : 'admin_deactivated'
      : 'admin_created',
    entityType: 'role_invites',
    entityId: safeEntityId,
    doId: '',
    summary: `${params.isEdit ? (params.isActive ? 'Updated' : 'Deactivated') : 'Invited'} Master Admin ${cleanName} (${emailLower})`,
  });
}

export async function reassignLeads(params: {
  leadsToMove: Lead[];
  targetAgent: Agent;
  targetDOName: string;
  actor: Profile;
}): Promise<void> {
  const { leadsToMove, targetAgent, targetDOName, actor } = params;
  if (leadsToMove.length === 0) return;

  const isAdmin = actor.role === 'master_admin';

  for (const lead of leadsToMove) {
    const movingAcrossDO = isAdmin && targetAgent.doId !== lead.doId;
    const nextDoId = movingAcrossDO ? targetAgent.doId : lead.doId;

    // Validate duplicate mobile lock if moving to a different DO team
    if (movingAcrossDO) {
      const destLockRef = doc(db, 'team_mobiles', `${nextDoId}_${lead.mobile}`);
      const destLockSnap = await getDoc(destLockRef);
      if (destLockSnap.exists() && (destLockSnap.data() as { leadId?: string }).leadId !== lead.id) {
        throw new Error('DUPLICATE_MOBILE_TEAM');
      }
    }

    const batch = writeBatch(db);

    if (movingAcrossDO) {
      batch.set(doc(db, 'team_mobiles', `${nextDoId}_${lead.mobile}`), {
        doId: nextDoId,
        mobile: lead.mobile,
        leadId: lead.id,
        createdAt: serverTimestamp(),
      });
      batch.delete(doc(db, 'team_mobiles', `${lead.doId}_${lead.mobile}`));
    }

    batch.update(doc(db, 'leads', lead.id), {
      assignedAgentId: targetAgent.id,
      assignedAgentName: targetAgent.name,
      ...(movingAcrossDO ? { doId: nextDoId, doName: targetDOName } : {}),
      updatedAt: serverTimestamp(),
    });

    // Keep immutable stage history & notes readable by the new lead owner (only routing IDs change; author/content/timestamps untouched)
    const [histSnap, notesSnap] = await Promise.all([
      getDocs(query(collection(db, 'lead_stage_history'), where('leadId', '==', lead.id), where('doId', '==', lead.doId), limit(150))),
      getDocs(query(collection(db, 'lead_notes'), where('leadId', '==', lead.id), where('doId', '==', lead.doId), limit(150))),
    ]);

    histSnap.docs.forEach((hd) => {
      batch.update(doc(db, 'lead_stage_history', hd.id), {
        assignedAgentId: targetAgent.id,
        ...(movingAcrossDO ? { doId: nextDoId } : {}),
      });
    });

    notesSnap.docs.forEach((nd) => {
      batch.update(doc(db, 'lead_notes', nd.id), {
        assignedAgentId: targetAgent.id,
        ...(movingAcrossDO ? { doId: nextDoId } : {}),
      });
    });

    // Append permanent reassignment timeline record
    const histId = slugId('lsh');
    batch.set(doc(db, 'lead_stage_history', histId), {
      id: histId,
      leadId: lead.id,
      doId: nextDoId,
      assignedAgentId: targetAgent.id,
      fromStageId: lead.stageId,
      fromStageName: lead.stageName,
      toStageId: lead.stageId,
      toStageName: lead.stageName,
      changedByUid: actor.uid,
      changedByName: actor.fullName.slice(0, 120),
      note: `Lead reassigned from ${lead.assignedAgentName || lead.assignedAgentId} to ${targetAgent.name}.`.slice(0, 500),
      istMonthKey: getISTMonthKey(new Date()),
      createdAt: serverTimestamp(),
    });

    // Log reassignment in immutable audit_logs
    const logId = slugId('aud');
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: actor.uid,
      actorName: actor.fullName.slice(0, 120),
      actorRole: actor.role,
      action: 'lead_reassigned',
      entityType: 'leads',
      entityId: lead.id,
      doId: nextDoId,
      summary: `Reassigned "${lead.customerName}" from ${lead.assignedAgentName || lead.assignedAgentId} to ${targetAgent.name}`,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `leads/${lead.id}`);
    }
  }
}

export async function saveLeadStage(params: {
  existing?: LeadStage;
  name: string;
  category: StageCategory;
  sortOrder: number;
  isActive: boolean;
}): Promise<void> {
  const id = params.existing?.id || slugId('stg');
  try {
    if (params.existing) {
      await updateDoc(doc(db, 'lead_stages', id), {
        name: params.name.trim().slice(0, 64),
        category: params.category,
        sortOrder: params.sortOrder,
        isActive: params.isActive,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'lead_stages', id), {
        id,
        name: params.name.trim().slice(0, 64),
        category: params.category,
        sortOrder: params.sortOrder,
        isActive: params.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `lead_stages/${id}`);
  }
}

export async function reorderStages(stages: LeadStage[]): Promise<void> {
  const batch = writeBatch(db);
  stages.forEach((s, idx) => {
    batch.update(doc(db, 'lead_stages', s.id), {
      sortOrder: idx + 1,
      updatedAt: serverTimestamp(),
    });
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'lead_stages');
  }
}

export async function deleteLeadStageSafely(stageId: string, leads: Lead[]): Promise<void> {
  const inUse = leads.some((l) => l.stageId === stageId);
  if (inUse) {
    throw new Error('STAGE_IN_USE');
  }
  try {
    await deleteDoc(doc(db, 'lead_stages', stageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `lead_stages/${stageId}`);
  }
}

export async function saveProduct(params: {
  existing?: Product;
  name: string;
  category: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
}): Promise<void> {
  const id = params.existing?.id || slugId('prd');
  try {
    if (params.existing) {
      await updateDoc(doc(db, 'products', id), {
        name: params.name.trim().slice(0, 120),
        category: params.category.trim().slice(0, 60),
        description: params.description.trim().slice(0, 400),
        sortOrder: params.sortOrder,
        isActive: params.isActive,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'products', id), {
        id,
        name: params.name.trim().slice(0, 120),
        category: params.category.trim().slice(0, 60),
        description: params.description.trim().slice(0, 400),
        sortOrder: params.sortOrder,
        isActive: params.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `products/${id}`);
  }
}

export async function saveLeadSource(params: {
  existing?: LeadSource;
  name: string;
  sortOrder: number;
  isActive: boolean;
}): Promise<void> {
  const id = params.existing?.id || slugId('src');
  try {
    if (params.existing) {
      await updateDoc(doc(db, 'lead_sources', id), {
        name: params.name.trim().slice(0, 80),
        sortOrder: params.sortOrder,
        isActive: params.isActive,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'lead_sources', id), {
        id,
        name: params.name.trim().slice(0, 80),
        sortOrder: params.sortOrder,
        isActive: params.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `lead_sources/${id}`);
  }
}

export { Timestamp };
