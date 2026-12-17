'use strict';
/**
 * polyglot-qa-auditor — localization / RTL QA for every world language.
 * Zero dependencies. Honest scope: static checks on translation files.
 * It does NOT judge translation quality, render text, or replace native review.
 */

// CLDR cardinal plural categories (subset, major locales), text direction,
// typical expansion vs English, primary script, and a font-coverage hint.
// Plural data follows Unicode CLDR cardinal rules for integer quantities.
const LOCALES = {
  en:{dir:'ltr',plurals:['one','other'],expansion:1.0,script:'Latin',font:'Inter, Roboto, system-ui'},
  de:{dir:'ltr',plurals:['one','other'],expansion:1.3,script:'Latin',font:'Inter, Roboto (full Latin Extended)'},
  fr:{dir:'ltr',plurals:['one','many','other'],expansion:1.25,script:'Latin',font:'Inter, Roboto'},
  es:{dir:'ltr',plurals:['one','many','other'],expansion:1.25,script:'Latin',font:'Inter, Roboto'},
  pt:{dir:'ltr',plurals:['one','many','other'],expansion:1.3,script:'Latin',font:'Inter, Roboto'},
  it:{dir:'ltr',plurals:['one','many','other'],expansion:1.25,script:'Latin',font:'Inter, Roboto'},
  nl:{dir:'ltr',plurals:['one','other'],expansion:1.25,script:'Latin',font:'Inter, Roboto'},
  pl:{dir:'ltr',plurals:['one','few','many','other'],expansion:1.3,script:'Latin',font:'Inter, Roboto (Latin Extended-A: ą ć ę ł ń ś ź ż)'},
  cs:{dir:'ltr',plurals:['one','few','many','other'],expansion:1.25,script:'Latin',font:'Inter, Roboto (Latin Extended-A)'},
  tr:{dir:'ltr',plurals:['one','other'],expansion:1.2,script:'Latin',font:'Inter, Roboto (Turkish İ ı ş ğ)'},
  ru:{dir:'ltr',plurals:['one','few','many','other'],expansion:1.3,script:'Cyrillic',font:'Inter, Roboto, PT Sans (Cyrillic subset)'},
  uk:{dir:'ltr',plurals:['one','few','many','other'],expansion:1.3,script:'Cyrillic',font:'Inter, Roboto (Ukrainian Cyrillic: ґ є і ї)'},
  bg:{dir:'ltr',plurals:['one','other'],expansion:1.25,script:'Cyrillic',font:'Inter, Roboto (Cyrillic)'},
  el:{dir:'ltr',plurals:['one','other'],expansion:1.25,script:'Greek',font:'Inter, Roboto (Greek subset)'},
  ar:{dir:'rtl',plurals:['zero','one','two','few','many','other'],expansion:1.1,script:'Arabic',font:'IBM Plex Sans Arabic, Noto Sans Arabic, Cairo'},
  fa:{dir:'rtl',plurals:['one','other'],expansion:1.1,script:'Arabic',font:'Vazirmatn, Noto Naskh Arabic (Persian glyphs پ چ گ ژ)'},
  ur:{dir:'rtl',plurals:['one','other'],expansion:1.15,script:'Arabic',font:'Noto Nastaliq Urdu (Nastaliq needs tall line-height)'},
  ps:{dir:'rtl',plurals:['one','other'],expansion:1.15,script:'Arabic',font:'Noto Naskh Arabic (Pashto letters)'},
  he:{dir:'rtl',plurals:['one','two','many','other'],expansion:1.1,script:'Hebrew',font:'Heebo, Noto Sans Hebrew, Rubik'},
  hi:{dir:'ltr',plurals:['one','other'],expansion:1.2,script:'Devanagari',font:'Noto Sans Devanagari, Hind (conjunct shaping)'},
  bn:{dir:'ltr',plurals:['one','other'],expansion:1.2,script:'Bengali',font:'Noto Sans Bengali, Hind Siliguri'},
  ta:{dir:'ltr',plurals:['one','other'],expansion:1.25,script:'Tamil',font:'Noto Sans Tamil'},
  th:{dir:'ltr',plurals:['other'],expansion:1.1,script:'Thai',font:'Noto Sans Thai, Sarabun (no spaces: needs line-break dictionary)'},
  ja:{dir:'ltr',plurals:['other'],expansion:0.6,script:'Japanese',font:'Noto Sans JP (kanji+kana, ~full CJK subset)'},
  zh:{dir:'ltr',plurals:['other'],expansion:0.55,script:'Han',font:'Noto Sans SC/TC (subset by used glyphs)'},
  ko:{dir:'ltr',plurals:['other'],expansion:0.8,script:'Hangul',font:'Noto Sans KR, Pretendard'},
  vi:{dir:'ltr',plurals:['other'],expansion:1.2,script:'Latin',font:'Be Vietnam Pro, Inter (stacked diacritics)'},
  id:{dir:'ltr',plurals:['other'],expansion:1.2,script:'Latin',font:'Inter, Roboto'},
  sw:{dir:'ltr',plurals:['one','other'],expansion:1.2,script:'Latin',font:'Inter, Roboto'},
};
const PLURAL_CATS = ['zero','one','two','few','many','other'];
const baseLocale = (l) => String(l || '').toLowerCase().replace('_','-').split('-')[0];
const localeInfo = (l) => LOCALES[baseLocale(l)] || null;
const isRTL = (l) => { const i = localeInfo(l); return !!i && i.dir === 'rtl'; };

