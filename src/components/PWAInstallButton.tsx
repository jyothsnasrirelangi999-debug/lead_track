import React, { useState } from 'react';
import { Download, RefreshCw, WifiOff } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { useData } from '../context/DataContext.tsx';
import { Modal } from './UI.tsx';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center gap-1.5 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 text-slate-200 font-medium hover:bg-slate-700/80 hover:text-white transition-colors whitespace-nowrap shrink-0 ${
            compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs'
          }`}
        >
          <Download className="w-3.5 h-3.5" />
          Install iOS
        </button>
        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Install LeadTrack on iPhone"
          width="sm"
        >
          <ol className="space-y-3 text-sm text-slate-300 list-decimal list-inside">
            <li>Tap the <strong className="text-slate-100">Share</strong> button in Safari toolbar.</li>
            <li>Scroll down and choose <strong className="text-slate-100">Add to Home Screen</strong>.</li>
            <li>Tap <strong className="text-slate-100">Add</strong> to launch LeadTrack in standalone mode.</li>
          </ol>
        </Modal>
      </>
    );
  }

  return null;
};

export const SyncStatusBar: React.FC = () => {
  const { isOnline, pendingDrafts, isSyncing, syncNow } = useData();
  const pendingCount = pendingDrafts.length;

  if (isOnline && pendingCount === 0) return null;

  return (
    <div
      className={`px-4 py-2 text-xs font-medium flex items-center justify-between gap-3 border-b ${
        !isOnline
          ? 'bg-amber-950/50 border-amber-500/25 text-amber-300'
          : 'bg-blue-950/50 border-blue-500/25 text-blue-200'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {!isOnline && <WifiOff className="w-3.5 h-3.5 shrink-0" />}
        <span className="truncate">
          {!isOnline
            ? `Offline mode — ${pendingCount > 0 ? `${pendingCount} lead(s) queued safely on this device` : 'new leads will queue locally and sync automatically when online'}`
            : isSyncing
              ? `Synchronizing ${pendingCount} offline lead(s)...`
              : `${pendingCount} offline lead(s) pending sync`}
        </span>
      </div>
      {isOnline && pendingCount > 0 && (
        <button
          type="button"
          onClick={syncNow}
          disabled={isSyncing}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600/20 border border-blue-500/40 text-blue-200 hover:bg-blue-600/30 transition-colors shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
          Sync Now
        </button>
      )}
    </div>
  );
};
