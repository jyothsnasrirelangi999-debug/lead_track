import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'master_admin' | 'do' | 'agent';
export type StageCategory = 'open' | 'won' | 'lost';
export type FollowUpStatus = 'pending' | 'completed' | 'cancelled';
export type MeetingStatus = 'pending' | 'accepted' | 'rescheduled' | 'declined' | 'completed';

export interface Profile {
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  doId?: string;
  agentId?: string;
  mobile?: string;
  isActive: boolean;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface RoleInvite {
  email: string;
  fullName: string;
  role: UserRole;
  doId?: string;
  agentId?: string;
  isActive: boolean;
  createdByUid: string;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface DevelopmentOfficer {
  id: string;
  name: string;
  code: string;
  email: string;
  zone?: string;
  mobile: string;
  isActive: boolean;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface Agent {
  id: string;
  name: string;
  code: string;
  email: string;
  doId: string;
  doName?: string;
  mobile: string;
  area?: string;
  isActive: boolean;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface Lead {
  id: string;
  customerName: string;
  mobile: string;
  area: string;
  occupation?: string;
  sourceId: string;
  sourceName?: string;
  productId: string;
  productName?: string;
  expectedPremium: number;
  actualPremium: number;
  stageId: string;
  stageName: string;
  stageCategory: StageCategory;
  notes?: string;
  nextFollowUpDate?: string;
  assignedAgentId: string;
  assignedAgentName?: string;
  doId: string;
  doName?: string;
  createdByUid: string;
  idempotencyKey?: string;
  istMonthKey: string;
  issuedAt?: string;
  issuedMonthKey?: string;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
  lastActivityAt?: Timestamp | Date | string;
}

export interface LeadStageHistory {
  id: string;
  leadId: string;
  doId: string;
  assignedAgentId: string;
  fromStageId?: string;
  fromStageName?: string;
  toStageId: string;
  toStageName: string;
  changedByUid: string;
  changedByName: string;
  note?: string;
  istMonthKey: string;
  createdAt?: Timestamp | Date | string;
}

export interface LeadNote {
  id: string;
  leadId: string;
  doId: string;
  assignedAgentId: string;
  authorUid: string;
  authorName: string;
  content: string;
  createdAt?: Timestamp | Date | string;
}

export interface AgentVisit {
  id: string;
  leadId: string;
  leadName?: string;
  doId: string;
  agentId: string;
  agentName?: string;
  visitDate: string;
  location?: string;
  summary: string;
  outcome?: string;
  istMonthKey: string;
  createdByUid: string;
  createdAt?: Timestamp | Date | string;
}

export interface FollowUp {
  id: string;
  leadId: string;
  leadName?: string;
  doId: string;
  agentId: string;
  agentName?: string;
  scheduledDate: string;
  scheduledTime?: string;
  purpose: string;
  status: FollowUpStatus;
  outcome?: string;
  istMonthKey: string;
  createdByUid: string;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface MeetingRequest {
  id: string;
  agentId: string;
  agentName?: string;
  doId: string;
  recipientRole: 'do' | 'master_admin';
  recipientId: string;
  leadId?: string;
  leadName?: string;
  meetingDate: string;
  meetingTime: string;
  rescheduledDate?: string;
  rescheduledTime?: string;
  purpose: string;
  status: MeetingStatus;
  declineReason?: string;
  outcome?: string;
  istMonthKey: string;
  createdByUid: string;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface MonthlyTarget {
  id: string;
  agentId: string;
  agentName?: string;
  doId: string;
  monthKey: string;
  leadsTarget: number;
  meetingsTarget: number;
  policiesTarget: number;
  premiumTarget: number;
  setByUid: string;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface Product {
  id: string;
  name: string;
  category?: string;
  description?: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface LeadSource {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface LeadStage {
  id: string;
  name: string;
  category: StageCategory;
  sortOrder: number;
  isActive: boolean;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  doId?: string;
  summary: string;
  createdAt?: Timestamp | Date | string;
}

export interface LeadFilters {
  search: string;
  monthKey: string; // '' means all months
  doId: string;
  agentId: string;
  stageId: string;
  stageCategory: '' | StageCategory;
  productId: string;
  sourceId: string;
  area: string;
  staleOnly: boolean;
  dateFrom: string;
  dateTo: string;
}

export interface OfflineLeadDraft {
  idempotencyKey: string;
  customerName: string;
  mobile: string;
  area: string;
  occupation: string;
  sourceId: string;
  sourceName: string;
  productId: string;
  productName: string;
  expectedPremium: number;
  notes: string;
  nextFollowUpDate: string;
  assignedAgentId: string;
  assignedAgentName: string;
  doId: string;
  doName: string;
  istMonthKey: string;
  createdAtIso: string;
  syncStatus: 'pending' | 'syncing' | 'error';
  lastError?: string;
  schemaVersion: number;
}

export interface EffectiveScope {
  role: UserRole;
  doId?: string;
  agentId?: string;
  isPreviewing: boolean;
  label: string;
}

export interface TargetAchievement {
  agentId: string;
  agentName: string;
  doId: string;
  monthKey: string;
  leadsTarget: number;
  leadsActual: number;
  leadsPercent: number;
  meetingsTarget: number;
  meetingsActual: number;
  meetingsPercent: number;
  policiesTarget: number;
  policiesActual: number;
  policiesPercent: number;
  premiumTarget: number;
  premiumActual: number;
  premiumPercent: number;
}