/* ---------------- parsing ---------------- */
function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj || {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      // A plural object {one:..., other:...} flattens to key.one / key.other.
      flatten(v, key, out);
    } else if (Array.isArray(v)) out[key] = v.join('\n');
    else out[key] = v == null ? '' : String(v);
  }
  return out;
}
function parseJSON(text) { return flatten(JSON.parse(text)); }

function splitCSVLine(line) {
  const cells = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i+1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { cells.push(cur); cur = ''; }
    else cur += c;
  }
  cells.push(cur); return cells;
}
/**
 * CSV in either shape:
 *  - key,value                      (single locale; Godot/Roblox tables also start with key)
 *  - key,en,ar,de,...               (multi-locale: Godot & Roblox LocalizationTable style)
 * Returns { locale: entries } for multi-locale, or { '': entries } for key,value.
 */
function parseCSV(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (!lines.length) return { '': {} };
  const head = splitCSVLine(lines[0]).map((s) => s.trim());
  const multi = head.length > 2 || (head.length === 2 && LOCALES[baseLocale(head[1])] && /^(key|id|name)$/i.test(head[0]));
  const out = {};
  if (multi) for (const loc of head.slice(1)) out[loc] = {};
  else out[''] = {};
  const start = /^(key|id|name)$/i.test(head[0]) ? 1 : 0;
  for (const line of lines.slice(start)) {
    const cells = splitCSVLine(line);
    const key = (cells[0] || '').trim(); if (!key) continue;
    if (multi) head.slice(1).forEach((loc, i) => { out[loc][key] = cells[i+1] ?? ''; });
    else out[''][key] = cells[1] ?? '';
  }
  return out;
}
function unescapePO(s) { return s.replace(/\\n/g,'\n').replace(/\\t/g,'\t').replace(/\\"/g,'"').replace(/\\\\/g,'\\'); }
function parsePO(text) {
  const out = {}; let id = null, pluralId = null, strs = {}, mode = null, idx = 0;
  const flush = () => {
    if (id) {
      if (pluralId || Object.keys(strs).length > 1)
        for (const [i, v] of Object.entries(strs)) out[`${id}.${PLURAL_CATS[i] || i}`] = v;
      else out[id] = strs[0] ?? '';
    }
    id = null; pluralId = null; strs = {}; mode = null;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    let m;
    if ((m = line.match(/^msgid_plural\s+"(.*)"$/))) { pluralId = unescapePO(m[1]); mode = 'plural'; }
    else if ((m = line.match(/^msgid\s+"(.*)"$/))) { flush(); id = unescapePO(m[1]); mode = 'id'; }
    else if ((m = line.match(/^msgstr\[(\d+)\]\s+"(.*)"$/))) { idx = +m[1]; strs[idx] = unescapePO(m[2]); mode = 'str'; }
    else if ((m = line.match(/^msgstr\s+"(.*)"$/))) { idx = 0; strs[0] = unescapePO(m[1]); mode = 'str'; }
    else if ((m = line.match(/^"(.*)"$/))) {
      if (mode === 'id') id += unescapePO(m[1]);
      else if (mode === 'str') strs[idx] = (strs[idx] || '') + unescapePO(m[1]);
    } else if (line === '') flush();
  }
  flush();
  delete out['']; // PO header
  return out;
}
function parseAndroidXML(text) {
  const out = {};
  const re = /<string\s+name="([^"]+)"[^>]*>([\s\S]*?)<\/string>/g; let m;
  while ((m = re.exec(text))) out[m[1]] = m[2].replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/<[^>]+>/g, '').trim();
  const pre = /<plurals\s+name="([^"]+)"[^>]*>([\s\S]*?)<\/plurals>/g;
  while ((m = pre.exec(text))) {
    const ire = /<item\s+quantity="([^"]+)"[^>]*>([\s\S]*?)<\/item>/g; let im;
    while ((im = ire.exec(m[2]))) out[`${m[1]}.${im[1]}`] = im[2].replace(/<[^>]+>/g, '').trim();
  }
  return out;
}
/** Parse any supported file. Returns [{locale|null, entries, format}]. */
function parseFile(filename, text) {
  const name = String(filename).toLowerCase();
  if (name.endsWith('.json')) return [{ locale: detectLocale(filename), entries: parseJSON(text), format: 'json' }];
  if (name.endsWith('.po') || name.endsWith('.pot')) return [{ locale: detectLocale(filename), entries: parsePO(text), format: 'po' }];
  if (name.endsWith('.xml')) return [{ locale: detectLocale(filename), entries: parseAndroidXML(text), format: 'android-xml' }];
  if (name.endsWith('.csv') || name.endsWith('.tsv')) {
    const byLocale = parseCSV(name.endsWith('.tsv') ? text.replace(/\t/g, ',') : text);
    return Object.entries(byLocale).map(([locale, entries]) => ({
      locale: locale || detectLocale(filename), entries, format: 'csv',
    }));
  }
  throw new Error(`Unsupported translation file: ${filename} (supported: .json .csv .tsv .po .xml)`);
}
function detectLocale(filename) {
  const base = String(filename).split(/[\\/]/).pop().toLowerCase();
  let m = base.match(/values-([a-z]{2,3})(?:-r([a-z]{2}))?\//) || String(filename).toLowerCase().match(/values-([a-z]{2,3})/);
  if (m) return m[1];
  m = base.match(/(?:^|[._-])([a-z]{2,3})(?:[-_]([a-z]{2}))?(?=\.[a-z]+$)/);
  if (m && LOCALES[m[1]]) return m[2] ? `${m[1]}-${m[2].toUpperCase()}` : m[1];
  m = base.match(/^([a-z]{2,3})(?:[-_][a-z]{2})?\./);
  if (m && LOCALES[m[1]]) return m[1];
  return null;
}

/* ---------------- string checks ---------------- */
function placeholders(s) {
  const found = [];
  const patterns = [
    /\{\{\s*([\w.]+)\s*\}\}/g, /\{\s*([\w.]+)\s*(?:,[^}]*)?\}/g,
    /\$\{\s*([\w.]+)\s*\}/g, /%\(([\w.]+)\)[sdif]/g,
    /%(\d+)\$[sdif]/g, /%([sdif%])/g,
  ];
  let rest = String(s);
  // Consume longest forms first so {name} inside {{name}} is not double-counted.
  for (const re of patterns) {
    rest = rest.replace(re, (whole, g1) => {
      if (whole === '%%') return '';
      found.push(/^\d+$/.test(g1) ? `%${g1}$` : g1.length === 1 && 'sdif'.includes(g1) ? `%${g1}` : g1);
      return '';
    });
  }
  return found.sort();
}
const BIDI = { LRM:'\u200E', RLM:'\u200F', LRE:'\u202A', RLE:'\u202B', PDF:'\u202C', LRO:'\u202D', RLO:'\u202E',
  LRI:'\u2066', RLI:'\u2067', FSI:'\u2068', PDI:'\u2069' };
