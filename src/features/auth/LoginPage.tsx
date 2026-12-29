import React, { useState } from 'react';
import { AlertCircle, Check, Copy, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { isStandalonePWA } from '../../lib/firebase.ts';
import { PWAInstallButton } from '../../components/PWAInstallButton.tsx';

export const LoginPage: React.FC = () => {
  const { loginWithGoogle, authError, deactivatedReason } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const isStandalone = isStandalonePWA();

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  const handleLogin = async () => {
    setSubmitting(true);
    try {
      await loginWithGoogle();
    } finally {
      setSubmitting(false);
    }
  };

  const errorBanner = deactivatedReason || authError;

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col lg:flex-row">
      {/* Left Brand Column with Architectural Obsidian Backdrop */}
      <div className="relative lg:w-[48%] bg-[#070B14] overflow-hidden border-b lg:border-b-0 lg:border-r border-slate-800/80 p-8 sm:p-12 lg:p-16 flex flex-col justify-between min-h-[420px] lg:min-h-screen">
        <img
          src="/src/assets/images/leadtrack_dark_backdrop_1798558026821.jpg"
          alt="Abstract dark architectural glass facade"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#070B14] via-[#070B14]/75 to-[#070B14]/60"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-blue-700 shadow-lg shadow-blue-950/60 flex items-center justify-center shrink-0">
              <span className="text-sm font-bold text-white">LT</span>
            </div>
            <span className="text-lg font-semibold tracking-tight text-slate-50">LeadTrack</span>
          </div>
          <PWAInstallButton compact />
        </div>

        <div className="relative z-10 py-12 lg:py-0 max-w-md">
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight text-slate-50 text-balance">
            Sales pipeline and team target tracking built for field agents.
          </h1>
          <p className="text-sm sm:text-base text-slate-300 mt-4 leading-relaxed">
            Organize customer leads, track stage history, coordinate Development Officer meetings,
            and measure monthly IST achievements without spreadsheets.
          </p>

          <div className="grid grid-cols-3 gap-6 mt-10 pt-8 border-t border-slate-700/60">
            <div>
              <div className="text-sm font-semibold text-slate-50">3 Roles</div>
              <div className="text-xs text-slate-400 mt-1">Admin, DO &amp; Agent isolation</div>
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-50">IST Tracking</div>
              <div className="text-xs text-slate-400 mt-1">Asia/Kolkata monthly cycles</div>
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-50">Offline Ready</div>
              <div className="text-xs text-slate-400 mt-1">Installable mobile PWA</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-400">
          Invite-only access · Provisioned accounts only
        </div>
      </div>

      {/* Right Sign-In Column */}
      <div className="flex-1 app-canvas flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm surface-card rounded-2xl p-7 sm:p-8 shadow-2xl shadow-black/40">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-50">Sign in</h2>
          <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
            Use your provisioned Google account to open your assigned workspace.
          </p>

          {errorBanner && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-rose-500/35 bg-rose-500/12 px-3.5 py-3 text-xs font-medium text-rose-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span className="leading-relaxed">{errorBanner}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleLogin}
            disabled={submitting}
            className="mt-6 w-full min-h-[44px] flex items-center justify-center gap-3 rounded-lg border border-slate-700 bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-white transition-colors disabled:opacity-50 shadow-sm"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            {submitting ? 'Signing in...' : 'Continue with Google'}
          </button>

          {isStandalone && authError && !deactivatedReason && (
            <div className="mt-4 rounded-lg border border-slate-700/80 bg-slate-900/80 px-3.5 py-3 text-xs text-slate-300 space-y-2">
              <p className="leading-relaxed">
                Running in installed app mode. If sign-in stays blocked, close and reopen the app
                to load the latest update, or open LeadTrack in your main browser to sign in.
              </p>
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex items-center gap-1.5 font-medium text-blue-400 hover:text-blue-300 transition-colors"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    App link copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy app link for browser
                  </>
                )}
              </button>
            </div>
          )}

          <div className="mt-7 pt-6 border-t border-slate-800 flex items-start gap-2.5 text-xs text-slate-400">
            <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Public registration is disabled. Development Officer and Agent accounts are created
              by administrators and isolated per team. Deactivated accounts are blocked
              immediately.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
