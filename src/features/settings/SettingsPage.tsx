import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useData } from '../../context/DataContext.tsx';
import { parseFriendlyError } from '../../lib/firebase.ts';
import {
  deleteLeadStageSafely,
  reorderStages,
  saveLeadSource,
  saveLeadStage,
  saveProduct,
} from '../../services/leadTrackService.ts';
import type { LeadStage, StageCategory } from '../../types/index.ts';
import {
  Modal,
  SectionHeader,
  StatusText,
  btnBlueCls,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
  labelCls,
} from '../../components/UI.tsx';

export const SettingsPage: React.FC = () => {
  const { stages, products, sources, leads, notify, refresh } = useData();
  const [tab, setTab] = useState<'stages' | 'products' | 'sources'>('stages');

  // Stage modal
  const [stageModal, setStageModal] = useState(false);
  const [editingStage, setEditingStage] = useState<LeadStage | null>(null);
  const [stageName, setStageName] = useState('');
  const [stageCat, setStageCat] = useState<StageCategory>('open');
  const [stageActive, setStageActive] = useState(true);

  // Product form
  const [prodName, setProdName] = useState('');
  const [prodCat, setProdCat] = useState('');
  const [prodDesc, setProdDesc] = useState('');

  // Source form
  const [srcName, setSrcName] = useState('');

  const orderedStages = [...stages].sort((a, b) => a.sortOrder - b.sortOrder);

  const openStageModal = (s?: LeadStage) => {
    setEditingStage(s || null);
    setStageName(s?.name || '');
    setStageCat(s?.category || 'open');
    setStageActive(s ? s.isActive : true);
    setStageModal(true);
  };

  const handleSaveStage = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveLeadStage({
        existing: editingStage || undefined,
        name: stageName,
        category: stageCat,
        sortOrder: editingStage ? editingStage.sortOrder : orderedStages.length + 1,
        isActive: stageActive,
      });
      setStageModal(false);
      notify(editingStage ? 'Stage updated.' : 'Stage added.', 'success');
      await refresh();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  const moveStage = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= orderedStages.length) return;
    const copy = [...orderedStages];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    try {
      await reorderStages(copy);
      notify('Stage order updated.', 'success');
      await refresh();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  const handleDeleteStage = async (stage: LeadStage) => {
    try {
      await deleteLeadStageSafely(stage.id, leads);
      notify(`Deleted stage "${stage.name}".`, 'success');
      await refresh();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim()) return;
    try {
      await saveProduct({
        name: prodName,
        category: prodCat,
        description: prodDesc,
        sortOrder: products.length + 1,
        isActive: true,
      });
      setProdName('');
      setProdCat('');
      setProdDesc('');
      notify('Product added.', 'success');
      await refresh();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!srcName.trim()) return;
    try {
      await saveLeadSource({
        name: srcName,
        sortOrder: sources.length + 1,
        isActive: true,
      });
      setSrcName('');
      notify('Lead source added.', 'success');
      await refresh();
    } catch (err) {
      notify(parseFriendlyError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Settings & Configuration"
        subtitle="Manage pipeline stages, insurance products, and lead acquisition sources."
      />

      <div className="flex items-center gap-1 p-1 bg-[#0b1120] border border-slate-800/90 rounded-lg w-fit">
        {([
          { id: 'stages', label: 'Lead Stages' },
          { id: 'products', label: 'Products' },
          { id: 'sources', label: 'Lead Sources' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === t.id ? 'bg-slate-800 text-slate-50 shadow-sm' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Stages */}
      {tab === 'stages' && (
        <section className="surface-card rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-50">Configurable Lead Stages</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Stages currently assigned to leads cannot be deleted — deactivate them instead.
              </p>
            </div>
            <button onClick={() => openStageModal()} className={btnBlueCls}>
              <Plus className="w-4 h-4" /> Add Stage
            </button>
          </div>
          <div className="divide-y divide-slate-800/70">
            {orderedStages.map((s, idx) => {
              const usedCount = leads.filter((l) => l.stageId === s.id).length;
              return (
                <div key={s.id} className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-800/35 transition-colors">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs text-slate-500 w-5">{idx + 1}.</span>
                      <span className="text-sm font-medium text-slate-100">{s.name}</span>
                      <StatusText
                        label={s.category.charAt(0).toUpperCase() + s.category.slice(1)}
                        tone={s.category === 'won' ? 'green' : s.category === 'lost' ? 'red' : 'blue'}
                      />
                      {!s.isActive && <StatusText label="Inactive" tone="neutral" />}
                    </div>
                    <div className="text-xs text-slate-400 pl-7 mt-0.5 font-mono tabular-nums">
                      {usedCount} lead{usedCount === 1 ? '' : 's'} currently in this stage
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveStage(idx, -1)}
                      className="p-1.5 rounded-md border border-slate-700/80 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                      aria-label={`Move ${s.name} up`}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === orderedStages.length - 1}
                      onClick={() => moveStage(idx, 1)}
                      className="p-1.5 rounded-md border border-slate-700/80 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                      aria-label={`Move ${s.name} down`}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openStageModal(s)}
                      className="px-2.5 py-1.5 text-xs font-medium text-blue-400 hover:text-blue-300"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteStage(s)}
                      className="p-1.5 rounded-md text-rose-400 hover:bg-rose-500/15"
                      aria-label={`Delete ${s.name}`}
                      title={usedCount > 0 ? 'Stage is in use and cannot be deleted' : 'Delete stage'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Products */}
      {tab === 'products' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleAddProduct} className="surface-card rounded-xl p-5 space-y-3 h-fit">
            <h2 className="text-base font-semibold text-slate-50">Add Product</h2>
            <div>
              <label className={labelCls}>Product Name *</label>
              <input type="text" required value={prodName} onChange={(e) => setProdName(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Category</label>
              <input type="text" value={prodCat} onChange={(e) => setProdCat(e.target.value)} placeholder="Protection, Savings..." className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Description</label>
              <textarea rows={2} value={prodDesc} onChange={(e) => setProdDesc(e.target.value)} className={inputCls} />
            </div>
            <button type="submit" className={btnPrimaryCls}>Add Product</button>
          </form>
          <div className="lg:col-span-2 surface-card rounded-xl divide-y divide-slate-800/70">
            {products.map((p) => (
              <div key={p.id} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-800/35 transition-colors">
                <div>
                  <div className="text-sm font-medium text-slate-100">{p.name}</div>
                  <div className="text-xs text-slate-400">{p.category || 'General'} · {p.description || '—'}</div>
                </div>
                <button
                  onClick={async () => {
                    try {
                      await saveProduct({
                        existing: p,
                        name: p.name,
                        category: p.category || '',
                        description: p.description || '',
                        sortOrder: p.sortOrder,
                        isActive: !p.isActive,
                      });
                      notify(`Product "${p.name}" ${p.isActive ? 'deactivated' : 'activated'}.`, 'success');
                      await refresh();
                    } catch (err) {
                      notify(parseFriendlyError(err), 'error');
                    }
                  }}
                  className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
                >
                  {p.isActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sources */}
      {tab === 'sources' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleAddSource} className="surface-card rounded-xl p-5 space-y-3 h-fit">
            <h2 className="text-base font-semibold text-slate-50">Add Lead Source</h2>
            <div>
              <label className={labelCls}>Source Name *</label>
              <input type="text" required value={srcName} onChange={(e) => setSrcName(e.target.value)} placeholder="Branch Walk-in" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimaryCls}>Add Source</button>
          </form>
          <div className="lg:col-span-2 surface-card rounded-xl divide-y divide-slate-800/70">
            {sources.map((s) => (
              <div key={s.id} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-800/35 transition-colors">
                <div className="text-sm font-medium text-slate-100">
                  {s.name} {!s.isActive && <span className="text-xs text-slate-500">(Inactive)</span>}
                </div>
                <button
                  onClick={async () => {
                    try {
                      await saveLeadSource({
                        existing: s,
                        name: s.name,
                        sortOrder: s.sortOrder,
                        isActive: !s.isActive,
                      });
                      notify(`Lead source "${s.name}" ${s.isActive ? 'deactivated' : 'activated'}.`, 'success');
                      await refresh();
                    } catch (err) {
                      notify(parseFriendlyError(err), 'error');
                    }
                  }}
                  className="text-xs font-medium text-blue-400 hover:text-blue-300"
                >
                  {s.isActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <Modal open={stageModal} onClose={() => setStageModal(false)} title={editingStage ? 'Edit Lead Stage' : 'Add Lead Stage'} width="sm">
        <form onSubmit={handleSaveStage} className="space-y-3">
          <div>
            <label className={labelCls}>Stage Name *</label>
            <input type="text" required value={stageName} onChange={(e) => setStageName(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Stage Category *</label>
            <select value={stageCat} onChange={(e) => setStageCat(e.target.value as StageCategory)} className={inputCls}>
              <option value="open">Open (Active Pipeline)</option>
              <option value="won">Won (Policy Issued)</option>
              <option value="lost">Lost (Closed Lost)</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-300 pt-1">
            <input type="checkbox" checked={stageActive} onChange={(e) => setStageActive(e.target.checked)} className="rounded border-slate-600 bg-[#0b1120]" />
            Active Stage
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setStageModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Stage</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
