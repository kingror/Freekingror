import React, { useEffect, useRef, useState } from 'react';
import {
  BUTTON_NAME_HINT_CLICK_TIMEOUT_MS,
  computeFloatingHintCoords,
  normalizeButtonDisplayLabel,
  shouldShowFloatingButtonLabel,
} from '../engine/buttonLabelHint';

interface ActiveHint {
  label: string;
  x: number;
  y: number;
  placement: 'above' | 'below';
}

function resolveButtonTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest('button, [role="button"]');
  if (!(el instanceof HTMLElement)) return null;
  if (el.dataset.testid?.startsWith('timeline-clip-')) return null;
  if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return null;
  return el;
}

function getButtonCandidateLabel(el: HTMLElement): string {
  const aria = el.getAttribute('aria-label');
  const title = el.getAttribute('title');
  const dataLabel = el.dataset.btnLabel;
  return normalizeButtonDisplayLabel(dataLabel || aria || title || '');
}

export const ButtonNameHint: React.FC = () => {
  const [hint, setHint] = useState<ActiveHint | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const dismissHint = () => {
      clearTimer();
      setHint(null);
    };

    const handleClick = (e: MouseEvent) => {
      const btn = resolveButtonTarget(e.target);
      if (!btn) {
        dismissHint();
        return;
      }

      const candidateLabel = getButtonCandidateLabel(btn);
      if (!candidateLabel) {
        dismissHint();
        return;
      }

      const visibleText = normalizeButtonDisplayLabel(btn.innerText ?? btn.textContent ?? '');
      if (!shouldShowFloatingButtonLabel({ visibleText, candidateLabel })) {
        dismissHint();
        return;
      }

      const rect = btn.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        dismissHint();
        return;
      }

      const coords = computeFloatingHintCoords({
        anchorLeft: rect.left,
        anchorTop: rect.top,
        anchorWidth: rect.width,
        anchorHeight: rect.height,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        estimatedWidth: Math.min(260, Math.max(110, candidateLabel.length * 7 + 28)),
      });

      clearTimer();
      setHint({
        label: candidateLabel,
        x: coords.x,
        y: coords.y,
        placement: coords.placement,
      });

      // Strictly display for 0.30s upon button click and auto-dismiss cleanly
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setHint(null);
      }, BUTTON_NAME_HINT_CLICK_TIMEOUT_MS);
    };

    document.addEventListener('click', handleClick, true);
    return () => {
      clearTimer();
      document.removeEventListener('click', handleClick, true);
    };
  }, []);

  if (!hint) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="button-name-callout"
      style={{
        left: `${hint.x}px`,
        top: `${hint.y}px`,
        transform:
          hint.placement === 'above'
            ? 'translate3d(-50%, -100%, 0)'
            : 'translate3d(-50%, 0, 0)',
      }}
      className="fixed z-[70] pointer-events-none px-2.5 py-1 rounded-lg border border-sky-400/45 bg-[#0D1320]/95 text-[11px] font-semibold text-sky-100 shadow-[0_6px_22px_rgba(0,0,0,0.65)] whitespace-nowrap"
    >
      {hint.label}
    </div>
  );
};
