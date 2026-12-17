import { test } from 'node:test';
import assert from 'node:assert/strict';
import core, { audit, parseCSV, parsePO, parseAndroidXML, parseJSON, placeholders, detectLocale, LOCALES, isRTL } from '../src/index.mjs';
import { createRequire } from 'node:module';
const codes = (r) => r.issues.map((i) => i.code);
const run = (src, tgt, locale = 'ar', options) =>
  audit({ source: { locale: 'en', entries: src }, targets: [{ locale, entries: tgt }], options });

test('CJS entry exposes same API', () => {
  const cjs = createRequire(import.meta.url)('../src/index.cjs');
  assert.equal(typeof cjs.audit, 'function');
  assert.equal(core.audit, cjs.audit);
});
test('locale data covers major world languages incl RTL', () => {
  for (const l of ['ar','he','fa','ur','ru','uk','pl','ja','zh','ko','de','fr','es','pt','tr','hi','th'])
    assert.ok(LOCALES[l], l);
  assert.ok(isRTL('ar') && isRTL('he') && !isRTL('de'));
  assert.deepEqual(LOCALES.ar.plurals, ['zero','one','two','few','many','other']);
  assert.deepEqual(LOCALES.ja.plurals, ['other']);
});
test('missing, extra, empty keys', () => {
  const r = run({ a: 'Hello', b: 'World' }, { a: '', c: 'زائد' });
  assert.ok(codes(r).includes('missing-key'));
  assert.ok(codes(r).includes('extra-key'));
  assert.ok(codes(r).includes('empty'));
});
test('placeholder mismatch: {name}, %s, %1$d, {{name}}', () => {
  assert.deepEqual(placeholders('Hi {name}, %1$d pts {{total}} %s'), ['%1$', '%s', 'name', 'total']);
  const r = run({ g: 'Hi {name}' }, { g: 'مرحبا' });
  assert.ok(codes(r).includes('placeholder-mismatch'));
  const ok = run({ g: 'Hi {name}' }, { g: 'مرحبا {name}' });
  assert.ok(!codes(ok).includes('placeholder-mismatch'));
});
test('CLDR plural completeness: Arabic needs 6, Japanese needs 1', () => {
  const src = { 'items.one': '{n} item', 'items.other': '{n} items' };
  const ar = run(src, { 'items.one': 'عنصر', 'items.other': '{n} عنصر' }, 'ar');
  assert.ok(codes(ar).includes('plural-missing'));
  const ja = run(src, { 'items.other': '{n} 個' }, 'ja');
  assert.ok(!codes(ja).includes('plural-missing'));
  const ru = run(src, { 'items.one': '{n}', 'items.few': '{n}', 'items.many': '{n}', 'items.other': '{n}' }, 'ru');
  assert.ok(!codes(ru).includes('plural-missing'));
});
test('untranslated identical strings flagged, allowlist respected', () => {
  assert.ok(codes(run({ b: 'Buy now please' }, { b: 'Buy now please' }, 'de')).includes('untranslated'));
  assert.ok(!codes(run({ b: 'OK' }, { b: 'OK' }, 'de')).includes('untranslated'));
  assert.ok(!codes(run({ b: 'Buy now' }, { b: 'Buy now' }, 'de', { allowIdentical: ['b'] })).includes('untranslated'));
});
test('expansion risk and length limits', () => {
  const r = run({ t: 'Settings and preferences' }, { t: 'Einstellungen und Voreinstellungen für alle Benutzerkonten hier' }, 'de', { maxLength: 20 });
  assert.ok(codes(r).includes('length-limit'));
  const r2 = run({ t: 'Short label here ok' }, { t: 'x'.repeat(80) }, 'de');
  assert.ok(codes(r2).includes('expansion-risk'));
});
test('bidi: unbalanced isolates, overrides, bare Latin in RTL', () => {
  assert.ok(codes(run({ a: 'Score' }, { a: 'النتيجة \u2068abc' })).includes('bidi'));
  assert.ok(codes(run({ a: 'Score' }, { a: 'النتيجة \u202Eabc\u202C' })).includes('bidi'));
  assert.ok(codes(run({ a: 'Open Settings' }, { a: 'افتح Settings الآن' })).includes('bidi'));
  const clean = run({ a: 'Open {app}' }, { a: 'افتح \u2068{app}\u2069 الآن' });
  assert.ok(!codes(clean).includes('bidi'));
});
test('shaping: presentation forms and disconnected letters', () => {
  assert.ok(codes(run({ a: 'Hello world' }, { a: '\uFEB3\uFEE0\uFE8E\uFEE3' })).includes('shaping'));
  assert.ok(codes(run({ a: 'Hello world' }, { a: 'س ل ا م' })).includes('shaping'));
});
test('script mismatch (Han in Arabic file)', () => {
  assert.ok(codes(run({ a: 'Welcome home' }, { a: '欢迎回家朋友' })).includes('script-mismatch'));
});
test('parsers: JSON nesting, CSV multi-locale, PO, Android XML', () => {
  assert.deepEqual(parseJSON('{"a":{"b":"x"}}'), { 'a.b': 'x' });
  const csv = parseCSV('key,en,ar\nplay,Play,العب\nquit,"Quit, now",خروج');
  assert.equal(csv.ar.play, 'العب'); assert.equal(csv.en.quit, 'Quit, now');
  const po = parsePO('msgid "Play"\nmsgstr "العب"\n\nmsgid "%d item"\nmsgid_plural "%d items"\nmsgstr[0] "عنصر"\nmsgstr[1] "عنصران"');
  assert.equal(po.Play, 'العب'); assert.equal(po['%d item.zero'], 'عنصر');
  const xml = parseAndroidXML('<resources><string name="play">Play</string><plurals name="items"><item quantity="one">%d item</item><item quantity="other">%d items</item></plurals></resources>');
  assert.equal(xml.play, 'Play'); assert.equal(xml['items.other'], '%d items');
});
test('locale detection from filenames', () => {
  assert.equal(detectLocale('ar.json'), 'ar');
  assert.equal(detectLocale('messages_de.po'), 'de');
  assert.equal(detectLocale('values-fr/strings.xml'), 'fr');
  assert.equal(detectLocale('en-US.json'), 'en-US');
});
test('clean Arabic bundle passes with zero errors', () => {
  const r = run({ play: 'Play', 'items.one': '{n} item', 'items.other': '{n} items' },
    { play: 'العب', 'items.zero': 'لا شيء', 'items.one': 'عنصر', 'items.two': 'عنصران',
      'items.few': '{n} عناصر', 'items.many': '{n} عنصراً', 'items.other': '{n} عنصر' });
  assert.equal(r.summary.errors, 0);
});
