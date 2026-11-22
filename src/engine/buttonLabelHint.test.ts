import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUTTON_NAME_HINT_CLICK_TIMEOUT_MS,
  computeFloatingHintCoords,
  normalizeButtonDisplayLabel,
  shouldShowFloatingButtonLabel,
} from './buttonLabelHint';

test('shouldShowFloatingButtonLabel reveals names for icon-only and compact buttons without duplicating full labels', () => {
  assert.equal(BUTTON_NAME_HINT_CLICK_TIMEOUT_MS, 1000);
  assert.equal(normalizeButtonDisplayLabel('  Lock   Track  '), 'Lock Track');

  // Icon-only buttons (empty visible text) always show their name
  assert.equal(
    shouldShowFloatingButtonLabel({ visibleText: '', candidateLabel: 'Undo' }),
    true
  );

  // Compact single-char or symbol buttons show their full name
  assert.equal(
    shouldShowFloatingButtonLabel({ visibleText: 'S', candidateLabel: 'Solo T1 Titles' }),
    true
  );
  assert.equal(
    shouldShowFloatingButtonLabel({ visibleText: '+V', candidateLabel: 'Add Video Track' }),
    true
  );

  // Full labeled buttons do not need extra popup
  assert.equal(
    shouldShowFloatingButtonLabel({ visibleText: 'Export', candidateLabel: 'Export' }),
    false
  );
  assert.equal(
    shouldShowFloatingButtonLabel({ visibleText: 'Delete Track', candidateLabel: 'Delete Track' }),
    false
  );
});

test('computeFloatingHintCoords places hint below near top bar and clamps horizontally inside viewport', () => {
  const topBarHint = computeFloatingHintCoords({
    anchorLeft: 8,
    anchorTop: 10,
    anchorWidth: 32,
    anchorHeight: 32,
    viewportWidth: 390,
    viewportHeight: 844,
    estimatedWidth: 160,
  });
  assert.equal(topBarHint.placement, 'below');
  assert.ok(topBarHint.x >= 88);
  assert.ok(topBarHint.y >= 48);

  const timelineHint = computeFloatingHintCoords({
    anchorLeft: 360,
    anchorTop: 680,
    anchorWidth: 28,
    anchorHeight: 28,
    viewportWidth: 390,
    viewportHeight: 844,
    estimatedWidth: 160,
  });
  assert.equal(timelineHint.placement, 'above');
  assert.ok(timelineHint.x <= 302);
});
