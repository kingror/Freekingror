import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_STUDIO_LANGUAGE,
  DEFAULT_STUDIO_THEME,
  STUDIO_LANGUAGES,
  STUDIO_THEMES,
  STUDIO_TRANSLATIONS,
  formatStudioString,
  getStudioLanguageOption,
  getStudioStrings,
  getStudioThemeOption,
  normalizeStudioLanguageId,
  normalizeStudioThemeId,
} from './studioPreferences';

test('studio themes default to pure-black with #000000 and #00FFFF/#00F3FF tokens', () => {
  assert.equal(STUDIO_THEMES.length, 3);
  assert.equal(normalizeStudioThemeId(undefined), DEFAULT_STUDIO_THEME);
  assert.equal(normalizeStudioThemeId('unknown'), 'pure-black');
  assert.equal(normalizeStudioThemeId('midnight-slate'), 'midnight-slate');
  assert.equal(normalizeStudioThemeId('high-contrast'), 'high-contrast');

  const pureBlack = getStudioThemeOption('pure-black');
  assert.equal(pureBlack.bgHex, '#000000');
  assert.equal(pureBlack.accentCyanHex, '#00FFFF');
  assert.equal(pureBlack.accentBlueHex, '#00F3FF');
});

test('studio languages expose all 6 locales with Arabic RTL only', () => {
  assert.equal(STUDIO_LANGUAGES.length, 6);
  assert.deepEqual(
    STUDIO_LANGUAGES.map((l) => l.id),
    ['en', 'de', 'ru', 'fr', 'pl', 'ar']
  );

  assert.equal(normalizeStudioLanguageId(undefined), DEFAULT_STUDIO_LANGUAGE);
  assert.equal(normalizeStudioLanguageId('ja-JP'), 'en');
  assert.equal(normalizeStudioLanguageId('de-DE'), 'de');
  assert.equal(normalizeStudioLanguageId('ru_RU'), 'ru');
  assert.equal(normalizeStudioLanguageId('fr-CA'), 'fr');
  assert.equal(normalizeStudioLanguageId('pl'), 'pl');
  assert.equal(normalizeStudioLanguageId('ar-EG'), 'ar');

  for (const lang of STUDIO_LANGUAGES) {
    const opt = getStudioLanguageOption(lang.id);
    assert.equal(opt.dir, lang.id === 'ar' ? 'rtl' : 'ltr');
  }
});

test('all 6 translation dictionaries define identical non-empty keys', () => {
  const baseKeys = Object.keys(STUDIO_TRANSLATIONS.en).sort();
  for (const lang of STUDIO_LANGUAGES) {
    const dict = getStudioStrings(lang.id);
    assert.deepEqual(Object.keys(dict).sort(), baseKeys);
    for (const k of baseKeys) {
      const value = dict[k as keyof typeof dict];
      assert.ok(value.trim().length > 0, `Empty translation for ${lang.id}.${k}`);
    }
  }

  assert.equal(
    formatStudioString(getStudioStrings('en').activeArchivedStats, { active: 3, archived: 1 }),
    '3 active · 1 archived'
  );
});