function bidiIssues(s, locale) {
  const issues = [];
  const isolates = (s.match(/[\u2066\u2067\u2068]/g) || []).length;
  const pdi = (s.match(/\u2069/g) || []).length;
  if (isolates !== pdi) issues.push(`unbalanced bidi isolates (${isolates} opening, ${pdi} PDI) — text after this string can render in the wrong order`);
  const embeds = (s.match(/[\u202A-\u202E]/g) || []).length;
  const pdf = (s.match(/\u202C/g) || []).length;
  if (embeds > pdf) issues.push('unclosed bidi embedding/override (missing PDF U+202C)');
  if (/[\u202D\u202E]/.test(s)) issues.push('contains bidi override (LRO/RLO) — almost always a bug and a spoofing risk; prefer isolates (LRI/RLI/FSI…PDI)');
  if (isRTL(locale)) {
    // Bare Latin/number runs inside RTL text reorder around punctuation unless isolated.
    const bare = s.replace(/[\u2066-\u2068][^\u2069]*\u2069/g, '')
      .replace(/\{\{?[\w.]+\}?\}|\$\{[\w.]+\}|%\([\w.]+\)[sdif]|%\d+\$[sdif]|%[sdif]/g, '')
      .match(/[A-Za-z][A-Za-z0-9_-]{2,}/g);
    if (bare) issues.push(`Latin run(s) ${bare.slice(0,3).map(x=>`"${x}"`).join(', ')} inside RTL text without a bidi isolate — wrap interpolated values in FSI…PDI (U+2068/U+2069)`);
    if (/^\s*[.!?…:;،؛؟]\s*\S/.test(s)) issues.push('starts with punctuation — in RTL this usually renders at the wrong end; check source ordering');
    if (/\d\s*[%٪]/.test(s) && baseLocale(locale) === 'ar') issues.push('number before % sign: Arabic convention is ٪ before/after per locale style — verify percent placement renders as intended');
  }
  return issues;
}
function scriptOf(ch) {
  const c = ch.codePointAt(0);
  if (c < 0x0250 && /[A-Za-z]/.test(ch)) return 'Latin';
  if (c >= 0x0400 && c <= 0x04FF) return 'Cyrillic';
  if (c >= 0x0370 && c <= 0x03FF) return 'Greek';
  if (c >= 0x0590 && c <= 0x05FF) return 'Hebrew';
  if ((c >= 0x0600 && c <= 0x06FF) || (c >= 0x0750 && c <= 0x077F) || (c >= 0x08A0 && c <= 0x08FF)) return 'Arabic';
  if (c >= 0x0900 && c <= 0x097F) return 'Devanagari';
  if (c >= 0x0980 && c <= 0x09FF) return 'Bengali';
  if (c >= 0x0B80 && c <= 0x0BFF) return 'Tamil';
  if (c >= 0x0E00 && c <= 0x0E7F) return 'Thai';
  if (c >= 0x3040 && c <= 0x30FF) return 'Japanese';
  if (c >= 0x4E00 && c <= 0x9FFF) return 'Han';
  if (c >= 0xAC00 && c <= 0xD7AF) return 'Hangul';
  return null;
}
function shapingIssues(s, locale) {
  const issues = [];
  if (/[\uFB50-\uFDFF\uFE70-\uFEFF]/.test(s))
    issues.push('contains Arabic presentation forms (U+FB50–FEFF) — pre-shaped glyphs break search, shaping and fonts; store logical-order Unicode instead');
  const info = localeInfo(locale);
  if (info && info.script === 'Arabic') {
    if (/(?:^|\s)[\u0627-\u064A](?:\s[\u0627-\u064A]){2,}(?:\s|$)/.test(s))
      issues.push('sequence of space-separated single Arabic letters — letters will render disconnected; this is usually broken shaping/export, not real text');
    if (/ـ{3,}/.test(s)) issues.push('long tatweel (kashida) run — check it is intentional justification, not padding');
    if (/[\u064B-\u0652]/.test(s) && s.length > 40) issues.push('fully vocalized (tashkeel) long string — verify diacritics are wanted in UI text; they affect line height');
  }
  return issues;
}
const pluralBase = (key) => {
  const m = key.match(/^(.*?)[._](zero|one|two|few|many|other)$/);
  return m ? { base: m[1], cat: m[2] } : null;
};

