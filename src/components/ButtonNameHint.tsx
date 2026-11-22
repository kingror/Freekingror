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
  mode: 'click' | 'hover';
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
  const activeElRef = useRef<HTMLElement | null>(null);
  const activeModeRef = useRef<'click' | 'hover' | null>(null);

  useEffect(() => {
    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const dismissHint = () => {
      clearTimer();
      activeElRef.current = null;
      activeModeRef.current = null;
      setHint(null);
    };

    const showForElement = (el: HTMLElement, mode: 'click' | 'hover') => {
      const candidateLabel = getButtonCandidateLabel(el);
      if (!candidateLabel) return;
      const visibleText = normalizeButtonDisplayLabel(el.innerText ?? el.textContent ?? '');
      if (!shouldShowFloatingButtonLabel({ visibleText, candidateLabel })) {
        if (mode === 'hover' && activeModeRef.current === 'hover') {
          dismissHint();
        }
        return;
      }

      // Prevent jitter/vibration when pointer moves across child SVG paths of the same button
      if (mode === 'hover' && activeElRef.current === el) {
        return;
      }

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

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
      activeElRef.current = el;
      activeModeRef.current = mode;
      setHint({
        label: candidateLabel,
        x: coords.x,
        y: coords.y,
        placement: coords.placement,
        mode,
      });

      if (mode === 'click') {
        timerRef.current = window.setTimeout(() => {
          activeElRef.current = null;
          activeModeRef.current = null;
          timerRef.current = null;
          setHint(null);
        }, BUTTON_NAME_HINT_CLICK_TIMEOUT_MS);
      }
    };

    const handleClick = (e: MouseEvent) => {
      const btn = resolveButtonTarget(e.target);
      if (!btn) {
        dismissHint();
        return;
      }
      // Always allow the button's own click action to execute normally;
      // show the floating label for 2 seconds alongside the action.
      showForElement(btn, 'click');
    };

    const handlePointerOver = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const btn = resolveButtonTarget(e.target);
      if (!btn) return;
      // Avoid overriding an active 2-second click hint while still on the same button
      if (activeModeRef.current === 'click' && activeElRef.current === btn) return;
      showForElement(btn, 'hover');
    };

    const handlePointerOut = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const fromBtn = resolveButtonTarget(e.target);
      if (!fromBtn || activeElRef.current !== fromBtn) return;
      if (e.relatedTarget instanceof Node && fromBtn.contains(e.relatedTarget)) return;
      const toBtn = resolveButtonTarget(e.relatedTarget);
      if (fromBtn !== toBtn) {
        if (activeModeRef.current === 'hover') {
          dismissHint();
        } else if (e.relatedTarget instanceof Node) {
          activeElRef.current = null;
        }
      }
    };

    document.addEventListener('click', handleClick, true);
    document.addEventListener('pointerover', handlePointerOver, true);
    document.addEventListener('pointerout', handlePointerOut, true);
    return () => {
      clearTimer();
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('pointerover', handlePointerOver, true);
      document.removeEventListener('pointerout', handlePointerOut, true);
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
