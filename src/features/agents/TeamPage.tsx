import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRightLeft, Plus, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useData } from '../../context/DataContext.tsx';
import { BOOTSTRAPPED_ADMIN_EMAIL, parseFriendlyError } from '../../lib/firebase.ts';
import {
  createOrUpdateAgent,
  createOrUpdateDO,
  createOrUpdateMasterAdmin,
  fetchMasterAdminInvites,
  reassignLeads,
  type MasterAdminInvite,
} from '../../services/leadTrackService.ts';
import type { Agent, DevelopmentOfficer } from '../../types/index.ts';
import { isValidTenDigitMobile } from '../../utils/ist.ts';
import {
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

export const TeamPage: React.FC = () => {
  const { profile, effectiveScope } = useAuth();
  const { dos, agents, leads, notify, refresh } = useData();
  const navigate = useNavigate();
  const isAdmin = effectiveScope.role === 'master_admin';
  const canManageAdmins = profile?.role === 'master_admin' && !effectiveScope.isPreviewing;

  // Master Admin Invites
  const [adminInvites, setAdminInvites] = useState<MasterAdminInvite[]>([]);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<MasterAdminInvite | null>(null);
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminActive, setAdminActive] = useState(true);

  const loadAdmins = useCallback(async () => {
    if (!canManageAdmins) return;
    try {
      const list = await fetchMasterAdminInvites();
      const ownerLower = BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
      const hasOwner = list.some((item) => item.email.toLowerCase() === ownerLower);
      setAdminInvites(
        hasOwner
          ? list
          : [
              {
                email: BOOTSTRAPPED_ADMIN_EMAIL,
                fullName:
                  profile?.email.toLowerCase() === ownerLower ? profile.fullName : 'Primary Owner',
                isActive: true,
                isOwner: true,
              },
              ...list,
            ]
      );
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  }, [canManageAdmins, notify, profile?.email, profile?.fullName]);

  useEffect(() => {
    void loadAdmins();
  }, [loadAdmins]);

  const openAdminModal = (existing?: MasterAdminInvite) => {
    setEditingAdmin(existing || null);
    setAdminName(existing?.fullName || '');
    setAdminEmail(existing?.email || '');
    setAdminActive(existing ? existing.isActive : true);
    setAdminModalOpen(true);
  };

  const handleSaveAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    try {
      await createOrUpdateMasterAdmin({
        email: adminEmail,
        fullName: adminName,
        isActive: adminActive,
        isEdit: Boolean(editingAdmin),
        actor: profile,
      });
      notify(
        editingAdmin
          ? adminActive
            ? 'Master Admin updated.'
            : 'Master Admin deactivated. Open sessions blocked.'
          : 'Master Admin invited. They can now sign in with Google.',
        'success'
      );
      setAdminModalOpen(false);
      await loadAdmins();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  const toggleAdminActive = async (item: MasterAdminInvite) => {
    if (!profile) return;
    try {
      await createOrUpdateMasterAdmin({
        email: item.email,
        fullName: item.fullName,
        isActive: !item.isActive,
        isEdit: true,
        actor: profile,
      });
      notify(
        item.isActive ? `${item.fullName} deactivated.` : `${item.fullName} reactivated.`,
        'success'
      );
      await loadAdmins();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  // DO Modal
  const [doModalOpen, setDoModalOpen] = useState(false);
  const [editingDO, setEditingDO] = useState<DevelopmentOfficer | null>(null);
  const [doName, setDoName] = useState('');
  const [doCode, setDoCode] = useState('');
  const [doEmail, setDoEmail] = useState('');
  const [doZone, setDoZone] = useState('');
  const [doMobile, setDoMobile] = useState('');
  const [doActive, setDoActive] = useState(true);

  // Agent Modal
  const [agentModalOpen, setAgentModalOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);
  const [agName, setAgName] = useState('');
  const [agCode, setAgCode] = useState('');
  const [agEmail, setAgEmail] = useState('');
  const [agDoId, setAgDoId] = useState('');
  const [agMobile, setAgMobile] = useState('');
  const [agArea, setAgArea] = useState('');
  const [agActive, setAgActive] = useState(true);

  // Reassign all leads from an agent modal
  const [transferSource, setTransferSource] = useState<Agent | null>(null);
  const [transferTargetId, setTransferTargetId] = useState('');

  const openDOModal = (existing?: DevelopmentOfficer) => {
    setEditingDO(existing || null);
    setDoName(existing?.name || '');
    setDoCode(existing?.code || '');
    setDoEmail(existing?.email || '');
    setDoZone(existing?.zone || '');
    setDoMobile(existing?.mobile || '');
    setDoActive(existing ? existing.isActive : true);
    setDoModalOpen(true);
  };

  const openAgentModal = (existing?: Agent) => {
    setEditingAgent(existing || null);
    setAgName(existing?.name || '');
    setAgCode(existing?.code || '');
    setAgEmail(existing?.email || '');
    setAgDoId(existing?.doId || effectiveScope.doId || dos[0]?.id || '');
    setAgMobile(existing?.mobile || '');
    setAgArea(existing?.area || '');
    setAgActive(existing ? existing.isActive : true);
    setAgentModalOpen(true);
  };

  const handleSaveDO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!isValidTenDigitMobile(doMobile)) {
      notify('Enter a valid 10-digit mobile number.', 'error');
      return;
    }
    try {
      await createOrUpdateDO({
        existing: editingDO || undefined,
        name: doName,
        code: doCode,
        email: doEmail,
        zone: doZone,
        mobile: doMobile,
        isActive: doActive,
        agents,
        actor: profile,
      });
      notify(editingDO ? 'Development Officer updated.' : 'Development Officer created and invited.', 'success');
      setDoModalOpen(false);
      await refresh();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  const handleSaveAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!isValidTenDigitMobile(agMobile)) {
      notify('Enter a valid 10-digit mobile number.', 'error');
      return;
    }
    const targetDoId = isAdmin ? agDoId : effectiveScope.doId || agDoId;
    const doName = dos.find((d) => d.id === targetDoId)?.name || targetDoId;
    try {
      await createOrUpdateAgent({
        existing: editingAgent || undefined,
        name: agName,
        code: agCode,
        email: agEmail,
        doId: targetDoId,
        doName,
        mobile: agMobile,
        area: agArea,
        isActive: agActive,
        actor: profile,
      });
      notify(
        editingAgent
          ? agActive
            ? 'Agent updated.'
            : 'Agent deactivated. Open sessions blocked; leads retained.'
          : 'Agent created under team.',
        'success'
      );
      setAgentModalOpen(false);
      await refresh();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  const toggleAgentActive = async (agent: Agent) => {
    if (!profile) return;
    const doName = dos.find((d) => d.id === agent.doId)?.name || agent.doName || agent.doId;
    try {
      await createOrUpdateAgent({
        existing: agent,
        name: agent.name,
        code: agent.code,
        email: agent.email,
        doId: agent.doId,
        doName,
        mobile: agent.mobile,
        area: agent.area || '',
        isActive: !agent.isActive,
        actor: profile,
      });
      notify(
        agent.isActive
          ? `${agent.name} deactivated. Sessions blocked and leads preserved.`
          : `${agent.name} reactivated.`,
        'success'
      );
      await refresh();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  const handleTransferLeads = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !transferSource || !transferTargetId) return;
    const target = agents.find((a) => a.id === transferTargetId && a.isActive);
    if (!target) return;
    const leadsToMove = leads.filter((l) => l.assignedAgentId === transferSource.id);
    if (leadsToMove.length === 0) {
      notify('No leads assigned to this agent.', 'info');
      setTransferSource(null);
      return;
    }
    try {
      const doName = dos.find((d) => d.id === target.doId)?.name || target.doName || target.doId;
      await reassignLeads({
        leadsToMove,
        targetAgent: target,
        targetDOName: doName,
        actor: profile,
      });
      notify(`Transferred ${leadsToMove.length} lead(s) to ${target.name}. History preserved.`, 'success');
      setTransferSource(null);
      await refresh();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Team Management"
        subtitle="Manage Development Officers, agents, account status, and lead transfers."
        action={
          <>
            {canManageAdmins && (
              <button onClick={() => openAdminModal()} className={btnSecondaryCls}>
                <ShieldCheck className="w-4 h-4" /> Add Admin
              </button>
            )}
            {isAdmin && (
              <button onClick={() => openDOModal()} className={btnSecondaryCls}>
                <Plus className="w-4 h-4" /> Add DO
              </button>
            )}
            <button onClick={() => openAgentModal()} className={btnBlueCls}>
              <Plus className="w-4 h-4" /> Add Agent
            </button>
          </>
        }
      />

      {/* Master Admins Section */}
      {canManageAdmins && (
        <section className="surface-card rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800/80">
            <h2 className="text-base font-semibold text-slate-50">
              Master Admins ({adminInvites.length})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Invited Master Admins receive full organization access once they sign in with their exact Google email.
            </p>
          </div>
          <div className="overflow-x-auto table-scroll">
            <table className="w-full text-sm">
              <thead className="bg-[#0b1120] text-xs font-medium text-slate-400 border-b border-slate-800/80">
                <tr>
                  <th className="text-left px-5 py-3">Name</th>
                  <th className="text-left px-4 py-3">Google Email</th>
                  <th className="text-left px-4 py-3">Access</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="text-right px-5 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {adminInvites.map((adm) => {
                  const isSelf = adm.email.toLowerCase() === profile?.email.toLowerCase();
                  const locked = Boolean(adm.isOwner) || isSelf;
                  return (
                    <tr key={adm.email} className="hover:bg-slate-800/35 transition-colors">
                      <td className="px-5 py-3 font-medium text-slate-100">{adm.fullName}</td>
                      <td className="px-4 py-3 text-xs text-slate-300">{adm.email}</td>
                      <td className="px-4 py-3 text-xs text-slate-400">
                        {adm.isOwner ? 'Primary Owner' : 'Master Admin'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText
                          label={adm.isActive ? 'Active' : 'Deactivated'}
                          tone={adm.isActive ? 'green' : 'red'}
                        />
                      </td>
                      <td className="px-5 py-3 text-right">
                        {locked ? (
                          <span className="text-xs text-slate-500">
                            {isSelf ? 'You' : 'Protected'}
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-3">
                            <button
                              onClick={() => openAdminModal(adm)}
                              className="text-xs font-medium text-blue-400 hover:text-blue-300"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => toggleAdminActive(adm)}
                              className={`text-xs font-medium ${adm.isActive ? 'text-rose-400 hover:text-rose-300' : 'text-emerald-400 hover:text-emerald-300'}`}
                            >
                              {adm.isActive ? 'Deactivate' : 'Reactivate'}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* DO Section */}
      {isAdmin && (
        <section className="surface-card rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800/80">
            <h2 className="text-base font-semibold text-slate-50">Development Officers ({dos.length})</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              A DO cannot be deactivated while active agents remain assigned to their team.
            </p>
          </div>
          <div className="overflow-x-auto table-scroll">
            <table className="w-full text-sm">
              <thead className="bg-[#0b1120] text-xs font-medium text-slate-400 border-b border-slate-800/80">
                <tr>
                  <th className="text-left px-5 py-3">Name</th>
                  <th className="text-left px-4 py-3">Email</th>
                  <th className="text-left px-4 py-3">Zone</th>
                  <th className="text-right px-4 py-3">Active Agents</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="text-right px-5 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {dos.map((d) => {
                  const activeCount = agents.filter((a) => a.doId === d.id && a.isActive).length;
                  return (
                    <tr key={d.id} className="hover:bg-slate-800/35 transition-colors">
                      <td className="px-5 py-3 font-medium text-slate-100">
                        {d.name} <span className="text-xs text-slate-400">· {d.code}</span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-300">{d.email}</td>
                      <td className="px-4 py-3 text-xs text-slate-300">{d.zone || '—'}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">
                        {activeCount}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText label={d.isActive ? 'Active' : 'Deactivated'} tone={d.isActive ? 'green' : 'red'} />
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          onClick={() => openDOModal(d)}
                          className="text-xs font-medium text-blue-400 hover:text-blue-300"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Agents Section */}
      <section className="surface-card rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800/80">
          <h2 className="text-base font-semibold text-slate-50">Agents ({agents.length})</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Deactivating an agent blocks login and open sessions immediately while preserving all leads and history.
          </p>
        </div>
        <div className="overflow-x-auto table-scroll">
          <table className="w-full text-sm">
            <thead className="bg-[#0b1120] text-xs font-medium text-slate-400 border-b border-slate-800/80">
              <tr>
                <th className="text-left px-5 py-3">Agent</th>
                <th className="text-left px-4 py-3">Email · Mobile</th>
                <th className="text-left px-4 py-3">DO Team</th>
                <th className="text-right px-4 py-3">Leads</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-right px-5 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {agents.map((a) => {
                const count = leads.filter((l) => l.assignedAgentId === a.id).length;
                return (
                  <tr key={a.id} className="hover:bg-slate-800/35 transition-colors">
                    <td className="px-5 py-3">
                      <button
                        onClick={() => navigate(`/leads?agentId=${encodeURIComponent(a.id)}`)}
                        className="font-medium text-slate-100 hover:text-blue-400 text-left transition-colors"
                      >
                        {a.name}
                      </button>
                      <div className="text-xs text-slate-400">{a.code} · {a.area || 'Area N/A'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-300">
                      <div>{a.email}</div>
                      <div className="font-mono tabular-nums text-slate-400">{a.mobile}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-300">{a.doName || a.doId}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-100">{count}</td>
                    <td className="px-4 py-3">
                      <StatusText label={a.isActive ? 'Active' : 'Deactivated'} tone={a.isActive ? 'green' : 'red'} />
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-3">
                        <button onClick={() => openAgentModal(a)} className="text-xs font-medium text-blue-400 hover:text-blue-300">
                          Edit
                        </button>
                        {count > 0 && (
                          <button
                            onClick={() => {
                              setTransferSource(a);
                              const other = agents.find((x) => x.isActive && x.id !== a.id);
                              setTransferTargetId(other?.id || '');
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-300 hover:text-white"
                          >
                            <ArrowRightLeft className="w-3 h-3" /> Reassign
                          </button>
                        )}
                        <button
                          onClick={() => toggleAgentActive(a)}
                          className={`text-xs font-medium ${a.isActive ? 'text-rose-400 hover:text-rose-300' : 'text-emerald-400 hover:text-emerald-300'}`}
                        >
                          {a.isActive ? 'Deactivate' : 'Reactivate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* DO Modal */}
      <Modal open={doModalOpen} onClose={() => setDoModalOpen(false)} title={editingDO ? 'Edit Development Officer' : 'Add Development Officer'} width="sm">
        <form onSubmit={handleSaveDO} className="space-y-3">
          <div>
            <label className={labelCls}>Full Name *</label>
            <input type="text" required value={doName} onChange={(e) => setDoName(e.target.value)} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Code *</label>
              <input type="text" required value={doCode} onChange={(e) => setDoCode(e.target.value)} placeholder="DO-C" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Mobile *</label>
              <input type="tel" maxLength={10} required value={doMobile} onChange={(e) => setDoMobile(e.target.value.replace(/\D/g, '').slice(0, 10))} className={`${inputCls} font-mono`} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Google Email (Invite) *</label>
            <input type="email" required disabled={Boolean(editingDO)} value={doEmail} onChange={(e) => setDoEmail(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Zone</label>
            <input type="text" value={doZone} onChange={(e) => setDoZone(e.target.value)} className={inputCls} />
          </div>
          {editingDO && (
            <label className="flex items-center gap-2 text-xs font-medium text-slate-300 pt-1">
              <input type="checkbox" checked={doActive} onChange={(e) => setDoActive(e.target.checked)} className="rounded border-slate-600 bg-[#0b1120]" />
              Active Account
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDoModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save DO</button>
          </div>
        </form>
      </Modal>

      {/* Agent Modal */}
      <Modal open={agentModalOpen} onClose={() => setAgentModalOpen(false)} title={editingAgent ? 'Edit Agent' : 'Add Agent'} width="sm">
        <form onSubmit={handleSaveAgent} className="space-y-3">
          <div>
            <label className={labelCls}>Full Name *</label>
            <input type="text" required value={agName} onChange={(e) => setAgName(e.target.value)} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Code *</label>
              <input type="text" required value={agCode} onChange={(e) => setAgCode(e.target.value)} placeholder="AG-A3" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Mobile *</label>
              <input type="tel" maxLength={10} required value={agMobile} onChange={(e) => setAgMobile(e.target.value.replace(/\D/g, '').slice(0, 10))} className={`${inputCls} font-mono`} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Google Email (Invite) *</label>
            <input type="email" required disabled={Boolean(editingAgent)} value={agEmail} onChange={(e) => setAgEmail(e.target.value)} className={inputCls} />
          </div>
          {isAdmin && (
            <div>
              <label className={labelCls}>Assigned Development Officer *</label>
              <select required value={agDoId} onChange={(e) => setAgDoId(e.target.value)} className={inputCls}>
                {dos.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.code})</option>)}
              </select>
            </div>
          )}
          <div>
            <label className={labelCls}>Territory / Area</label>
            <input type="text" value={agArea} onChange={(e) => setAgArea(e.target.value)} className={inputCls} />
          </div>
          {editingAgent && (
            <label className="flex items-center gap-2 text-xs font-medium text-slate-300 pt-1">
              <input type="checkbox" checked={agActive} onChange={(e) => setAgActive(e.target.checked)} className="rounded border-slate-600 bg-[#0b1120]" />
              Active Account
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAgentModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Agent</button>
          </div>
        </form>
      </Modal>

      {/* Reassign All Agent Leads Modal */}
      <Modal
        open={Boolean(transferSource)}
        onClose={() => setTransferSource(null)}
        title={`Transfer Leads from ${transferSource?.name || ''}`}
        subtitle="Stage history, notes, and visits are preserved permanently."
        width="sm"
      >
        <form onSubmit={handleTransferLeads} className="space-y-4">
          <select required value={transferTargetId} onChange={(e) => setTransferTargetId(e.target.value)} className={inputCls}>
            <option value="">Select destination agent</option>
            {agents
              .filter((a) => a.isActive && a.id !== transferSource?.id)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.code}) · {a.doName || a.doId}
                </option>
              ))}
          </select>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTransferSource(null)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnDangerCls}>Transfer All Leads</button>
          </div>
        </form>
      </Modal>
      {/* Master Admin Modal */}
      <Modal
        open={adminModalOpen}
        onClose={() => setAdminModalOpen(false)}
        title={editingAdmin ? 'Edit Master Admin' : 'Add Master Admin'}
        subtitle="Grants full organization-wide access when they sign in with Google."
        width="sm"
      >
        <form onSubmit={handleSaveAdmin} className="space-y-3">
          <div>
            <label className={labelCls}>Full Name *</label>
            <input
              type="text"
              required
              value={adminName}
              onChange={(e) => setAdminName(e.target.value)}
              placeholder="e.g. Suresh Admin"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Google Email (Invite) *</label>
            <input
              type="email"
              required
              disabled={Boolean(editingAdmin)}
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              placeholder="admin@gmail.com"
              className={inputCls}
            />
          </div>
          {editingAdmin && (
            <label className="flex items-center gap-2 text-xs font-medium text-slate-300 pt-1">
              <input
                type="checkbox"
                checked={adminActive}
                onChange={(e) => setAdminActive(e.target.checked)}
                className="rounded border-slate-600 bg-[#0b1120]"
              />
              Active Account
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAdminModalOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" className={btnPrimaryCls}>
              Save Admin
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
