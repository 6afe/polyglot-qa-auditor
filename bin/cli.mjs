#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import core from '../src/core.cjs';
const { parseFile, audit, baseLocale } = core;

const HELP = `polyglot-qa — localization & RTL QA for all world languages

Usage:
  polyglot-qa check <files...> --source en [--json] [--max-length N] [--fail-on error|warning]

Files: .json (nested ok) · .csv/.tsv (key,value or key,en,ar,... Godot/Roblox style)
       .po (gettext) · .xml (Android strings/plurals)
Locale is detected from the filename (ar.json, messages_de.po, values-fr/strings.xml)
or from CSV column headers. The --source locale is the reference; all others are audited.

Checks: missing/extra/empty keys, placeholder mismatch ({name} {{name}} %s %1$d),
CLDR plural completeness, untranslated identical strings, text-expansion risk,
length limits, RTL bidi controls, Arabic-script shaping risks, script/font hints.

Exit code: 1 when issues at/above --fail-on level exist (default: error), else 0.
Example: polyglot-qa check examples/en.json examples/ar.json examples/de.json --source en`;

const argv = process.argv.slice(2);
if (!argv.length || argv[0] === '--help' || argv[0] === '-h') { console.log(HELP); process.exit(0); }
if (argv[0] !== 'check') { console.error(`Unknown command "${argv[0]}"\n\n${HELP}`); process.exit(2); }
const files = []; const opts = { source: 'en', json: false, failOn: 'error' };
for (let i = 1; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--json') opts.json = true;
  else if (a === '--source') opts.source = argv[++i];
  else if (a === '--max-length') opts.maxLength = Number(argv[++i]);
  else if (a === '--fail-on') opts.failOn = argv[++i];
  else if (a.startsWith('--')) { console.error(`Unknown flag ${a}`); process.exit(2); }
  else files.push(a);
}
if (!files.length) { console.error('No files given.\n\n' + HELP); process.exit(2); }

const bundles = [];
for (const f of files) {
  try { for (const b of parseFile(f, readFileSync(f, 'utf8'))) bundles.push({ ...b, file: f }); }
  catch (e) { console.error(`✗ ${f}: ${e.message}`); process.exit(2); }
}
const source = bundles.find((b) => baseLocale(b.locale) === baseLocale(opts.source));
if (!source) { console.error(`✗ No source bundle for --source ${opts.source}. Found: ${bundles.map(b=>b.locale||'?').join(', ')}`); process.exit(2); }
const targets = bundles.filter((b) => b !== source);
if (!targets.length) { console.error('✗ Nothing to audit: pass at least one non-source file.'); process.exit(2); }

const { issues, summary } = audit({ source, targets, options: { maxLength: opts.maxLength } });
if (opts.json) console.log(JSON.stringify({ summary, issues }, null, 2));
else {
  const icon = { error: '✗', warning: '⚠', info: 'ℹ' };
  for (const i of issues) console.log(`${icon[i.severity]} [${i.locale}] ${i.code}${i.key ? ` ${i.key}` : ''}: ${i.message}`);
  console.log(`\n${summary.sourceKeys} source keys · locales: ${summary.locales.join(', ')} · ${summary.errors} errors, ${summary.warnings} warnings, ${summary.infos} info`);
  console.log(summary.errors ? 'FAIL — fix errors before shipping.' : 'PASS (no errors).');
}
const rank = { info: 0, warning: 1, error: 2 };
process.exit(issues.some((i) => rank[i.severity] >= rank[opts.failOn] && i.severity !== 'info') ? 1 : 0);
