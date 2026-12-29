import React, { useEffect, useState } from 'react';
import { AlertCircle, WifiOff } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useData } from '../../context/DataContext.tsx';
import { parseFriendlyError } from '../../lib/firebase.ts';
import { enqueueOfflineLead, generateIdempotencyKey } from '../../lib/offlineQueue.ts';
import { createLeadAtomic } from '../../services/leadTrackService.ts';
import { getISTDateString, getISTMonthKey, isValidIndianMobile } from '../../utils/ist.ts';
import { Modal, btnPrimaryCls, btnSecondaryCls, inputCls, labelCls } from '../../components/UI.tsx';

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
}

export const LeadFormModal: React.FC<Props> = ({ open, onClose, onCreated }) => {
  const { profile, effectiveScope, refreshPendingCount } = useAuth();
  const { agents, dos, products, sources, stages, isOnline, notify, refresh } = useData();

  const activeProducts = products.filter((p) => p.isActive);
  const activeSources = sources.filter((s) => s.isActive);
  const activeAgents = agents.filter((a) => a.isActive);
  const firstStage = [...stages].filter((s) => s.isActive).sort((a, b) => a.sortOrder - b.sortOrder)[0];

  const defaultAgentId =
    effectiveScope.role === 'agent' && effectiveScope.agentId
      ? effectiveScope.agentId
      : activeAgents[0]?.id || '';

  const [customerName, setCustomerName] = useState('');
  const [mobile, setMobile] = useState('');
  const [area, setArea] = useState('');
  const [occupation, setOccupation] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [productId, setProductId] = useState('');
  const [expectedPremium, setExpectedPremium] = useState('');
  const [nextFollowUpDate, setNextFollowUpDate] = useState(getISTDateString());
  const [notes, setNotes] = useState('');
  const [assignedAgentId, setAssignedAgentId] = useState(defaultAgentId);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setFormError('');
      setAssignedAgentId(defaultAgentId);
      setSourceId((prev) => prev || activeSources[0]?.id || '');
      setProductId((prev) => prev || activeProducts[0]?.id || '');
    }
  }, [open, defaultAgentId, activeSources, activeProducts]);

  const resetForm = () => {
    setCustomerName('');
    setMobile('');
    setArea('');
    setOccupation('');
    setExpectedPremium('');
    setNotes('');
    setNextFollowUpDate(getISTDateString());
    setFormError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!profile) return;
    if (customerName.trim().length < 2) {
      setFormError('Please enter a valid customer name (at least 2 characters).');
      return;
    }
    if (!isValidIndianMobile(mobile)) {
      setFormError('Please enter a valid 10-digit Indian mobile number starting with 6–9.');
      return;
    }
    if (area.trim().length < 2) {
      setFormError('Please enter the customer area or locality.');
      return;
    }
    const source = activeSources.find((s) => s.id === sourceId);
    const product = activeProducts.find((p) => p.id === productId);
    if (!source) {
      setFormError('Please select a lead source.');
      return;
    }
    if (!product) {
      setFormError('Please select a product interest.');
      return;
    }
    const expNum = Number(expectedPremium);
    if (expectedPremium === '' || Number.isNaN(expNum) || expNum < 0) {
      setFormError('Please enter a valid expected annual premium (0 or higher).');
      return;
    }
    const agent = activeAgents.find((a) => a.id === assignedAgentId) || activeAgents[0];
    if (!agent) {
      setFormError('No active agent available to assign this lead. Add an agent first.');
      return;
    }
    if (!firstStage) {
      setFormError('No active pipeline stage configured. Configure lead stages in Settings.');
      return;
    }

    const doName = dos.find((d) => d.id === agent.doId)?.name || agent.doName || agent.doId;
    const monthKey = getISTMonthKey(new Date());

    setSaving(true);
    try {
      // Offline mode: queue in IndexedDB with idempotency key for exactly-once sync (TC25)
      if (!isOnline) {
        const key = generateIdempotencyKey();
        await enqueueOfflineLead({
          idempotencyKey: key,
          customerName: customerName.trim(),
          mobile: mobile.trim(),
          area: area.trim(),
          occupation: occupation.trim(),
          sourceId: source.id,
          sourceName: source.name,
          productId: product.id,
          productName: product.name,
          expectedPremium: expNum,
          notes: notes.trim(),
          nextFollowUpDate,
          assignedAgentId: agent.id,
          assignedAgentName: agent.name,
          doId: agent.doId,
          doName,
          istMonthKey: monthKey,
          createdAtIso: new Date().toISOString(),
          syncStatus: 'pending',
          schemaVersion: 1,
        });
        await refreshPendingCount();
        notify('Saved offline. Lead will sync automatically when you reconnect.', 'info');
        resetForm();
        onClose();
        onCreated?.();
        return;
      }

      await createLeadAtomic({
        customerName: customerName.trim(),
        mobile: mobile.trim(),
        area: area.trim(),
        occupation: occupation.trim(),
        source,
        product,
        expectedPremium: expNum,
        notes: notes.trim(),
        nextFollowUpDate,
        firstStage,
        assignedAgent: agent,
        doName,
        actor: profile,
        istMonthKey: monthKey,
      });

      notify(`Lead "${customerName.trim()}" added to ${firstStage.name}.`, 'success');
      resetForm();
      await refresh();
      onClose();
      onCreated?.();
    } catch (err) {
      setFormError(parseFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add New Lead"
      subtitle={
        firstStage
          ? `Lead will start in "${firstStage.name}" stage.`
          : 'Create a customer sales opportunity.'
      }
      width="lg"
    >
      {!isOnline && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/12 px-3 py-2 text-xs text-amber-200">
          <WifiOff className="w-4 h-4 shrink-0 text-amber-400" />
          You are offline. This lead will be stored securely on your device and synced once online.
        </div>
      )}

      {formError && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-500/12 px-3 py-2.5 text-xs font-medium text-rose-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
          <span>{formError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls} htmlFor="lead-name">
              Customer Name *
            </label>
            <input
              id="lead-name"
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Ananya Reddy"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="lead-mobile">
              Mobile Number (10 digits) *
            </label>
            <input
              id="lead-mobile"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              required
              value={mobile}
              onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="9000030099"
              className={`${inputCls} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="lead-area">
              Area / Locality *
            </label>
            <input
              id="lead-area"
              type="text"
              required
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="e.g. Madhapur"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="lead-occupation">
              Occupation
            </label>
            <input
              id="lead-occupation"
              type="text"
              value={occupation}
              onChange={(e) => setOccupation(e.target.value)}
              placeholder="e.g. Software Engineer"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="lead-source">
              Lead Source *
            </label>
            <select
              id="lead-source"
              required
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
              className={inputCls}
            >
              <option value="">Select source</option>
              {activeSources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="lead-product">
              Product Interest *
            </label>
            <select
              id="lead-product"
              required
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className={inputCls}
            >
              <option value="">Select product</option>
              {activeProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="lead-premium">
              Expected Annual Premium (INR) *
            </label>
            <input
              id="lead-premium"
              type="number"
              min={0}
              step={500}
              required
              value={expectedPremium}
              onChange={(e) => setExpectedPremium(e.target.value)}
              placeholder="60000"
              className={`${inputCls} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="lead-followup">
              Next Follow-Up Date (IST)
            </label>
            <input
              id="lead-followup"
              type="date"
              value={nextFollowUpDate}
              onChange={(e) => setNextFollowUpDate(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>

        {effectiveScope.role !== 'agent' && (
          <div>
            <label className={labelCls} htmlFor="lead-agent">
              Assign to Agent *
            </label>
            <select
              id="lead-agent"
              required
              value={assignedAgentId}
              onChange={(e) => setAssignedAgentId(e.target.value)}
              className={inputCls}
            >
              <option value="">Select active agent</option>
              {activeAgents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.code}) · {a.doName || a.doId}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className={labelCls} htmlFor="lead-notes">
            Initial Notes
          </label>
          <textarea
            id="lead-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Preferred call time, family protection priorities, referral context..."
            className={inputCls}
          />
        </div>

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-slate-800">
          <button type="button" onClick={onClose} className={btnSecondaryCls}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={btnPrimaryCls}>
            {saving ? 'Saving...' : isOnline ? 'Save Lead' : 'Save Offline'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
