import React, { useState } from 'react';
import { Bell, FolderOpen, HardDrive, Image, Music, ShieldCheck } from 'lucide-react';
import type {
  AndroidPermissionSpec,
  DetectedAndroidRuntime,
  PermissionCapability,
  SequentialPermissionQueueState,
} from '../engine/permissionsManager';

interface AutoPermissionPopupProps {
  open: boolean;
  runtime: DetectedAndroidRuntime;
  queueState: SequentialPermissionQueueState | null;
  onResolveStep: (perm: AndroidPermissionSpec, allow: boolean) => Promise<void>;
}

function getPermissionIcon(capability: PermissionCapability) {
  switch (capability) {
    case 'videoStorage':
    case 'partialMedia':
      return <FolderOpen className="w-5 h-5 text-[#00FFFF]" />;
    case 'imageStorage':
      return <Image className="w-5 h-5 text-[#00F3FF]" />;
    case 'audioStorage':
      return <Music className="w-5 h-5 text-[#00FFFF]" />;
    case 'notifications':
      return <Bell className="w-5 h-5 text-[#00F3FF]" />;
    case 'persistentStorage':
      return <HardDrive className="w-5 h-5 text-[#00FFFF]" />;
    default:
      return <ShieldCheck className="w-5 h-5 text-[#00FFFF]" />;
  }
}

/**
 * Emulates native Android runtime system permission dialogs launched automatically
 * one-by-one on startup over the active workspace (no separate permission screen).
 */
export const AutoPermissionPopup: React.FC<AutoPermissionPopupProps> = ({
  open,
  runtime,
  queueState,
  onResolveStep,
}) => {
  const [busy, setBusy] = useState(false);

  if (!open || !queueState || queueState.completed) return null;
  const activePerm = queueState.permissions[queueState.currentIndex];
  if (!activePerm) return null;

  const stepNumber = queueState.currentIndex + 1;
  const totalSteps = queueState.permissions.length;

  const handleDecision = async (allow: boolean) => {
    setBusy(true);
    try {
      await onResolveStep(activePerm, allow);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auto-perm-popup-title"
      data-testid="auto-permission-popup"
      data-perm-step={stepNumber}
      data-perm-total={totalSteps}
      data-perm-id={activePerm.id}
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
    >
      <div className="w-full max-w-[340px] rounded-2xl border border-[#00F3FF]/35 bg-[#0A0D14]/95 backdrop-blur-xl p-5 shadow-[0_18px_50px_rgba(0,0,0,0.85)] space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="w-10 h-10 rounded-full bg-[#00FFFF]/12 border border-[#00FFFF]/40 flex items-center justify-center shrink-0">
            {getPermissionIcon(activePerm.capability)}
          </div>
          <span
            data-testid="auto-perm-step-badge"
            className="text-[10px] font-mono-tabular px-2 py-0.5 rounded-full border border-[#00F3FF]/35 bg-[#00F3FF]/10 text-[#00FFFF]"
          >
            {stepNumber} of {totalSteps}
          </span>
        </div>

        <div className="space-y-1.5">
          <h2
            id="auto-perm-popup-title"
            className="text-sm font-semibold text-white leading-snug"
          >
            Allow <span className="text-[#00FFFF]">RORN</span> to access{' '}
            {activePerm.label.toLowerCase()}?
          </h2>
          <p className="text-[11px] text-zinc-300 leading-relaxed">
            {activePerm.requiredForFeature}
          </p>
          <p
            data-testid="auto-perm-detected-os"
            className="text-[10px] font-mono-tabular text-zinc-400 pt-0.5 truncate"
          >
            {runtime.isAndroid
              ? `Android ${runtime.androidVersion} (API ${runtime.apiLevel})`
              : `API ${runtime.apiLevel}`}{' '}
            · {activePerm.manifestPermission.replace('android.permission.', '')}
          </p>
        </div>

        <div className="flex flex-col gap-1.5 pt-1">
          <button
            type="button"
            data-testid="auto-perm-allow-btn"
            disabled={busy}
            onClick={() => void handleDecision(true)}
            className="min-h-[40px] w-full rounded-xl bg-[#00FFFF] hover:bg-[#00F3FF] text-xs font-semibold text-black transition-colors disabled:opacity-50"
          >
            {busy ? 'Allowing...' : 'Allow'}
          </button>
          <button
            type="button"
            data-testid="auto-perm-dismiss-btn"
            disabled={busy}
            onClick={() => void handleDecision(false)}
            className="min-h-[40px] w-full rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.1] text-xs font-medium text-zinc-200 transition-colors disabled:opacity-50"
          >
            Don&apos;t allow
          </button>
        </div>
      </div>
    </div>
  );
};