/* ---------------- audit ---------------- */
/**
 * audit({ source:{locale,entries}, targets:[{locale,entries}], options })
 * options: { maxLength, maxLengths:{key:n}, expansionWarnRatio=1.6,
 *            allowIdentical:[keys or values], checkUntranslated=true }
 * Returns { issues, summary } — issues: {severity:'error'|'warning'|'info', code, locale, key, message}
 */
function audit({ source, targets, options = {} }) {
  const issues = [];
  const add = (severity, code, locale, key, message) => issues.push({ severity, code, locale, key, message });
  const srcKeys = Object.keys(source.entries);
  const srcPluralBases = new Map();
  for (const k of srcKeys) { const p = pluralBase(k); if (p) {
    if (!srcPluralBases.has(p.base)) srcPluralBases.set(p.base, new Set());
    srcPluralBases.get(p.base).add(p.cat);
  } }
  const allow = new Set(options.allowIdentical || []);

  for (const target of targets) {
    const locale = target.locale || 'unknown';
    const info = localeInfo(locale);
    if (!info) add('info', 'unknown-locale', locale, null,
      `no built-in data for "${locale}" — plural/direction/expansion checks skipped; known: ${Object.keys(LOCALES).join(' ')}`);
    else add('info', 'font-hint', locale, null, `font coverage hint (${info.script}): ${info.font}`);

    const tgtKeys = Object.keys(target.entries);
    const tgtPlural = new Map();
    for (const k of tgtKeys) { const p = pluralBase(k); if (p) {
      if (!tgtPlural.has(p.base)) tgtPlural.set(p.base, new Set());
      tgtPlural.get(p.base).add(p.cat);
    } }

    // Plural completeness per CLDR for this locale.
    if (info) for (const base of srcPluralBases.keys()) {
      const have = tgtPlural.get(base) || new Set();
      const need = info.plurals.filter((c) => !have.has(c));
      if (need.length) add('error', 'plural-missing', locale, base,
        `${locale} needs CLDR plural categories [${info.plurals.join(', ')}]; missing [${need.join(', ')}] for "${base}"`);
      const extra = [...have].filter((c) => !info.plurals.includes(c));
      if (extra.length) add('warning', 'plural-extra', locale, base,
        `categories [${extra.join(', ')}] are never selected in ${locale} — dead translations`);
    }

    for (const key of srcKeys) {
      const p = pluralBase(key);
      if (p && info) continue; // covered by plural check (target categories differ from source)
      if (!(key in target.entries)) { add('error', 'missing-key', locale, key, `missing in ${locale}`); continue; }
      const src = source.entries[key], tgt = target.entries[key];
      if (tgt.trim() === '' && src.trim() !== '') { add('error', 'empty', locale, key, 'empty translation'); continue; }

      const sp = placeholders(src), tp = placeholders(tgt);
      if (sp.join('|') !== tp.join('|'))
        add('error', 'placeholder-mismatch', locale, key,
          `placeholders differ: source [${sp.join(', ') || 'none'}] vs ${locale} [${tp.join(', ') || 'none'}] — this crashes or prints raw tokens at runtime`);

      if (options.checkUntranslated !== false && tgt === src && !allow.has(key) && !allow.has(src)
          && /[A-Za-z]{3,}/.test(src) && !/^(https?:|www\.)/.test(src) && baseLocale(locale) !== baseLocale(source.locale))
        add('warning', 'untranslated', locale, key, `identical to ${source.locale} source — likely untranslated: "${src.slice(0, 60)}"`);

      // Expansion risk: compare against the locale's typical expansion.
      if (info && src.length >= 12) {
        const ratio = tgt.length / src.length;
        const warnAt = (options.expansionWarnRatio || 1.6) * Math.max(info.expansion, 0.7);
        if (ratio > warnAt) add('warning', 'expansion-risk', locale, key,
          `${ratio.toFixed(2)}x source length (typical ${locale} ≈${info.expansion}x) — likely to overflow buttons/labels`);
      }
      const limit = (options.maxLengths && options.maxLengths[key]) || options.maxLength;
      if (limit && tgt.length > limit)
        add('error', 'length-limit', locale, key, `${tgt.length} chars exceeds limit ${limit}`);

      for (const msg of bidiIssues(tgt, locale)) add('warning', 'bidi', locale, key, msg);
      for (const msg of shapingIssues(tgt, locale)) add('warning', 'shaping', locale, key, msg);

      // Script mismatch: e.g. Han characters in an Arabic file (copy-paste accident).
      if (info) {
        const scripts = new Set([...tgt].map(scriptOf).filter(Boolean));
        const foreign = [...scripts].filter((sc) => sc !== info.script && sc !== 'Latin'
          && !(info.script === 'Japanese' && sc === 'Han'));
        if (foreign.length && tgt !== src)
          add('warning', 'script-mismatch', locale, key,
            `contains ${foreign.join('/')} script in a ${info.script} (${locale}) string — check for copy-paste errors and font coverage`);
      }
    }
    for (const key of tgtKeys) {
      const p = pluralBase(key);
      if (p && srcPluralBases.has(p.base)) continue;
      if (!(key in source.entries)) add('warning', 'extra-key', locale, key, `not in ${source.locale} source — stale or renamed key`);
    }
  }
  const summary = { errors: 0, warnings: 0, infos: 0, locales: targets.map((t) => t.locale), sourceKeys: srcKeys.length };
  for (const i of issues) summary[i.severity === 'error' ? 'errors' : i.severity === 'warning' ? 'warnings' : 'infos']++;
  return { issues, summary };
}

module.exports = { LOCALES, PLURAL_CATS, localeInfo, isRTL, baseLocale, flatten,
  parseJSON, parseCSV, parsePO, parseAndroidXML, parseFile, detectLocale,
  placeholders, bidiIssues, shapingIssues, scriptOf, audit };
