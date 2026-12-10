# Repository Guidelines

Omarchy 4.5 / 4.6+ shell bar-widget plugin (`io.github.majjhima.a0t-llm-api-usage`) for tracking Agent Zero Token (A0T) LLM API usage. See `SPEC.md` for architecture and API details.

## Build & Verification

- Source lives in `src/*.mts` (TypeScript, strict mode, Biome formatting, Vitest tests).
- `pnpm build` emits committed zero-dependency runtime files (`dist/model.mjs`, `dist/fetch-a0t.mjs`, and ES2017 `.pragma library` `Model.js`). Keep these committed and in sync so `omarchy plugin add` works with zero build step and zero `node_modules`.
- Run `pnpm check`, `pnpm qmllint`, and `pnpm dev:install` before finishing changes. Restart the shell (`omarchy restart shell`) when testing QML changes in a running session.

## Rules

- All user configuration (API keys, optional wallet address, display/polling options) lives exclusively in mode-`0600` `${XDG_CONFIG_HOME:-~/.config}/omarchy-a0t-llm-api-usage/config.json` — no env overrides and no `shell.json` widget settings.
- Use Qt 6.12-safe qualified imports (`import qs.Commons as Commons`, `import qs.Ui as Ui`), never bare `Color.*` or legacy `Color.bg`/`Color.fg`.
- Use `PlainText` (`Text.PlainText`) for all UI text and `Model.sanitizePlainText(...)` for tooltips; never print API keys or leak secrets in output/errors.
- Keep `manifest.json`, `README.md`, `LICENSE`, and `preview.png` marketplace-ready at root with zero symlinks and Automated Security Baseline compliance.
- Keep all `i18n/*.json` catalogs in key/placeholder parity with `i18n/en.json` (`tests/i18n.test.ts`).
