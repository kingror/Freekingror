import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { DetectedAndroidRuntime } from '../engine/permissionsManager';

interface AutoPermissionPopupProps {
  open: boolean;
  runtime: DetectedAndroidRuntime;
  onAllow: () => Promise<void>;
  onDismiss: () => void;
}

export const AutoPermissionPopup: React.FC<AutoPermissionPopupProps> = ({
  open,
  runtime,
  onAllow,
  onDismiss,
}) => {
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleAllow = async () => {
    setBusy(true);
    try {
      await onAllow();
    } finally {
      setBusy(false);
    }
  };

  const versionTitle = runtime.isAndroid
    ? `Android ${runtime.androidVersion} (API ${runtime.apiLevel})`
    : `Studio Media Access`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auto-perm-popup-title"
      data-testid="auto-permission-popup"
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-sm rounded-2xl border border-emerald-400/30 bg-[#10141E] p-5 shadow-2xl space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-emerald-300" />
          </div>
          <div className="min-w-0">
            <h2
              id="auto-perm-popup-title"
              className="text-sm font-semibold text-white leading-snug"
            >
              Allow RORN Media &amp; Export Access?
            </h2>
            <p
              data-testid="auto-perm-detected-os"
              className="text-[11px] font-mono-tabular text-emerald-300 mt-0.5"
            >
              {versionTitle} · {runtime.profile.storageModel}
            </p>
          </div>
        </div>

        <ul
          data-testid="auto-perm-scope-list"
          className="space-y-1.5 rounded-xl border border-white/10 bg-[#0A0D13] p-3"
        >
          {runtime.requiredPermissions.map((perm) => (
            <li key={perm.id} className="text-[11px] text-zinc-200 flex items-start gap-2">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
              <div className="min-w-0">
                <div className="font-medium text-white truncate">{perm.label}</div>
                <div className="text-[10px] text-zinc-400 leading-snug">
                  {perm.requiredForFeature}
                </div>
              </div>
            </li>
          ))}
        </ul>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="auto-perm-dismiss-btn"
            disabled={busy}
            onClick={onDismiss}
            className="min-h-[40px] rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-zinc-300 disabled:opacity-50"
          >
            Not Now
          </button>
          <button
            type="button"
            data-testid="auto-perm-allow-btn"
            disabled={busy}
            onClick={handleAllow}
            className="min-h-[40px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-slate-950 transition-colors disabled:opacity-50"
          >
            {busy ? 'Requesting...' : 'Allow'}
          </button>
        </div>
      </div>
    </div>
  );
};
