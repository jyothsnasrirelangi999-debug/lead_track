import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRightLeft,
  CalendarClock,
  Check,
  MapPin,
  MessageSquarePlus,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useData } from '../../context/DataContext.tsx';
import { parseFriendlyError } from '../../lib/firebase.ts';
import {
  addLeadNote,
  changeLeadStage,
  createMeetingRequest,
  fetchLeadDetails,
  logAgentVisit,
  reassignLeads,
  scheduleFollowUp,
  updateFollowUpStatus,
  updateLeadFields,
} from '../../services/leadTrackService.ts';
import type {
  AgentVisit,
  FollowUp,
  Lead,
  LeadNote,
  LeadStageHistory,
} from '../../types/index.ts';
import { sortByNewest } from '../../utils/analytics.ts';
import {
  formatINR,
  formatISTDate,
  formatISTDateTime,
  getInactiveDays,
  getISTDateString,
  isStaleLead,
} from '../../utils/ist.ts';
import {
  LoadingSkeleton,
  Modal,
  StatusText,
  btnBlueCls,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
  labelCls,
} from '../../components/UI.tsx';

export const LeadDetailPage: React.FC = () => {
  const { leadId } = useParams<{ leadId: string }>();
  const navigate = useNavigate();
  const { profile, effectiveScope } = useAuth();
  const { stages, products, sources, agents, dos, notify, refresh } = useData();

  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [lead, setLead] = useState<Lead | null>(null);
  const [history, setHistory] = useState<LeadStageHistory[]>([]);
  const [notes, setNotes] = useState<LeadNote[]>([]);
  const [visits, setVisits] = useState<AgentVisit[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);

  // Stage transition modal
  const [stageModalOpen, setStageModalOpen] = useState(false);
  const [nextStageId, setNextStageId] = useState('');
  const [actualPremiumInput, setActualPremiumInput] = useState('');
  const [stageNote, setStageNote] = useState('');
  const [savingStage, setSavingStage] = useState(false);

  // Note form
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Visit form
  const [visitOpen, setVisitOpen] = useState(false);
  const [visitDate, setVisitDate] = useState(getISTDateString());
  const [visitLocation, setVisitLocation] = useState('');
  const [visitSummary, setVisitSummary] = useState('');
  const [visitOutcome, setVisitOutcome] = useState('');

  // Follow-up form
  const [fuOpen, setFuOpen] = useState(false);
  const [fuDate, setFuDate] = useState(getISTDateString());
  const [fuTime, setFuTime] = useState('11:00');
  const [fuPurpose, setFuPurpose] = useState('');

  // Meeting request shortcut
  const [meetingOpen, setMeetingOpen] = useState(false);
  const [mtgRecipient, setMtgRecipient] = useState<'do' | 'master_admin'>('do');
  const [mtgDate, setMtgDate] = useState(getISTDateString());
  const [mtgTime, setMtgTime] = useState('15:00');
  const [mtgPurpose, setMtgPurpose] = useState('');

  // Edit details modal
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editArea, setEditArea] = useState('');
  const [editOcc, setEditOcc] = useState('');
  const [editExp, setEditExp] = useState('');
  const [editProductId, setEditProductId] = useState('');
  const [editSourceId, setEditSourceId] = useState('');

  // Reassign modal
  const [reassignOpen, setReassignOpen] = useState(false);
  const [targetAgentId, setTargetAgentId] = useState('');

  const load = useCallback(async () => {
    if (!leadId) return;
    setLoading(true);
    setAccessDenied(false);
    try {
      const res = await fetchLeadDetails(leadId, effectiveScope);
      if (!res.lead) {
        setLead(null);
      } else {
        if (
          effectiveScope.role === 'do' &&
          effectiveScope.doId &&
          res.lead.doId !== effectiveScope.doId
        ) {
          setAccessDenied(true);
          setLead(null);
        } else if (
          effectiveScope.role === 'agent' &&
          effectiveScope.agentId &&
          res.lead.assignedAgentId !== effectiveScope.agentId
        ) {
          setAccessDenied(true);
          setLead(null);
        } else {
          setLead(res.lead);
          setHistory(sortByNewest(res.history));
          setNotes(sortByNewest(res.notes));
          setVisits(sortByNewest(res.visits));
          setFollowUps(sortByNewest(res.followUps));
        }
      }
    } catch (err) {
      const msg = parseFriendlyError(err);
      if (msg.toLowerCase().includes('access denied') || msg.toLowerCase().includes('permission')) {
        setAccessDenied(true);
      } else {
        notify(msg, 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [leadId, effectiveScope.role, effectiveScope.doId, effectiveScope.agentId, notify]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingSkeleton rows={6} />;

  if (accessDenied) {
    return (
      <div className="max-w-lg mx-auto mt-12 surface-card border-rose-500/35 rounded-xl p-8 text-center">
        <div className="mx-auto w-11 h-11 rounded-lg bg-rose-500/15 border border-rose-500/25 text-rose-400 flex items-center justify-center mb-4">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <h1 className="text-lg font-semibold text-slate-100">Access Denied</h1>
        <p className="text-sm text-slate-400 mt-2 leading-relaxed">
          You do not have permission to view this customer record. Access is enforced strictly by
          team and role security policies.
        </p>
        <button onClick={() => navigate('/leads')} className={`${btnPrimaryCls} mt-5`}>
          Return to My Leads
        </button>
      </div>
    );
  }

  if (!lead) {
    return (
      <div className="max-w-lg mx-auto mt-12 surface-card rounded-xl p-8 text-center">
        <h1 className="text-lg font-semibold text-slate-100">Lead not found</h1>
        <p className="text-sm text-slate-400 mt-2">
          This lead record does not exist or may have been removed.
        </p>
        <button onClick={() => navigate('/leads')} className={`${btnSecondaryCls} mt-5`}>
          Back to Leads
        </button>
      </div>
    );
  }

  const orderedStages = [...stages].sort((a, b) => a.sortOrder - b.sortOrder);
  const selectedNewStage = orderedStages.find((s) => s.id === nextStageId);
  const stale = isStaleLead(lead);
  const canReassign = effectiveScope.role === 'master_admin' || effectiveScope.role === 'do';
  const activeAgents = agents.filter((a) => a.isActive);

  const handleStageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !selectedNewStage) return;
    if (selectedNewStage.category === 'won') {
      const val = Number(actualPremiumInput);
      if (actualPremiumInput === '' || Number.isNaN(val) || val <= 0) {
        notify('Please enter a valid actual annual premium for an issued policy.', 'error');
        return;
      }
    }
    setSavingStage(true);
    try {
      await changeLeadStage({
        lead,
        newStage: selectedNewStage,
        actualPremium: selectedNewStage.category === 'won' ? Number(actualPremiumInput) : undefined,
        note: stageNote.trim(),
        actor: profile,
      });
      notify(`Stage updated to "${selectedNewStage.name}".`, 'success');
      setStageModalOpen(false);
      setStageNote('');
      await Promise.all([load(), refresh()]);
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    } finally {
      setSavingStage(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !noteText.trim()) return;
    setSavingNote(true);
    try {
      await addLeadNote({ lead, content: noteText.trim(), actor: profile });
      setNoteText('');
      notify('Customer note added.', 'success');
      await Promise.all([load(), refresh()]);
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const handleLogVisit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !visitSummary.trim()) return;
    try {
      await logAgentVisit({
        lead,
        visitDate,
        location: visitLocation || lead.area,
        summary: visitSummary,
        outcome: visitOutcome,
        actor: profile,
      });
      setVisitOpen(false);
      setVisitSummary('');
      setVisitOutcome('');
      notify('Customer visit logged. Counts toward monthly Meetings Held.', 'success');
      await Promise.all([load(), refresh()]);
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  const handleScheduleFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !fuPurpose.trim()) return;
    try {
      await scheduleFollowUp({
        lead,
        scheduledDate: fuDate,
        scheduledTime: fuTime,
        purpose: fuPurpose,
        actor: profile,
      });
      setFuOpen(false);
      setFuPurpose('');
      notify('Follow-up scheduled.', 'success');
      await Promise.all([load(), refresh()]);
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  const handleCompleteFollowUp = async (fu: FollowUp) => {
    try {
      await updateFollowUpStatus({ followUp: fu, status: 'completed', outcome: 'Completed' });
      notify('Follow-up marked complete.', 'success');
      await Promise.all([load(), refresh()]);
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  const handleRequestMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !mtgPurpose.trim()) return;
    const ag = agents.find((a) => a.id === lead.assignedAgentId);
    if (!ag) {
      notify('Assigned agent record not found.', 'error');
      return;
    }
    try {
      await createMeetingRequest({
        agent: ag,
        recipientRole: mtgRecipient,
        recipientId: mtgRecipient === 'do' ? ag.doId : 'master_admin',
        lead,
        meetingDate: mtgDate,
        meetingTime: mtgTime,
        purpose: mtgPurpose,
        actor: profile,
      });
      setMeetingOpen(false);
      setMtgPurpose('');
      notify('Meeting request submitted.', 'success');
      await refresh();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const prd = products.find((p) => p.id === editProductId);
    const src = sources.find((s) => s.id === editSourceId);
    try {
      await updateLeadFields({
        leadId: lead.id,
        updates: {
          customerName: editName.trim(),
          area: editArea.trim(),
          occupation: editOcc.trim(),
          expectedPremium: Math.max(0, Number(editExp) || 0),
          productId: prd?.id || lead.productId,
          productName: prd?.name || lead.productName,
          sourceId: src?.id || lead.sourceId,
          sourceName: src?.name || lead.sourceName,
        },
      });
      setEditOpen(false);
      notify('Lead details updated.', 'success');
      await Promise.all([load(), refresh()]);
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  const handleReassign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !targetAgentId) return;
    const target = activeAgents.find((a) => a.id === targetAgentId);
    if (!target) return;
    const doName = dos.find((d) => d.id === target.doId)?.name || target.doName || target.doId;
    try {
      await reassignLeads({
        leadsToMove: [lead],
        targetAgent: target,
        targetDOName: doName,
        actor: profile,
      });
      setReassignOpen(false);
      notify(`Lead reassigned to ${target.name}. History preserved.`, 'success');
      await Promise.all([load(), refresh()]);
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <button
          type="button"
          onClick={() => navigate('/leads')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-100 mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Leads
        </button>

        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
                {lead.customerName}
              </h1>
              <StatusText
                label={lead.stageName}
                tone={
                  lead.stageCategory === 'won'
                    ? 'green'
                    : lead.stageCategory === 'lost'
                      ? 'red'
                      : stale
                        ? 'amber'
                        : 'blue'
                }
              />
            </div>
            <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
              {lead.mobile} · {lead.area} · {lead.occupation || 'Occupation N/A'} ·{' '}
              {lead.sourceName}
            </p>
            {stale && (
              <p className="text-xs font-medium text-amber-400 mt-1.5">
                Stale lead · {getInactiveDays(lead)} days without activity
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={() => {
                setNextStageId(lead.stageId);
                setActualPremiumInput(String(lead.actualPremium || lead.expectedPremium || ''));
                setStageModalOpen(true);
              }}
              className={btnBlueCls}
            >
              Change Stage
            </button>
            <button
              onClick={() => {
                setEditName(lead.customerName);
                setEditArea(lead.area);
                setEditOcc(lead.occupation || '');
                setEditExp(String(lead.expectedPremium));
                setEditProductId(lead.productId);
                setEditSourceId(lead.sourceId);
                setEditOpen(true);
              }}
              className={btnSecondaryCls}
            >
              Edit
            </button>
            {canReassign && (
              <button
                onClick={() => {
                  setTargetAgentId(lead.assignedAgentId);
                  setReassignOpen(true);
                }}
                className={btnSecondaryCls}
              >
                <ArrowRightLeft className="w-4 h-4" />
                Reassign
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="surface-card rounded-xl p-4">
          <div className="text-xs text-slate-400">Product Interest</div>
          <div className="text-sm font-semibold text-slate-100 mt-1 truncate">
            {lead.productName}
          </div>
        </div>
        <div className="surface-card rounded-xl p-4">
          <div className="text-xs text-slate-400">Expected Annual Premium</div>
          <div className="text-sm font-semibold font-mono tabular-nums text-slate-100 mt-1">
            {formatINR(lead.expectedPremium)}
          </div>
        </div>
        <div className="surface-card rounded-xl p-4">
          <div className="text-xs text-slate-400">Actual Annual Premium</div>
          <div className="text-sm font-semibold font-mono tabular-nums text-emerald-400 mt-1">
            {lead.stageCategory === 'won' ? formatINR(lead.actualPremium) : 'Pending Issuance'}
          </div>
        </div>
        <div className="surface-card rounded-xl p-4">
          <div className="text-xs text-slate-400">Assigned Owner</div>
          <div className="text-sm font-semibold text-slate-100 mt-1 truncate">
            {lead.assignedAgentName || lead.assignedAgentId}
          </div>
          <div className="text-[11px] text-slate-400 truncate">{lead.doName || lead.doId}</div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setVisitOpen(true)} className={btnSecondaryCls}>
          <MapPin className="w-4 h-4" /> Log Visit
        </button>
        <button onClick={() => setFuOpen(true)} className={btnSecondaryCls}>
          <CalendarClock className="w-4 h-4" /> Schedule Follow-Up
        </button>
        <button onClick={() => setMeetingOpen(true)} className={btnSecondaryCls}>
          <MessageSquarePlus className="w-4 h-4" /> Request DO / Admin Meeting
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Stage Journey Timeline */}
        <section className="lg:col-span-2 surface-card rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-50 mb-4">Stage Journey Timeline</h2>
          {history.length === 0 ? (
            <p className="text-xs text-slate-400">No stage transitions recorded yet.</p>
          ) : (
            <ol className="relative space-y-5 pl-6 before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-slate-700/80">
              {history.map((h) => (
                <li key={h.id} className="relative">
                  <span className="absolute -left-6 top-1 w-3.5 h-3.5 rounded-full bg-[#0f172a] border-2 border-blue-500" />
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="text-sm font-medium text-slate-100">
                      {h.fromStageName ? `${h.fromStageName} → ${h.toStageName}` : h.toStageName}
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400">
                      {formatISTDateTime(h.createdAt)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Updated by {h.changedByName}
                    {h.note ? ` · ${h.note}` : ''}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* Private Customer Notes */}
        <section className="surface-card rounded-xl p-5 flex flex-col">
          <h2 className="text-base font-semibold text-slate-50 mb-3">Customer Notes</h2>
          <form onSubmit={handleAddNote} className="mb-4 space-y-2">
            <textarea
              rows={2}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Add interaction note..."
              className={inputCls}
            />
            <button type="submit" disabled={savingNote || !noteText.trim()} className={btnPrimaryCls}>
              {savingNote ? 'Adding...' : 'Add Note'}
            </button>
          </form>
          <div className="space-y-3 divide-y divide-slate-800/80 flex-1 overflow-y-auto max-h-80">
            {lead.notes && (
              <div className="pt-2 first:pt-0">
                <p className="text-xs text-slate-300 leading-relaxed">{lead.notes}</p>
                <p className="text-[11px] text-slate-500 mt-1">Initial lead note</p>
              </div>
            )}
            {notes.map((n) => (
              <div key={n.id} className="pt-3">
                <p className="text-xs text-slate-200 leading-relaxed">{n.content}</p>
                <p className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                  {n.authorName} · {formatISTDateTime(n.createdAt)}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Visits & Follow-ups */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="surface-card rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-50 mb-3">Logged Visits ({visits.length})</h2>
          {visits.length === 0 ? (
            <p className="text-xs text-slate-400">No visits logged yet.</p>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {visits.map((v) => (
                <div key={v.id} className="py-3">
                  <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-100">
                    <span>{v.location || lead.area}</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {formatISTDate(v.visitDate)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-1">{v.summary}</p>
                  {v.outcome && <p className="text-[11px] text-emerald-400 mt-1">Outcome: {v.outcome}</p>}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="surface-card rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-50 mb-3">
            Follow-Ups ({followUps.length})
          </h2>
          {followUps.length === 0 ? (
            <p className="text-xs text-slate-400">No follow-ups scheduled yet.</p>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {followUps.map((f) => (
                <div key={f.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-100">{f.purpose}</div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                      {formatISTDate(f.scheduledDate)} {f.scheduledTime} · {f.status}
                    </div>
                  </div>
                  {f.status === 'pending' && (
                    <button
                      onClick={() => handleCompleteFollowUp(f)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/35 bg-emerald-500/12 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 shrink-0"
                    >
                      <Check className="w-3 h-3" /> Done
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Modals */}
      <Modal
        open={stageModalOpen}
        onClose={() => setStageModalOpen(false)}
        title="Change Lead Stage"
        subtitle="Every transition is recorded in the stage history timeline."
        width="sm"
      >
        <form onSubmit={handleStageSubmit} className="space-y-4">
          <div>
            <label className={labelCls}>New Stage</label>
            <select
              value={nextStageId}
              onChange={(e) => setNextStageId(e.target.value)}
              className={inputCls}
            >
              {orderedStages
                .filter((s) => s.isActive || s.id === lead.stageId)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.category})
                  </option>
                ))}
            </select>
          </div>
          {selectedNewStage?.category === 'won' && (
            <div>
              <label className={labelCls}>Actual Annual Premium (INR) *</label>
              <input
                type="number"
                required
                min={1}
                value={actualPremiumInput}
                onChange={(e) => setActualPremiumInput(e.target.value)}
                className={`${inputCls} font-mono tabular-nums`}
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Monthly target premium achievements count actual annual premium only.
              </p>
            </div>
          )}
          {lead.stageCategory === 'won' && selectedNewStage && selectedNewStage.category !== 'won' && (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/12 p-3 text-xs text-amber-200">
              Moving an issued policy back to an earlier stage will remove it from issued counts
              and actual premium achievements.
            </div>
          )}
          <div>
            <label className={labelCls}>Transition Note</label>
            <input
              type="text"
              value={stageNote}
              onChange={(e) => setStageNote(e.target.value)}
              placeholder="Optional reason or context"
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setStageModalOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={savingStage} className={btnPrimaryCls}>
              {savingStage ? 'Updating...' : 'Save Stage'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={visitOpen} onClose={() => setVisitOpen(false)} title="Log Customer Visit" width="sm">
        <form onSubmit={handleLogVisit} className="space-y-3">
          <div>
            <label className={labelCls}>Visit Date (IST)</label>
            <input type="date" required value={visitDate} onChange={(e) => setVisitDate(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Location</label>
            <input type="text" value={visitLocation} onChange={(e) => setVisitLocation(e.target.value)} placeholder={lead.area} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Summary *</label>
            <textarea rows={3} required value={visitSummary} onChange={(e) => setVisitSummary(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Outcome</label>
            <input type="text" value={visitOutcome} onChange={(e) => setVisitOutcome(e.target.value)} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setVisitOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Visit</button>
          </div>
        </form>
      </Modal>

      <Modal open={fuOpen} onClose={() => setFuOpen(false)} title="Schedule Follow-Up" width="sm">
        <form onSubmit={handleScheduleFollowUp} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Date (IST)</label>
              <input type="date" required value={fuDate} onChange={(e) => setFuDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Time</label>
              <input type="time" value={fuTime} onChange={(e) => setFuTime(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Purpose *</label>
            <input type="text" required value={fuPurpose} onChange={(e) => setFuPurpose(e.target.value)} placeholder="e.g. Confirm documents" className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setFuOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Schedule</button>
          </div>
        </form>
      </Modal>

      <Modal open={meetingOpen} onClose={() => setMeetingOpen(false)} title="Request Meeting" width="sm">
        <form onSubmit={handleRequestMeeting} className="space-y-3">
          <div>
            <label className={labelCls}>Recipient</label>
            <select value={mtgRecipient} onChange={(e) => setMtgRecipient(e.target.value as 'do' | 'master_admin')} className={inputCls}>
              <option value="do">Development Officer ({lead.doName || lead.doId})</option>
              <option value="master_admin">Master Admin</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Date (IST)</label>
              <input type="date" required value={mtgDate} onChange={(e) => setMtgDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Time</label>
              <input type="time" required value={mtgTime} onChange={(e) => setMtgTime(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Purpose *</label>
            <textarea rows={3} required value={mtgPurpose} onChange={(e) => setMtgPurpose(e.target.value)} placeholder="Joint presentation or case review..." className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMeetingOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Send Request</button>
          </div>
        </form>
      </Modal>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Lead Details" width="sm">
        <form onSubmit={handleEditSave} className="space-y-3">
          <div>
            <label className={labelCls}>Customer Name</label>
            <input type="text" required value={editName} onChange={(e) => setEditName(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Area</label>
            <input type="text" required value={editArea} onChange={(e) => setEditArea(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Occupation</label>
            <input type="text" value={editOcc} onChange={(e) => setEditOcc(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Product</label>
            <select value={editProductId} onChange={(e) => setEditProductId(e.target.value)} className={inputCls}>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Source</label>
            <select value={editSourceId} onChange={(e) => setEditSourceId(e.target.value)} className={inputCls}>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Expected Annual Premium (INR)</label>
            <input type="number" min={0} value={editExp} onChange={(e) => setEditExp(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Changes</button>
          </div>
        </form>
      </Modal>

      <Modal open={reassignOpen} onClose={() => setReassignOpen(false)} title="Reassign Lead" width="sm">
        <form onSubmit={handleReassign} className="space-y-4">
          <p className="text-xs text-slate-400">
            All stage history, notes, and visits stay attached when reassigning to a new agent.
          </p>
          <select value={targetAgentId} onChange={(e) => setTargetAgentId(e.target.value)} className={inputCls}>
            {activeAgents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.code}) · {a.doName || a.doId}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReassignOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Reassign</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
