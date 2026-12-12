# Omarchy A0T LLM API Usage

An [Omarchy](https://omarchy.org) shell bar-widget plugin (`io.github.majjhima.a0t-llm-api-usage`) for tracking **[Agent Zero Token (A0T)](https://www.agent-zero.ai/p/token/) [LLM API](https://www.agent-zero.ai/p/community/api-dashboard/about/)** credits, percentage used, live quota multiplier, global pool status, optional wallet staking stats, and the public A0T staker leaderboard.

![A0T LLM API Usage preview](preview.png)

## Features

- **Clean Agent Zero toolbar icon:** Monochrome vector icon based on Agent Zero's round favicon that adapts automatically to your Omarchy theme and transparent bars. Shows only the icon on the bar by default, with a live hover tooltip status summary and opt-in toggles in `config.json` to show any combination of remaining `$`, `%` used, and quota multiplier on horizontal bars.
- **Single unified config file:** One mode-`0600` file (`~/.config/omarchy-a0t-llm-api-usage/config.json`) holds your API key(s), optional wallet address, and all widget display/polling options, watched automatically for live updates on save.
- **Multi-key tracking:** Monitor multiple A0T API keys at once with automatic labels derived from each key's status, switch the active key in the popup, and inspect all keys in the always-visible **Keys** tab.
- **Global API data:** Mirrors the official Agent Zero API dashboard — live quota multiplier, global remaining/base quota bar, `0:00 UTC` daily reset cycle & live countdown, global LLM requests, In/Out tokens, and total stake score.
- **Optional wallet info & leaderboard rank:** When a public `0x…` wallet address is configured, shows A0T balance, ETH balance, staked A0T, stake score, and your rank & official tier on the public A0T leaderboard.
- **Public Top-100 Leaderboard:** Scrollable leaderboard with network totals, rank tiers (`Supreme Commander` through `Signal Recruits`), staked A0T, stake score, average lock duration, and highlighted row for your wallet.
- **Localized UI:** Ships 18 Omarchy language catalogs (`en`, `da`, `de`, `es`, `fr`, `it`, `ja`, `ko`, `nl`, `pl`, `pt`, `pt-BR`, `ru`, `th`, `tr`, `uk`, `zh-CN`, `zh-TW`) that switch live with your Omarchy language setting.

## Dependencies

- **Omarchy 4.5 / 4.6+** (`omarchy-shell` with Quickshell / Qt 6.12+)
- **Node.js 22+** (`node` in `PATH` — uses Node built-ins only; zero `node_modules` and zero Python required at runtime)

## Installation

Install directly from GitHub with the Omarchy CLI:

```bash
omarchy plugin add https://github.com/majjhima/omarchy-a0t-llm-api-usage.git --enable
```

To place it in a specific bar section:

```bash
omarchy plugin add https://github.com/majjhima/omarchy-a0t-llm-api-usage.git --enable --section right
```

## Configuration

All settings live in a single mode-`0600` config file at `${XDG_CONFIG_HOME:-~/.config}/omarchy-a0t-llm-api-usage/config.json`. Saving changes in your editor refreshes the widget automatically.

### Quick Setup

Click the Agent Zero icon on your bar. When no API keys are configured yet, the popup opens directly to **Keys (0)** with an **Open config in editor** button. Clicking it creates `config.json` (mode `0600`) with clear placeholders and opens it in your default Omarchy editor (`omarchy-launch-editor`):

```json
{
  "wallet_address": "0x0000000000000000000000000000000000000000",
  "api_base_url": "https://api.agent-zero.ai",
  "api_keys": [
    "REPLACE_WITH_YOUR_A0T_API_KEY",
    "OPTIONAL_SECOND_A0T_API_KEY",
    "OPTIONAL_THIRD_A0T_API_KEY"
  ],
  "show_key_balance": true,
  "show_bar_balance": false,
  "show_bar_percent": false,
  "show_bar_multiplier": false,
  "refresh_interval_sec": 300,
  "auto_refresh": true,
  "warn_percent": 25,
  "urgent_percent": 10
}
```

Untouched placeholder values (`0x0000…`, `REPLACE_WITH_*`, `OPTIONAL_*`) are ignored safely so you can configure only the fields you want. Without any API keys, the plugin runs cleanly in **Global Pool** mode.

Key labels are generated automatically from each key's live status (`Primary` for uncapped `wallet-quota` keys, or `Cap $0.01 · 1%` for custom-limited keys, with `#2` suffixes for duplicates). If you prefer custom labels, you can use objects inside `api_keys`:

```json
{
  "api_keys": [
    { "id": "primary", "label": "Primary", "key": "YOUR_PRIMARY_KEY" },
    { "id": "monitor", "label": "Monitor", "key": "YOUR_CUSTOM_KEY" }
  ]
}
```

Before reading `config.json`, the helper verifies that both the config directory and `config.json` are non-symlinks owned by your user with private permissions (`0600` or `0400` for `config.json`, non-group/world-writable for the directory). Unsafe or overly open files are rejected before loading credentials, and the popup displays a warning (such as `chmod 600`). Clicking **Open config in editor** (`--init-config`) also safely repairs owned `0644`/`0444` permissions back to `0600`/`0400` without overwriting your file.

### API Key Scoping

Each API key is reported separately by Agent Zero:

- Status checks call `GET https://api.agent-zero.ai/v1/api-key/status`, which is read-only and **does not consume API credits**.
- `v1/api-key/status` returns **that specific key's own spend and capped allowance**, not your wallet's total spend across other keys. A custom low-limit key (for example `$0.01` / `1%` per day) reports up to its own cap; to see full wallet daily spend and remaining quota, include your primary key or active inference key in `api_keys` (or list multiple keys together).
- Expired or disabled keys are flagged via `status` (e.g. `expired`, `disabled`), though the endpoint does not expose configured valid-from/to dates.
- `v1/api-key/status` intentionally omits wallet identity and rank; set `wallet_address` in `config.json` to display Wallet Info and your Leaderboard rank.

### Config Options Reference

| Option                 | Default                       | Description                                                                     |
| ---------------------- | ----------------------------- | ------------------------------------------------------------------------------- |
| `wallet_address`       | `"0x0000…"`                   | Optional public `0x…` wallet address for staking info and leaderboard rank      |
| `api_base_url`         | `"https://api.agent-zero.ai"` | Official API host (`https://api.agent-zero.ai` or `https://tapi.agent-zero.ai`) |
| `api_keys`             | `[placeholder, …]`            | Up to 12 API keys as strings or `{ id, label, key }` objects                    |
| `show_key_balance`     | `true`                        | Show API key credits when configured; set `false` for Global Pool only          |
| `show_bar_balance`     | `false`                       | Show remaining dollar balance (`$2.63`) beside the bar icon                     |
| `show_bar_percent`     | `false`                       | Show percentage used (`6%`) beside the bar icon                                 |
| `show_bar_multiplier`  | `false`                       | Show live quota multiplier (`1.08x`) beside the bar icon                        |
| `refresh_interval_sec` | `300`                         | Background polling interval in seconds (`60`–`3600`)                            |
| `auto_refresh`         | `true`                        | Enable or disable periodic background refreshes                                 |
| `warn_percent`         | `25`                          | Remaining percentage threshold for dimmed warning state (`5`–`60`)              |
| `urgent_percent`       | `10`                          | Remaining percentage threshold for urgent highlight (`1`–`40`)                  |

## Usage

- **Hover:** View the live status summary tooltip (remaining credits, `%` used, multiplier, reset countdown, and optional wallet rank/score).
- **Left-click:** Open or close the detail popup (`Overview`, `Keys (N)`, and `Leaderboard` tabs).
- **Middle-click:** Force an immediate refresh.

## Network & Privacy Disclosure

When visible (and not hidden/locked/under fullscreen), the plugin sends HTTPS requests strictly to `https://api.agent-zero.ai` (or `https://tapi.agent-zero.ai` if configured) every `refresh_interval_sec` seconds (default `300s`; disable periodic polling with `"auto_refresh": false`):

- `POST /get-api-dashboard-public` (no credentials)
- `POST /a0t-leaderboard` (`{"limit": 100}`, no credentials)
- `POST /get-public-wallet-info` (only when a non-placeholder public wallet address is configured)
- `GET /v1/api-key/status` with `Authorization: Bearer <key>` (only when non-placeholder API keys are configured and `show_key_balance` is `true`)

HTTP redirects are disabled so `Authorization` headers are never forwarded to another host. Responses are bounded to 256 KiB with a 10s per-request timeout, and secret keys are redacted from all output and error messages.

## Removal

```bash
omarchy plugin disable io.github.majjhima.a0t-llm-api-usage
omarchy plugin remove io.github.majjhima.a0t-llm-api-usage --yes
```

To also remove your local configuration file:

```bash
rm -rf "${XDG_CONFIG_HOME:-$HOME/.config}/omarchy-a0t-llm-api-usage"
```

## Development

```bash
pnpm install --ignore-scripts
pnpm check
pnpm qmllint
```

CI runs `pnpm check` and fails if the committed `dist/` or `Model.js` differ from a fresh build.

### Preview Screenshot

`pnpm preview` regenerates `preview.png` offscreen from the plugin's built-in synthetic snapshot (fake wallets and keys), so it needs no `config.json`, API keys or network access. It uses your current Omarchy theme. Pass a state, tab and output path to render other views:

```bash
pnpm preview                                        # key state, Overview tab -> preview.png
bash scripts/preview.sh global leaderboard /tmp/leaderboard.png
bash scripts/preview.sh urgent keys /tmp/keys.png   # states: key, global, urgent, error
```

`pnpm build` emits committed zero-dependency runtime artifacts (`dist/model.mjs`, `dist/fetch-a0t.mjs`, and `Model.js`) from `src/*.mts` so installed plugins require no build step or `node_modules`.

### Local Development Install, Clean & Uninstall

Because `node_modules/` contains `pnpm` symlinks (rejected by `omarchy plugin validate`), use the npm scripts to install or remove a clean runtime copy in `~/.config/omarchy/plugins/io.github.majjhima.a0t-llm-api-usage/`:

```bash
pnpm dev:install      # lint, typecheck, test, build, copy clean runtime files, validate, rescan
pnpm dev:uninstall    # disable plugin, remove local install directory, rescan
pnpm clean            # remove generated dist/, Model.js, and coverage/
```

Enable the plugin if it is not already on your bar:

```bash
omarchy plugin enable io.github.majjhima.a0t-llm-api-usage --section right
```

When updating QML files for a plugin that `omarchy-shell` has already loaded in the current session, restart the shell so Qt's in-process QML component cache picks up the new QML:

```bash
omarchy restart shell
```

## Acknowledgements

Inspired by [`pi-a0t-statusline`](https://github.com/majjhima/pi-a0t-statusline) and [`a0_llm_api_visor`](https://github.com/3clyp50/a0_llm_api_visor) by Alessandro (`3clyp50`).

## License

[MIT](LICENSE) © Matthew S. Moore
