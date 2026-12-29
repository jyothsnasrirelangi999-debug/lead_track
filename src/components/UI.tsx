import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { ToastItem } from '../context/DataContext.tsx';

export const SectionHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, action }) => (
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
    <div className="min-w-0">
      <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-50 truncate">
        {title}
      </h1>
      {subtitle && <p className="text-sm text-slate-400 mt-1">{subtitle}</p>}
    </div>
    {action && <div className="flex items-center gap-2 shrink-0 flex-wrap">{action}</div>}
  </div>
);

export const MetricCard: React.FC<{
  label: string;
  value: string | number;
  detail?: string;
  tone?: 'default' | 'green' | 'blue' | 'amber' | 'red';
  onClick?: () => void;
}> = ({ label, value, detail, tone = 'default', onClick }) => {
  const valueTone =
    tone === 'green'
      ? 'text-emerald-400'
      : tone === 'blue'
        ? 'text-blue-400'
        : tone === 'amber'
          ? 'text-amber-400'
          : tone === 'red'
            ? 'text-rose-400'
            : 'text-slate-50';

  const hoverBorder =
    tone === 'green'
      ? 'hover:border-emerald-500/40'
      : tone === 'blue'
        ? 'hover:border-blue-500/40'
        : tone === 'amber'
          ? 'hover:border-amber-500/40'
          : tone === 'red'
            ? 'hover:border-rose-500/40'
            : 'hover:border-slate-600/80';

  const interactive = Boolean(onClick);
  const Tag = interactive ? 'button' : 'div';

  return (
    <Tag
      type={interactive ? 'button' : undefined}
      onClick={onClick}
      className={`text-left w-full surface-card rounded-xl p-4 sm:p-5 transition-all duration-150 ${
        interactive
          ? `${hoverBorder} hover:bg-[#131d33] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500`
          : ''
      }`}
    >
      <div className="text-xs font-medium text-slate-400 truncate tracking-[0.01em]">{label}</div>
      <div
        className={`text-2xl font-semibold tracking-tight mt-2 tabular-nums font-mono ${valueTone}`}
      >
        {value}
      </div>
      {detail && <div className="text-xs text-slate-400/90 mt-1.5 truncate">{detail}</div>}
    </Tag>
  );
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  width?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, width = 'md', children }) => {
  if (!open) return null;
  const maxW = width === 'sm' ? 'max-w-md' : width === 'lg' ? 'max-w-2xl' : 'max-w-lg';
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#020617]/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxW} bg-[#0f172a] rounded-t-2xl sm:rounded-xl border border-slate-700/70 shadow-2xl shadow-black/60 max-h-[92vh] flex flex-col`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-800 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-50 truncate">{title}</h2>
            {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="surface-card rounded-xl p-8 sm:p-10 text-center">
    <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
    <p className="text-xs text-slate-400 mt-1.5 max-w-md mx-auto leading-relaxed">{description}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>
);

export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="surface-card rounded-xl p-5 space-y-3 animate-pulse">
    <div className="h-5 w-48 bg-slate-800 rounded" />
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-10 w-full bg-slate-800/60 rounded-lg" />
    ))}
  </div>
);

export const ProgressBar: React.FC<{
  percent: number;
  tone?: 'blue' | 'green' | 'amber' | 'red';
}> = ({ percent, tone }) => {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const resolved =
    tone ?? (clamped >= 100 ? 'green' : clamped >= 60 ? 'blue' : clamped >= 25 ? 'amber' : 'red');
  const barColor =
    resolved === 'green'
      ? 'bg-emerald-500'
      : resolved === 'blue'
        ? 'bg-blue-500'
        : resolved === 'amber'
          ? 'bg-amber-400'
          : 'bg-rose-500';
  return (
    <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
      <div
        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
};

export const StatusText: React.FC<{
  label: string;
  tone: 'neutral' | 'green' | 'blue' | 'amber' | 'red';
}> = ({ label, tone }) => {
  const cls =
    tone === 'green'
      ? 'text-emerald-400'
      : tone === 'blue'
        ? 'text-blue-400'
        : tone === 'amber'
          ? 'text-amber-400'
          : tone === 'red'
            ? 'text-rose-400'
            : 'text-slate-400';
  return <span className={`text-xs font-semibold whitespace-nowrap ${cls}`}>{label}</span>;
};

export const ToastStack: React.FC<{
  items: ToastItem[];
  onDismiss: (id: string) => void;
}> = ({ items, onDismiss }) => {
  if (items.length === 0) return null;
  return (
    <div className="fixed top-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]">
      {items.map((item) => {
        const Icon =
          item.type === 'error' ? AlertCircle : item.type === 'info' ? Info : CheckCircle2;
        const colors =
          item.type === 'error'
            ? 'bg-[#1c1017] border-rose-500/40 text-rose-200'
            : item.type === 'info'
              ? 'bg-[#10182a] border-blue-500/40 text-blue-100'
              : 'bg-[#0b1f1a] border-emerald-500/40 text-emerald-200';
        return (
          <div
            key={item.id}
            className={`flex items-start gap-2.5 px-3.5 py-3 rounded-lg border shadow-xl shadow-black/40 backdrop-blur-sm text-xs font-medium ${colors}`}
          >
            <Icon className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="flex-1 leading-relaxed">{item.message}</span>
            <button
              onClick={() => onDismiss(item.id)}
              className="opacity-70 hover:opacity-100 shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export const inputCls =
  'w-full rounded-lg border border-slate-700/80 bg-[#0b1120] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-900 disabled:text-slate-500 transition-colors';
export const labelCls = 'block text-xs font-medium text-slate-300 mb-1.5';
export const btnPrimaryCls =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-slate-100 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-white transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[40px]';
export const btnBlueCls =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 shadow-sm shadow-blue-950/50 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[40px]';
export const btnSecondaryCls =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700/90 bg-slate-800/70 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700/80 hover:text-white transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[40px]';
export const btnDangerCls =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-rose-500/35 bg-rose-500/12 px-4 py-2 text-sm font-medium text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[40px]';
