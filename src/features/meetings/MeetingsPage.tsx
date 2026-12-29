import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useData } from '../../context/DataContext.tsx';
import { parseFriendlyError } from '../../lib/firebase.ts';
import { createMeetingRequest, updateMeetingRequest } from '../../services/leadTrackService.ts';
import type { MeetingRequest } from '../../types/index.ts';
import { formatISTDate, getISTDateString } from '../../utils/ist.ts';
import {
  EmptyState,
  LoadingSkeleton,
  Modal,
  SectionHeader,
  StatusText,
  btnBlueCls,
  btnDangerCls,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
  labelCls,
} from '../../components/UI.tsx';

export const MeetingsPage: React.FC = () => {
  const { profile, effectiveScope } = useAuth();
  const { loading, meetings, agents, leads, notify, refresh } = useData();

  const [statusFilter, setStatusFilter] = useState<'all' | MeetingRequest['status']>('all');
  const [newOpen, setNewOpen] = useState(false);
  const [recipientRole, setRecipientRole] = useState<'do' | 'master_admin'>('do');
  const [leadId, setLeadId] = useState('');
  const [meetingDate, setMeetingDate] = useState(getISTDateString());
  const [meetingTime, setMeetingTime] = useState('15:00');
  const [purpose, setPurpose] = useState('');
  const [selectedAgentId, setSelectedAgentId] = useState('');

  // Action modal (reschedule / decline / complete)
  const [actionMeeting, setActionMeeting] = useState<MeetingRequest | null>(null);
  const [actionType, setActionType] = useState<'rescheduled' | 'declined' | 'completed' | null>(null);
  const [reschedDate, setReschedDate] = useState(getISTDateString());
  const [reschedTime, setReschedTime] = useState('16:00');
  const [declineReason, setDeclineReason] = useState('');
  const [outcome, setOutcome] = useState('');

  const filtered = useMemo(() => {
    const base = statusFilter === 'all' ? meetings : meetings.filter((m) => m.status === statusFilter);
    return [...base].sort((a, b) => b.meetingDate.localeCompare(a.meetingDate));
  }, [meetings, statusFilter]);

  const activeAgents = agents.filter((a) => a.isActive);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const ag =
      effectiveScope.role === 'agent'
        ? agents.find((a) => a.id === effectiveScope.agentId)
        : activeAgents.find((a) => a.id === (selectedAgentId || activeAgents[0]?.id));
    if (!ag) {
      notify('No active agent selected.', 'error');
      return;
    }
    const lead = leads.find((l) => l.id === leadId);
    try {
      await createMeetingRequest({
        agent: ag,
        recipientRole,
        recipientId: recipientRole === 'do' ? ag.doId : 'master_admin',
        lead,
        meetingDate,
        meetingTime,
        purpose,
        actor: profile,
      });
      setNewOpen(false);
      setPurpose('');
      setLeadId('');
      notify('Meeting request created.', 'success');
      await refresh();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  const handleAccept = async (m: MeetingRequest) => {
    try {
      await updateMeetingRequest({ meetingId: m.id, status: 'accepted' });
      notify('Meeting accepted.', 'success');
      await refresh();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  const handleActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionMeeting || !actionType) return;
    if (actionType === 'declined' && !declineReason.trim()) {
      notify('A reason is required to decline a meeting request.', 'error');
      return;
    }
    if (actionType === 'completed' && !outcome.trim()) {
      notify('Please record the meeting outcome.', 'error');
      return;
    }
    try {
      await updateMeetingRequest({
        meetingId: actionMeeting.id,
        status: actionType,
        ...(actionType === 'rescheduled'
          ? { rescheduledDate: reschedDate, rescheduledTime: reschedTime }
          : {}),
        ...(actionType === 'declined' ? { declineReason: declineReason.trim() } : {}),
        ...(actionType === 'completed' ? { outcome: outcome.trim() } : {}),
      });
      notify(`Meeting marked as ${actionType}.`, 'success');
      setActionMeeting(null);
      setActionType(null);
      setDeclineReason('');
      setOutcome('');
      await refresh();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  const canActOn = (m: MeetingRequest) => {
    if (m.status === 'declined' || m.status === 'completed') return false;
    if (effectiveScope.role === 'master_admin') return true;
    if (effectiveScope.role === 'do' && m.recipientRole === 'do' && m.doId === effectiveScope.doId) {
      return true;
    }
    return false;
  };

  return (
    <div>
      <SectionHeader
        title="Meetings"
        subtitle="Coordinate consultations between agents, Development Officers, and Master Admin (IST)."
        action={
          <button
            onClick={() => {
              setSelectedAgentId(activeAgents[0]?.id || '');
              setNewOpen(true);
            }}
            className={btnBlueCls}
          >
            <Plus className="w-4 h-4" />
            Request Meeting
          </button>
        }
      />

      {/* Interactive Status Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#0b1120] border border-slate-800/90 rounded-lg mb-5 overflow-x-auto w-fit max-w-full">
        {(['all', 'pending', 'accepted', 'rescheduled', 'declined', 'completed'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap capitalize ${
              statusFilter === st
                ? 'bg-slate-800 text-slate-50 shadow-sm'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No meetings found"
          description="Request a joint meeting with your Development Officer or Master Admin."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((m) => {
            const tone =
              m.status === 'accepted' || m.status === 'completed'
                ? 'green'
                : m.status === 'declined'
                  ? 'red'
                  : m.status === 'rescheduled'
                    ? 'amber'
                    : 'blue';
            const displayDate = m.rescheduledDate || m.meetingDate;
            const displayTime = m.rescheduledTime || m.meetingTime;
            return (
              <div
                key={m.id}
                className="surface-card rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-start md:justify-between gap-4"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-sm font-semibold text-slate-100">{m.purpose}</span>
                    <StatusText label={m.status.charAt(0).toUpperCase() + m.status.slice(1)} tone={tone} />
                  </div>
                  <div className="text-xs text-slate-400">
                    Agent: <strong className="text-slate-200 font-medium">{m.agentName || m.agentId}</strong> ·
                    To: <strong className="text-slate-200 font-medium">{m.recipientRole === 'do' ? 'Development Officer' : 'Master Admin'}</strong>
                    {m.leadName ? ` · Lead: ${m.leadName}` : ''}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-300">
                    {formatISTDate(displayDate)} at {displayTime} IST
                    {m.rescheduledDate && (
                      <span className="text-amber-400 ml-2">
                        (Rescheduled from {formatISTDate(m.meetingDate)} {m.meetingTime})
                      </span>
                    )}
                  </div>
                  {m.declineReason && (
                    <div className="text-xs text-rose-200 bg-rose-500/12 border border-rose-500/30 rounded-lg px-3 py-2 mt-2">
                      <strong>Decline Reason:</strong> {m.declineReason}
                    </div>
                  )}
                  {m.outcome && (
                    <div className="text-xs text-emerald-200 bg-emerald-500/12 border border-emerald-500/30 rounded-lg px-3 py-2 mt-2">
                      <strong>Meeting Outcome:</strong> {m.outcome}
                    </div>
                  )}
                </div>

                {canActOn(m) && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {m.status === 'pending' && (
                      <button onClick={() => handleAccept(m)} className={btnPrimaryCls}>
                        Accept
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setActionMeeting(m);
                        setActionType('rescheduled');
                        setReschedDate(m.rescheduledDate || m.meetingDate);
                        setReschedTime(m.rescheduledTime || m.meetingTime);
                      }}
                      className={btnSecondaryCls}
                    >
                      Reschedule
                    </button>
                    <button
                      onClick={() => {
                        setActionMeeting(m);
                        setActionType('completed');
                        setOutcome('');
                      }}
                      className={btnSecondaryCls}
                    >
                      Record Outcome
                    </button>
                    <button
                      onClick={() => {
                        setActionMeeting(m);
                        setActionType('declined');
                        setDeclineReason('');
                      }}
                      className={btnDangerCls}
                    >
                      Decline
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* New Request Modal */}
      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Request Meeting" width="sm">
        <form onSubmit={handleCreate} className="space-y-3">
          {effectiveScope.role !== 'agent' && (
            <div>
              <label className={labelCls}>Agent</label>
              <select value={selectedAgentId} onChange={(e) => setSelectedAgentId(e.target.value)} className={inputCls}>
                {activeAgents.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.code})</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className={labelCls}>Meet With *</label>
            <select
              value={recipientRole}
              onChange={(e) => setRecipientRole(e.target.value as 'do' | 'master_admin')}
              className={inputCls}
            >
              <option value="do">Development Officer</option>
              <option value="master_admin">Master Admin</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Associated Lead (Optional)</label>
            <select value={leadId} onChange={(e) => setLeadId(e.target.value)} className={inputCls}>
              <option value="">General discussion</option>
              {leads.map((l) => (
                <option key={l.id} value={l.id}>{l.customerName} ({l.stageName})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Date (IST) *</label>
              <input type="date" required value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Time *</label>
              <input type="time" required value={meetingTime} onChange={(e) => setMeetingTime(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Purpose *</label>
            <textarea rows={3} required value={purpose} onChange={(e) => setPurpose(e.target.value)} className={inputCls} placeholder="Describe the purpose of the meeting..." />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Submit Request</button>
          </div>
        </form>
      </Modal>

      {/* Action Modal */}
      <Modal
        open={Boolean(actionMeeting && actionType)}
        onClose={() => {
          setActionMeeting(null);
          setActionType(null);
        }}
        title={
          actionType === 'rescheduled'
            ? 'Reschedule Meeting'
            : actionType === 'declined'
              ? 'Decline Meeting Request'
              : 'Record Meeting Outcome'
        }
        width="sm"
      >
        <form onSubmit={handleActionSubmit} className="space-y-4">
          {actionType === 'rescheduled' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>New Date (IST) *</label>
                <input type="date" required value={reschedDate} onChange={(e) => setReschedDate(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>New Time *</label>
                <input type="time" required value={reschedTime} onChange={(e) => setReschedTime(e.target.value)} className={inputCls} />
              </div>
            </div>
          )}
          {actionType === 'declined' && (
            <div>
              <label className={labelCls}>Reason for Declining *</label>
              <textarea rows={3} required value={declineReason} onChange={(e) => setDeclineReason(e.target.value)} placeholder="Provide a clear reason visible to the agent..." className={inputCls} />
            </div>
          )}
          {actionType === 'completed' && (
            <div>
              <label className={labelCls}>Outcome &amp; Next Steps *</label>
              <textarea rows={3} required value={outcome} onChange={(e) => setOutcome(e.target.value)} placeholder="Summarize the outcome of this meeting..." className={inputCls} />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setActionMeeting(null);
                setActionType(null);
              }}
              className={btnSecondaryCls}
            >
              Cancel
            </button>
            <button type="submit" className={actionType === 'declined' ? btnDangerCls : btnPrimaryCls}>
              Save
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
