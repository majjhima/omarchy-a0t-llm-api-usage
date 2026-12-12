# Spec: Omarchy A0T LLM API Usage Plugin — V1

## Objective

Build a marketplace-ready Omarchy shell bar-widget plugin (`io.github.majjhima.a0t-llm-api-usage`) that tracks Agent Zero Token (A0T) LLM API usage, global pool metrics, optional wallet staking info, and the public A0T staker leaderboard directly in the Omarchy status bar, inspired by [`pi-a0t-statusline`](https://github.com/majjhima/pi-a0t-statusline) and [`a0_llm_api_visor`](https://github.com/3clyp50/a0_llm_api_visor).

### Live Agent Zero API Surface

Because Agent Zero retired anonymous wallet lookups on `POST /get-api-dashboard-info` (`HTTP 401 Unauthorized` without a Web3 wallet-signed session), the plugin uses four live endpoints:

1. **Public Global Pool (`POST /get-api-dashboard-public`, no auth):**
   - `quota`: `realMultiplier`, `inflationMultiplier`, `deflationMultiplier`, `globalBaseQuota`, `globalUsedQuota`, `globalRemainingQuota`, `globalStake`, `epochPhase`.
   - `usage`: `epoch`, `credits`, `requests`, `tokens_input`, `tokens_output`.
   - `globalStake` (Total Stake Score).
2. **Personal API Key Status (`GET /v1/api-key/status`, `Authorization: Bearer <key>`, optional, supports up to 12 keys):**
   - Read-only status call; **does not consume API credits**.
   - Returns `enabled`, `status` (`active`, `disabled`, `expired`, etc.), `dailyUsdCap`, `percentageCap`, `spent`, `effectiveRemaining`, `limitingState` (`"wallet-quota"`, `"percentage-cap"`, `"combined"`, etc.), and `resetAt`.
   - **Per-key scoping:** Each key reports only its own `spent` and `effectiveRemaining` (not total spend across other keys) and does not expose dashboard key names, valid-from/to dates, wallet address, or per-model token counts.
   - **Automatic labeling:** Keys defined as plain strings in `config.json` are labeled automatically from status metadata (`Primary` for uncapped `wallet-quota` keys; `Cap $0.01 · 1%`, `Cap 50%`, etc. for capped keys, with `#2`/`#3` disambiguation). Optional `{ id, label, key }` objects override the auto-label.
   - When no keys are configured, the widget runs cleanly in Global Pool mode; expired, disabled, or failed keys show clear urgent status badges without leaking credentials while other keys and global data continue to render.
3. **Public Wallet Info (`POST /get-public-wallet-info`, no auth, optional `0x…` wallet):**
   - Returns `balanceA0T`, `balanceEth`, `stakeSum`, `stakeScore`, `walletData`.
4. **Public A0T Leaderboard (`POST /a0t-leaderboard`, `{"limit": 100}`, no auth):**
   - Returns top 100 stakers (`entries[]`: `address`, `nickname`, `totalStake`, `totalScore`, `avgLockSeconds`) and network `totals` (`wallets`, `stake`, `score`, `avgLockSeconds`).
   - When a wallet address is configured, matches it case-insensitively against `entries` to display its exact rank and official rank band (`#1` Supreme Commander through `#51–100` Signal Recruits), or `> #100 / <total>` if outside the top 100.

### User Experience

- **Bar widget (`BarWidget.qml` + `A0tIcon.qml`):**
  - **Toolbar icon (`A0tIcon.qml`):** Monochrome vector icon modeled on Agent Zero's round favicon (`favicon_round.svg`), rendered via `Ui.BarIconButton.iconComponent` so it scales optically to `Style.bar.iconSize` and follows `barForeground` / `urgent` across every theme.
  - **Horizontal bar:** Shows **only the toolbar icon by default** (`show_bar_balance: false`, `show_bar_percent: false`, `show_bar_multiplier: false` in `config.json`). Users can opt into any combination of remaining `$`, `%` used, and quota multiplier, rendered in that exact order (e.g. `$2.63 6% 1.08x`).
  - **Vertical bar (`root.vertical`):** Compact icon-only button sized to `barSize` without overflow, respecting `root.fixedEdge` and `root.underFullscreen`.
  - **Status highlighting:** `active: true` (theme urgent color) when remaining percentage drops below `urgent_percent` or the active key is expired/disabled/errored; dimmed cue below `warn_percent`.
  - **Hover tooltip:** Sanitized plain-text status summary (remaining $, % used, multiplier, reset countdown, and optional wallet rank/stake score).
  - **Interactions:** Left-click toggles the detail `PopupCard`; middle-click forces an immediate refresh.
- **Detail Popup (`Ui.PopupCard` + `PopupContent.qml`) with `Overview`, `Keys (N)`, and `Leaderboard` views:**
  - **Header:** Agent Zero icon, title, mode badge (`API Key` / `Global Pool` / `Unavailable`), view switcher (**always showing** `Overview`, `Keys (N)` including `Keys (0)`, and `Leaderboard`), manual refresh button, and dashboard link button (`https://www.agent-zero.ai/p/community/api-dashboard/`).
  - **Initial active tab:** Opens to `Keys (0)` on first view when no keys are configured, and to `Overview` once keys are configured.
  - **Overview tab:**
    1. **API Credits card** (shown when an active key exists): selector chips when multiple keys exist, remaining quota (`$X.XX`), progress bar (`%` remaining), spent today (`%` used · `$spent / $total`), limit scope (`Wallet quota` / `Cap $0.01 · 1%`), and key status.
    2. **Global API Data card:** live quota multiplier (`1.08x`), global quota bar (`$766 / $1201`), daily reset cycle (`0:00 UTC`) bar + live-ticking countdown, global LLM requests, LLM tokens In/Out, and total stake score.
    3. **Wallet Info card** (shown when a valid `0x…` wallet is configured): short address (`0xC0FFE...d0042`), leaderboard rank & tier badge, `A0T`, `ETH`, `Staked A0T`, and `Stake Score`.
  - **Keys tab (`Keys (N)`):**
    - When `Keys (0)`: empty state with an **"Open config in editor"** button.
    - When keys exist: scrollable list of all configured keys showing status badges (`expired`/`disabled` highlighted in urgent color), remaining `$`, `%` used, progress bar, and cap scope — clicking any card makes it active — plus an **"Open config in editor"** button.
  - **Leaderboard tab:**
    - Network totals bar, pinned user rank summary banner (when wallet configured), and scrollable top-100 stakers list highlighting the configured wallet row if present.
  - **Footer:** Locale-formatted last-updated timestamp (`Qt.locale(Commons.I18n.formatLocale)`), API host, and safe error/warning banner if a fetch failed or `config.json` permissions are too open.

### Configuration

All user-configurable options live in a single mode-`0600` JSON file at `${XDG_CONFIG_HOME:-~/.config}/omarchy-a0t-llm-api-usage/config.json` — no environment variable overrides and no `shell.json` widget settings. Never reads other tools' config files.

- Holds `wallet_address`, `api_base_url`, `api_keys` (plain strings or `{ id, label, key }` objects, up to 12 keys), and display/polling options (`show_key_balance`, `show_bar_balance`, `show_bar_percent`, `show_bar_multiplier`, `refresh_interval_sec`, `auto_refresh`, `warn_percent`, `urgent_percent`).
- Created atomically (`flag: "wx"`, mode `0600`) with clear placeholders (`0x0000…`, `REPLACE_WITH_YOUR_A0T_API_KEY`, `OPTIONAL_SECOND_A0T_API_KEY`, `OPTIONAL_THIRD_A0T_API_KEY`) when clicking **"Open config in editor"** (`node dist/fetch-a0t.mjs --init-config && omarchy-launch-editor <configPath>`). Placeholder values are ignored cleanly without triggering 401 errors.
- Watched via `FileView { watchChanges: true; preload: false }` so saving edits in the editor triggers an automatic refresh without loading secret text into QML memory.
- Verifies config directory and `config.json` ownership, file type (`O_NOFOLLOW` + `fstatSync` regular file check, no symlinks), size (`<= 64 KiB`), and private permissions (`(mode & 0o7077) === 0`, i.e. `0600`/`0400`) on the opened descriptor before reading any bytes; rejects unsafe files fail-closed with a warning (e.g. `chmod 600`), while `--init-config` safely repairs owned read-open files (`0644`/`0444`) via `fchmodSync` without overwriting contents.

## Tech Stack

- **Host runtime:** Omarchy 4.5 / 4.6+ (`4.0.0.alpha` at `/usr/share/omarchy`) running Quickshell on Qt 6.12+.
- **UI layer:** QML (`A0tIcon.qml`, `BarWidget.qml`, `PopupContent.qml`, `PlainText.qml`) using `Ui.BarWidget`, `Ui.BarIconButton`, `Ui.PopupCard`, `Commons.Color`, `Commons.Style`, `Commons.I18n`, `Commons.Translations`, `Commons.Util`, `QtQuick.Shapes`, and `Quickshell.Io`.
- **Application logic & network fetcher (100% TypeScript, zero Python):**
  - Source authored in TypeScript (`src/model.mts`, `src/fetch-a0t.mts`).
  - Compiled by `pnpm build` (`tsc -p tsconfig.build.json && node scripts/emit-qml-model.mjs`) into committed zero-dependency runtime artifacts (`Model.js` ES2017 `.pragma library` for QML, `dist/model.mjs` and `dist/fetch-a0t.mjs` Node ESM using only `node:https`, `node:fs`, `node:os`, `node:path`, `node:url`) so `omarchy plugin add` works immediately with zero build step and zero `node_modules` at runtime.
  - Invoked from QML via `node <pluginDir>/dist/fetch-a0t.mjs` (requires Node 22+, the version CI tests).
- **Dev toolchain:** `pnpm`, `@biomejs/biome` (lint & format), `typescript` (strict typecheck & emit), and `vitest` (unit tests).
- **Localization:** 18 flat JSON catalogs under `i18n/` (`en`, `da`, `de`, `es`, `fr`, `it`, `ja`, `ko`, `nl`, `pl`, `pt`, `pt-BR`, `ru`, `th`, `tr`, `uk`, `zh-CN`, `zh-TW`) loaded live through `Commons.Translations`.

## Commands

```bash
# Install dev dependencies
pnpm install --ignore-scripts

# Full local quality gate (Biome lint + TS typecheck + Vitest + build runtime JS)
pnpm check

# Individual dev targets
pnpm lint           # biome check .
pnpm format         # biome format --write .
pnpm typecheck      # tsc --noEmit
pnpm test           # vitest run
pnpm build          # tsc -p tsconfig.build.json && node scripts/emit-qml-model.mjs
pnpm qmllint        # scripts/qmllint.sh: qmllint with a temp `qs` import root so qs.Commons/qs.Ui resolve
pnpm preview        # scripts/preview.sh [state] [tab] [out]: render bar + popup from the synthetic preview snapshot to preview.png
pnpm clean          # rm -rf dist Model.js coverage
pnpm dev:install    # pnpm check + clean copy to ~/.config/omarchy/plugins/<id> + validate + rescan
pnpm dev:uninstall  # disable + remove local install dir + rescan

# Visual offscreen verification
omarchy agent look plugin ~/.config/omarchy/plugins/io.github.majjhima.a0t-llm-api-usage --set previewState=key
omarchy agent look plugin ~/.config/omarchy/plugins/io.github.majjhima.a0t-llm-api-usage --set previewState=key --set previewShowMetrics=true
omarchy agent look plugin ~/.config/omarchy/plugins/io.github.majjhima.a0t-llm-api-usage --set previewState=urgent
```

## Project Structure

Repository root is directly marketplace-ready (zero symlinks; `node_modules/` and `coverage/` are gitignored; `dist/` and `Model.js` are committed for zero-build `omarchy plugin add`):

```text
omarchy-a0t-llm-api-usage/
├── manifest.json               # Omarchy schemaVersion: 1 plugin manifest
├── A0tIcon.qml                 # Monochrome Agent Zero round favicon vector icon
├── BarWidget.qml               # Entry point: bar button, FileView config watcher, timers, PopupCard
├── PopupContent.qml            # Overview, Keys (N), and Leaderboard tabs
├── PlainText.qml               # Reusable Text wrapper enforcing textFormat: Text.PlainText
├── Model.js                    # Committed ES2017 .pragma library build of src/model.mts
├── dist/
│   ├── model.mjs               # Committed Node ESM build of src/model.mts
│   └── fetch-a0t.mjs           # Committed zero-dep Node ESM build of src/fetch-a0t.mts
├── src/
│   ├── model.mts               # Pure TypeScript normalization, formatting, countdown, rank bands, sanitization
│   └── fetch-a0t.mts           # Pure TypeScript Node built-in HTTPS fetcher (allowlist, no redirects, redaction)
├── scripts/
│   ├── emit-qml-model.mjs      # Downlevels src/model.mts to ES2017 .pragma library Model.js
│   ├── qmllint.sh              # qmllint against the installed shell's qs.* modules
│   └── preview.sh              # Offscreen bar + popup render from synthetic data (no config, keys or network)
├── i18n/
│   └── *.json                  # 18 Omarchy language catalogs (en, da, de, es, fr, it, ja, ko, nl, pl, pt, pt-BR, ru, th, tr, uk, zh-CN, zh-TW)
├── tests/
│   ├── model.test.ts           # Vitest unit tests for src/model.mts
│   ├── fetch-a0t.test.ts       # Vitest unit tests for src/fetch-a0t.mts
│   ├── https-request.test.ts   # httpsRequestJson: redirect refusal, size cap, host allowlist (mocked node:https)
│   └── i18n.test.ts            # Vitest parity tests across all i18n/*.json catalogs
├── .github/workflows/ci.yml    # CI: pnpm check + committed build artifacts in sync
├── package.json                # pnpm scripts + devDependencies only
├── pnpm-lock.yaml              # Reproducible lockfile
├── tsconfig.json               # Strict TypeScript config (typecheck)
├── tsconfig.build.json         # Build config emitting dist/*.mjs
├── tsconfig.qml.json           # ES2017 build of src/model.mts wrapped into Model.js
├── biome.json                  # Biome lint/format config
├── vitest.config.ts            # Vitest config
├── SPEC.md                     # Living specification
├── preview.png                 # Marketplace screenshot preview
├── README.md                   # Install, config, usage, dependencies, network disclosure, removal, dev
├── LICENSE                     # MIT license
└── .gitignore                  # Excludes node_modules/, coverage/, logs, .env*
```

## Code Style

### QML Conventions (Omarchy 4.5 / 4.6+ & Qt 6.12)

- Always qualify `qs.Commons` and `qs.Ui`: `import qs.Commons as Commons` and `import qs.Ui as Ui`. Never reference unqualified `Color.*`.
- Never use removed `Color.bg` / `Color.fg` tokens; use `root.bar ? root.bar.barForeground : Commons.Color.foreground`, `Commons.Color.popups.*`, `Commons.Color.accent`, `Commons.Color.warning`, `Commons.Color.urgent`, `Commons.Color.muted`.
- Never access host internals (`pluginRegistry.*`, cross-plugin `serviceFor("omarchy.*")`, auth services) or spawn a second `quickshell`/`qs` process.
- Use `Commons.Style.space()`, `Commons.Style.font.*`, `Commons.Style.duration(ms)`, and `Commons.I18n.formatNumber()` for sizing, typography, motion, and numbers.
- Set `textFormat: Text.PlainText` on every `Text` element (via `PlainText.qml`). Sanitize dynamic strings passed to `tooltipText` or `bar.run(...)` with `Model.sanitizePlainText(...)` and `Commons.Util.shellQuote(...)`.
- Pause periodic fetches when `root.underFullscreen`, `bar.barHidden`, `bar.sessionLocked`, or `!autoRefresh`.

### TypeScript Conventions (`src/model.mts`, `src/fetch-a0t.mts`)

- Strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`).
- Zero runtime dependencies (Node built-ins only in `src/fetch-a0t.mts`; pure platform-agnostic code in `src/model.mts`).
- Biome formatting (2-space indent, double quotes, semicolons, 100-char line width).
- Fetcher security invariants:
  - Explicit HTTPS host allowlist: `api.agent-zero.ai` and `tapi.agent-zero.ai` on port `443`, no userinfo/query/fragment.
  - Zero redirect following (manual `node:https` request rejects any `3xx` status so `Authorization: Bearer` headers can never be forwarded).
  - Hard bounds: `10_000ms` per-request timeout, `256 KiB` max response body, bounded array/string lengths.
  - Pre-read config verification: verifies directory (`lstatSync`) and `config.json` (`O_RDONLY | O_NOFOLLOW | O_NONBLOCK` + `fstatSync`) ownership, regular-file type, `64 KiB` size cap, and private permissions (`(mode & 0o7077) === 0`) before reading any credential bytes, failing closed on unsafe files.
  - Secret redaction: API key values never appear in stdout, stderr, JSON output, or error strings.

## Testing Strategy

1. **Model & UI safety tests (`tests/model.test.ts`, Vitest):** icon-only default & opt-in bar metric combinations, quota math, reset countdown extrapolation, key selection, config normalization, cap summaries, rank bands, severity thresholds, and markup neutralization.
2. **Fetcher unit tests (`tests/fetch-a0t.test.ts`, Vitest):** host allowlist, mode-`0600` `config.json` bootstrap without overwrite and safe permission repair, pre-read ownership/symlink/type/mode/size rejection (fail-closed without loading keys), placeholder filtering, plain-string and object `api_keys`, auto-labeling & duplicate disambiguation, secret redaction, and degraded-mode handling.
3. **Localization parity tests (`tests/i18n.test.ts`, Vitest):** verifies all `i18n/*.json` catalogs share identical keys, non-empty values, and matching `%1`–`%4` placeholder slots with `en.json`.
4. **Static, visual & live runtime verification:** `pnpm check`, `pnpm qmllint`, `pnpm dev:install` (`omarchy plugin validate` + `omarchy-shell shell rescanPlugins`), and `omarchy agent look plugin`.

## Boundaries

- **Always:**
  - Keep `dist/*.mjs` and `Model.js` in sync with `src/*.mts` via `pnpm build` and verify zero runtime `node_modules` imports.
  - Validate and bound all external HTTP responses and untrusted strings (including leaderboard nicknames) before display.
  - Use Qt 6.12-qualified imports (`Commons.*`, `Ui.*`), `Text.PlainText`, and markup sanitization on tooltip/notification sinks.
  - Run `pnpm check`, `pnpm qmllint`, and `omarchy plugin validate` before finishing.
  - Never print API keys or raw credentials into stdout, logs, or transcripts.
- **Ask first:**
  - Enabling/restarting live shell services (`omarchy plugin enable`, `omarchy restart shell`).
  - Editing instruction files (`AGENTS.md`), adding runtime dependencies, or committing/pushing to git.
- **Never:**
  - Store API keys in `shell.json`, `manifest.json`, or repository files.
  - Ship symlinks or `node_modules/` in the installed plugin folder or git repository.
  - Read configs belonging to other tools (`pi-a0t-statusline`, etc.).
  - Spawn a second Quickshell process, access Omarchy host internals/auth services, or violate the Automated Security Baseline (download-to-shell commands, unpinned Git Cargo installs, wildcard passwordless sudoers rules, or shared-temp PID files).

## Success Criteria

1. `pnpm check` (`biome check`, `tsc --noEmit`, `vitest run`, `pnpm build`) passes with zero errors.
2. `pnpm qmllint` exits `0` with zero errors across `*.qml`.
3. `pnpm dev:install` installs a zero-symlink clean copy at `~/.config/omarchy/plugins/io.github.majjhima.a0t-llm-api-usage/`, passes `omarchy plugin validate`, and registers via `omarchy-shell shell rescanPlugins`.
4. Marketplace static compatibility rules pass with zero errors (`qt612-unqualified-color`, `legacy-bg-fg-color-key`, `third-party-service-restricted`, `second-quickshell-process`, `bar-widget-no-vertical-support`, `repo-symlinks`, and Automated Security Baseline).
5. Bar defaults to the custom Agent Zero round toolbar icon with live hover tooltip summary and supports opt-in balance, percent used, and multiplier toggles in `config.json`.
6. Popup renders `Overview`, `Keys (N)` (initially active as `Keys (0)` when unconfigured, with **Open config in editor**), and `Leaderboard` cleanly with zero QML runtime errors.
7. All `i18n/*.json` catalogs match `en.json` keys and placeholders.

## Out of Scope

- **Personal per-model breakdown ("Usage today top 5"), personal LLM request/token counts, wallet base/dynamic quota, and key valid-from/to dates:** Not exposed by `v1/api-key/status` or public endpoints (requires a Web3 wallet-signed session).
- **Local daily spend history, heatmaps, and streaks:** Not persisted under `~/.local/state/`.
- **In-popup API key editor:** Editing is delegated cleanly to the user's default editor via `omarchy-launch-editor` on mode-`0600` `config.json`.
- **Multiple wallet profiles:** Only a single optional public wallet address is tracked for Wallet Info and Leaderboard rank.
