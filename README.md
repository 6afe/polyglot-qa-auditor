# polyglot-qa-auditor

Localization & RTL QA for **all world languages** — not just Arabic. Audit translation
files before they ship: the bugs that crash games/apps or embarrass you in screenshots,
caught in CI in milliseconds. Zero dependencies, Node ≥ 18, ESM + CJS.

## Quick start

```bash
npx polyglot-qa-auditor check en.json ar.json de.json ja.json --source en
npx polyglot-qa-auditor check translations.csv --source en --json   # Godot / Roblox table
```

Exit code `1` on errors (CI-friendly), `--fail-on warning` to be stricter,
`--max-length N` for UI string budgets.

## Input formats

| Format | Notes |
|---|---|
| JSON | Nested objects flatten to `menu.play`; plural objects `{one, other}` supported |
| CSV / TSV | `key,value`, or multi-locale `key,en,ar,de` (Godot & Roblox LocalizationTable style; Unity CSV tables too) |
| PO | gettext `msgid`/`msgstr`, including `msgid_plural` + `msgstr[n]` |
| Android XML | `<string>` and `<plurals>`; locale from `values-ar/` paths |

Locale is detected from filenames (`ar.json`, `messages_de.po`, `values-fr/strings.xml`)
or CSV headers. Built-in data for 30 locales: ar he fa ur ps · ru uk bg pl cs · de fr es
pt it nl tr el · hi bn ta th · ja zh ko vi id sw en — direction, CLDR plural categories,
typical text expansion, script, and a font-coverage hint per locale.

## What it checks

- **Missing / extra / empty keys** vs the source locale
- **Placeholder mismatch** — `{name}`, `{{name}}`, `${name}`, `%s`, `%1$d`, `%(name)s`.
  A dropped placeholder is a runtime crash or raw token on screen.
- **CLDR plural completeness** — Arabic needs 6 categories (`zero one two few many other`),
  Russian/Ukrainian/Polish 4, Japanese/Chinese/Korean/Thai 1. Missing = wrong grammar
  for real counts; extra = dead translations.
- **Untranslated strings** identical to source (allowlist supported)
- **Text-expansion risk** vs each locale's typical expansion (German ≈1.3× English,
  Japanese ≈0.6×) and hard **length limits**
- **RTL / bidi controls** — unbalanced isolates (LRI/RLI/FSI…PDI), unclosed embeddings,
  dangerous overrides (LRO/RLO), bare Latin runs inside RTL text that will reorder
  around punctuation, leading-punctuation ordering
- **Arabic-script shaping risks** — presentation forms (U+FB50–FEFF), space-separated
  single letters that render disconnected, tatweel padding, full vocalization in UI text
- **Script mismatch** — e.g. Han characters pasted into an Arabic file; plus a
  **font-coverage hint** per locale (which font family/subset actually covers it)

## Library API

```js
import { audit, parseFile, LOCALES } from 'polyglot-qa-auditor';
// or: const { audit } = require('polyglot-qa-auditor');

const { issues, summary } = audit({
  source:  { locale: 'en', entries: { play: 'Play', 'items.other': '{n} items' } },
  targets: [{ locale: 'ar', entries: { play: 'العب' } }],
  options: { maxLength: 40, allowIdentical: ['brand.name'] },
});
// issues: [{ severity: 'error'|'warning'|'info', code, locale, key, message }]
```

Also exported: `parseJSON/parseCSV/parsePO/parseAndroidXML/parseFile`, `detectLocale`,
`placeholders`, `bidiIssues`, `shapingIssues`, `isRTL`, `localeInfo`.

## Honest scope

Static analysis only. It does **not** judge translation quality or tone, render text,
shape glyphs, or replace native-speaker review and on-device screenshots. Plural data
covers CLDR **cardinal** categories for major locales (not ordinals, not every locale
on Earth). Expansion factors are industry-typical ratios, not guarantees for your UI.
Bidi checks flag risky patterns; final visual order depends on your engine's text stack.

## License

MIT
