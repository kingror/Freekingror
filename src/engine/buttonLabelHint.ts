export const BUTTON_NAME_HINT_CLICK_TIMEOUT_MS = 1000;

export function normalizeButtonDisplayLabel(rawLabel: string | null | undefined): string {
  if (!rawLabel) return '';
  return rawLabel.replace(/\s+/g, ' ').trim();
}

export function shouldShowFloatingButtonLabel(params: {
  visibleText: string;
  candidateLabel: string;
}): boolean {
  const visible = normalizeButtonDisplayLabel(params.visibleText);
  const label = normalizeButtonDisplayLabel(params.candidateLabel);
  if (!label) return false;
  if (!visible) return true;
  if (visible.toLowerCase() === label.toLowerCase()) return false;
  if (visible.length <= 3) return true;
  if (visible.length <= 6 && label.length >= visible.length + 5) return true;
  return false;
}

export function computeFloatingHintCoords(params: {
  anchorLeft: number;
  anchorTop: number;
  anchorWidth: number;
  anchorHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  estimatedWidth?: number;
}): { x: number; y: number; placement: 'above' | 'below' } {
  const estW = params.estimatedWidth ?? 180;
  const centerX = params.anchorLeft + params.anchorWidth * 0.5;
  const minX = Math.max(12, estW * 0.5 + 8);
  const maxX = Math.max(minX, params.viewportWidth - estW * 0.5 - 8);
  const x = Math.round(Math.max(minX, Math.min(maxX, centerX)));

  if (params.anchorTop >= 54) {
    return {
      x,
      y: Math.max(8, Math.round(params.anchorTop - 8)),
      placement: 'above',
    };
  }

  return {
    x,
    y: Math.min(params.viewportHeight - 40, Math.round(params.anchorTop + params.anchorHeight + 8)),
    placement: 'below',
  };
}
