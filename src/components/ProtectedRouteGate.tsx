import React from 'react';
import { AlertCircle, ArrowLeft, ExternalLink, Lock, LogIn } from 'lucide-react';
import { ROUTE_DEFINITIONS } from '../lib/routes';
import type { WasteSection } from '../types';

interface ProtectedRouteGateProps {
  section: WasteSection;
  isSigningIn?: boolean;
  authError?: string | null;
  isInIframe?: boolean;
  showNewTabOption?: boolean;
  standaloneUrl?: string;
  onSignIn: () => void;
  onBackToLanding: () => void;
}

export const ProtectedRouteGate: React.FC<ProtectedRouteGateProps> = ({
  section,
  isSigningIn = false,
  authError = null,
  isInIframe = false,
  showNewTabOption = false,
  standaloneUrl,
  onSignIn,
  onBackToLanding,
}) => {
  const routeDef = ROUTE_DEFINITIONS[section];
  const routeTitle = routeDef?.title ?? 'Workspace';
  const targetUrl = standaloneUrl || routeDef?.path || '/dashboard';
  const shouldShowNewTabAction = showNewTabOption || isInIframe;

  return (
    <div className="max-w-xl mx-auto px-4 sm:px-6 py-20">
      <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-8 text-center">
        <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/35 flex items-center justify-center text-emerald-700 dark:text-emerald-300 mx-auto mb-5">
          <Lock className="w-5 h-5" />
        </div>

        <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-2">
          Authentication Required
        </p>
        <h1 className="font-display text-2xl font-bold text-[#0B192C] dark:text-white">
          Sign in to access {routeTitle}
        </h1>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          Your personal dashboard, Gemini AI Waste Scanner, Scan Archive,
          WasteWatch reports, Research Lab audits, and EcoChallenge progress are
          protected and synced securely to your WasteWise account.
        </p>

        {authError && (
          <div
            role="alert"
            className="mt-5 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-500/35 text-left"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
              <div className="space-y-1.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                <p className="font-semibold">Google Sign-In could not complete here</p>
                <p>{authError}</p>
                {shouldShowNewTabAction && (
                  <p className="text-amber-800/90 dark:text-amber-200/90">
                    Signing in with Google works more reliably in a standalone browser tab outside the embedded preview.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="mt-7 flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={isSigningIn}
            onClick={onSignIn}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            {isSigningIn ? 'Signing in...' : 'Sign In with Google'}
          </button>

          {shouldShowNewTabAction && (
            <a
              href={targetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                showNewTabOption
                  ? 'bg-[#0B192C] hover:bg-emerald-800 dark:bg-emerald-900/60 dark:hover:bg-emerald-800/70 text-white border border-transparent dark:border-emerald-500/40'
                  : 'bg-slate-100 hover:bg-slate-200 dark:bg-[#0F2138] dark:hover:bg-[#163052] border border-slate-200 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100'
              }`}
            >
              <ExternalLink className="w-4 h-4" />
              Open WasteWise in New Tab
            </a>
          )}

          <button
            type="button"
            onClick={onBackToLanding}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-[#0F2138] dark:hover:bg-[#163052] border border-slate-200 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Public Landing
          </button>
        </div>

        {isInIframe && !authError && (
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            Embedded preview frames sometimes block Google Sign-In popups or browser storage. If sign-in does not open, use Open WasteWise in New Tab.
          </p>
        )}
      </div>
    </div>
  );
};
