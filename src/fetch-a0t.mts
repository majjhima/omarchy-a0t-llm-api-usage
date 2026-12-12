import {
  closeSync,
  fchmodSync,
  constants as fsConstants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  type Stats,
  writeFileSync,
} from "node:fs";
import { request as httpsRequest } from "node:https";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type ApiKeyEntry,
  defaultPluginConfig,
  emptySnapshot,
  formatKeyCapSummary,
  type GlobalSnapshot,
  type LeaderboardEntry,
  type LeaderboardSnapshot,
  normalizePluginConfig,
  normalizeSnapshot,
  normalizeWalletAddress,
  type PluginConfig,
  rankTierFor,
  sanitizePlainText,
  type UsageSnapshot,
  type WalletSnapshot,
} from "./model.mjs";

const ALLOWED_API_HOSTS = new Set(["api.agent-zero.ai", "tapi.agent-zero.ai"]);
const DEFAULT_API_BASE = "https://api.agent-zero.ai";
const PLUGIN_CONFIG_DIR_NAME = "omarchy-a0t-llm-api-usage";
const CONFIG_FILE_NAME = "config.json";
const USER_AGENT = "omarchy-a0t-llm-api-usage/1.0.1";
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 256 * 1024;
const MAX_CONFIG_BYTES = 64 * 1024;
const OPEN_READ_FLAGS = fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW | fsConstants.O_NONBLOCK;
const MAX_KEYS = 12;
const ZERO_WALLET = "0x0000000000000000000000000000000000000000";
const PLACEHOLDER_KEY_RE = /^(none|replace_with_|optional_|your_)/i;

const CONFIG_TEMPLATE = {
  wallet_address: ZERO_WALLET,
  api_base_url: DEFAULT_API_BASE,
  api_keys: [
    "REPLACE_WITH_YOUR_A0T_API_KEY",
    "OPTIONAL_SECOND_A0T_API_KEY",
    "OPTIONAL_THIRD_A0T_API_KEY",
  ],
  show_key_balance: true,
  show_bar_balance: false,
  show_bar_percent: false,
  show_bar_multiplier: false,
  refresh_interval_sec: 300,
  auto_refresh: true,
  warn_percent: 25,
  urgent_percent: 10,
};

export interface NamedSecretKey {
  id: string;
  label: string;
  key: string;
}

export interface LoadedConfig {
  config: PluginConfig;
  apiBaseUrl: string;
  walletAddress: string;
  keys: NamedSecretKey[];
  warnings: string[];
}

export interface HttpRequestOptions {
  method: "GET" | "POST";
  body?: Record<string, unknown>;
  bearerToken?: string;
  timeoutMs?: number;
  maxBytes?: number;
}

export type HttpRequester = (
  url: string,
  options: HttpRequestOptions,
) => Promise<Record<string, unknown>>;

export interface CollectOptions {
  configDir?: string;
  includeLeaderboard?: boolean;
  requester?: HttpRequester;
  nowMs?: number;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function isUsableSecret(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && !PLACEHOLDER_KEY_RE.test(trimmed);
}

function isUsableWallet(value: unknown): string {
  const addr = normalizeWalletAddress(value);
  if (!addr || addr.toLowerCase() === ZERO_WALLET) return "";
  return addr;
}

export function normalizeApiBaseUrl(rawUrl: string): string {
  const trimmed = String(rawUrl ?? "").trim();
  const target = trimmed || DEFAULT_API_BASE;
  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    throw new Error("Invalid API base URL.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("API base URL must use HTTPS.");
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_API_HOSTS.has(host)) {
    throw new Error("API base URL must be an official Agent Zero API host.");
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("API base URL must not contain credentials, query, or fragment.");
  }
  if (parsed.port !== "" && parsed.port !== "443") {
    throw new Error("API base URL must use standard HTTPS port 443.");
  }
  if (parsed.pathname !== "" && parsed.pathname !== "/") {
    throw new Error("API base URL must not contain a path prefix.");
  }
  return `https://${host}`;
}

export function resolveConfigDir(env: NodeJS.ProcessEnv = process.env, home = homedir()): string {
  const xdg = String(env.XDG_CONFIG_HOME ?? "").trim();
  const base = xdg || join(home, ".config");
  return join(base, PLUGIN_CONFIG_DIR_NAME);
}

function getCurrentUid(): number | null {
  if (typeof process.geteuid === "function") return process.geteuid();
  if (typeof process.getuid === "function") return process.getuid();
  return null;
}

function formatOctalMode(mode: number): string {
  return (mode & 0o7777).toString(8).padStart(4, "0");
}

export function validateConfigDirStat(
  dirStat: Pick<Stats, "isSymbolicLink" | "isDirectory" | "uid" | "mode">,
  currentUid: number | null = getCurrentUid(),
): string | null {
  if (dirStat.isSymbolicLink()) {
    return "config directory must not be a symlink";
  }
  if (!dirStat.isDirectory()) {
    return "config directory path is not a directory";
  }
  if (currentUid !== null && dirStat.uid !== currentUid) {
    return "config directory must be owned by the current user";
  }
  if ((dirStat.mode & 0o022) !== 0) {
    return `config directory permissions are too open (${formatOctalMode(dirStat.mode)}); run chmod 700 on it`;
  }
  return null;
}

export function validateConfigFileStat(
  fileStat: Pick<Stats, "isFile" | "uid" | "mode" | "size">,
  currentUid: number | null = getCurrentUid(),
): string | null {
  if (!fileStat.isFile()) {
    return "must be a regular file";
  }
  if (currentUid !== null && fileStat.uid !== currentUid) {
    return "file must be owned by the current user";
  }
  if ((fileStat.mode & 0o7077) !== 0) {
    return `permissions are too open (${formatOctalMode(fileStat.mode)}); run chmod 600 on it`;
  }
  if (fileStat.size > MAX_CONFIG_BYTES) {
    return "file exceeds maximum allowed size";
  }
  return null;
}

function defaultEmptyLoadedConfig(warnings: string[]): LoadedConfig {
  return {
    config: defaultPluginConfig(),
    apiBaseUrl: DEFAULT_API_BASE,
    walletAddress: "",
    keys: [],
    warnings,
  };
}

export function ensureConfigFile(configDir: string = resolveConfigDir()): string {
  const resolvedDir = resolve(configDir);
  const currentUid = getCurrentUid();

  let dirStat: Stats;
  try {
    dirStat = lstatSync(resolvedDir);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code !== "ENOENT") throw err;
    mkdirSync(resolvedDir, { recursive: true, mode: 0o700 });
    dirStat = lstatSync(resolvedDir);
  }

  const dirErr = validateConfigDirStat(dirStat, currentUid);
  if (dirErr) {
    throw new Error(`Refused ${dirErr}.`);
  }

  const filePath = join(resolvedDir, CONFIG_FILE_NAME);
  try {
    writeFileSync(filePath, `${JSON.stringify(CONFIG_TEMPLATE, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
      flag: "wx",
    });
    return filePath;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code !== "EEXIST") throw err;
  }

  let fd: number;
  try {
    fd = openSync(filePath, OPEN_READ_FLAGS);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code === "ELOOP" || code === "EMLINK") {
      throw new Error(`Refused ${CONFIG_FILE_NAME}: file must not be a symlink.`);
    }
    throw err;
  }

  try {
    const st = fstatSync(fd);
    if (!st.isFile()) {
      throw new Error(`Refused ${CONFIG_FILE_NAME}: must be a regular file.`);
    }
    if (currentUid !== null && st.uid !== currentUid) {
      throw new Error(`Refused ${CONFIG_FILE_NAME}: file must be owned by the current user.`);
    }
    if ((st.mode & 0o7022) !== 0) {
      throw new Error(
        `Refused ${CONFIG_FILE_NAME}: permissions are too open (${formatOctalMode(st.mode)}); run chmod 600 on it.`,
      );
    }
    if ((st.mode & 0o055) !== 0) {
      const targetMode = (st.mode & 0o600) === 0o400 ? 0o400 : 0o600;
      fchmodSync(fd, targetMode);
    }
  } finally {
    closeSync(fd);
  }

  return filePath;
}

function readPrivateConfigFile(configDir: string, warnings: string[]): string | null {
  const resolvedDir = resolve(configDir);
  const currentUid = getCurrentUid();

  let dirStat: Stats;
  try {
    dirStat = lstatSync(resolvedDir);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code === "ENOENT") return null;
    warnings.push(`Could not verify ${CONFIG_FILE_NAME} directory; ignoring file.`);
    return null;
  }

  const dirErr = validateConfigDirStat(dirStat, currentUid);
  if (dirErr) {
    warnings.push(`Refused ${CONFIG_FILE_NAME}: ${dirErr}.`);
    return null;
  }

  const filePath = join(resolvedDir, CONFIG_FILE_NAME);
  let fd: number;
  try {
    fd = openSync(filePath, OPEN_READ_FLAGS);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code === "ENOENT") return null;
    if (code === "ELOOP" || code === "EMLINK") {
      warnings.push(`Refused ${CONFIG_FILE_NAME}: file must not be a symlink.`);
    } else if (code === "EACCES" || code === "EPERM") {
      warnings.push(`Refused ${CONFIG_FILE_NAME}: permission denied.`);
    } else {
      warnings.push(`Refused ${CONFIG_FILE_NAME}: could not open regular private file.`);
    }
    return null;
  }

  try {
    const st = fstatSync(fd);
    const fileErr = validateConfigFileStat(st, currentUid);
    if (fileErr) {
      warnings.push(`Refused ${CONFIG_FILE_NAME}: ${fileErr}.`);
      return null;
    }

    const chunks: Buffer[] = [];
    let totalBytes = 0;
    const chunkBuf = Buffer.allocUnsafe(8192);
    while (true) {
      const bytesRead = readSync(fd, chunkBuf, 0, chunkBuf.length, null);
      if (bytesRead === 0) break;
      totalBytes += bytesRead;
      if (totalBytes > MAX_CONFIG_BYTES) {
        warnings.push(`Refused ${CONFIG_FILE_NAME}: file exceeds maximum allowed size.`);
        return null;
      }
      chunks.push(Buffer.from(chunkBuf.subarray(0, bytesRead)));
    }
    return Buffer.concat(chunks, totalBytes).toString("utf8");
  } catch {
    warnings.push(`Could not safely read ${CONFIG_FILE_NAME}.`);
    return null;
  } finally {
    closeSync(fd);
  }
}

export function loadConfigFile(configDir: string = resolveConfigDir()): LoadedConfig {
  const warnings: string[] = [];
  const raw = readPrivateConfigFile(configDir, warnings);
  if (raw === null) {
    return defaultEmptyLoadedConfig(warnings);
  }

  let data: Record<string, unknown> | null = null;
  try {
    data = asRecord(JSON.parse(raw));
  } catch {
    warnings.push("Could not parse config.json.");
    return defaultEmptyLoadedConfig(warnings);
  }

  if (!data) {
    warnings.push("config.json must be a JSON object.");
    return defaultEmptyLoadedConfig(warnings);
  }

  const keys: NamedSecretKey[] = [];
  const rawList = data.api_keys ?? data.apiKeys;
  if (Array.isArray(rawList)) {
    const seenIds = new Set<string>();
    for (let i = 0; i < rawList.length && keys.length < MAX_KEYS; i += 1) {
      const entry = rawList[i];
      if (typeof entry === "string") {
        const keyVal = entry.trim();
        if (!isUsableSecret(keyVal)) continue;
        const id = `key-${i + 1}`;
        if (!seenIds.has(id)) {
          seenIds.add(id);
          keys.push({ id, label: "", key: keyVal });
        }
        continue;
      }
      const item = asRecord(entry);
      if (!item) continue;
      const keyVal = typeof item.key === "string" ? item.key.trim() : "";
      if (!isUsableSecret(keyVal)) continue;
      const id = sanitizePlainText(item.id || `key-${i + 1}`, 32);
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const label = typeof item.label === "string" ? sanitizePlainText(item.label, 40) : "";
      keys.push({ id, label, key: keyVal });
    }
  }

  const rawBase = data.api_base_url ?? data.apiBaseUrl;
  const apiBaseUrl =
    typeof rawBase === "string" && rawBase.trim() ? rawBase.trim() : DEFAULT_API_BASE;
  const walletAddress = isUsableWallet(data.wallet_address) || isUsableWallet(data.walletAddress);

  return {
    config: normalizePluginConfig(data),
    apiBaseUrl,
    walletAddress,
    keys,
    warnings,
  };
}

export function redactSecrets(message: string, secrets: readonly string[]): string {
  let out = String(message ?? "");
  out = out.replace(/Bearer\s+[^\s,;)'"]+/gi, "Bearer [redacted]");
  for (const secret of secrets) {
    if (secret && secret.length >= 4) {
      out = out.split(secret).join("[redacted]");
    }
  }
  return out;
}

export function httpsRequestJson(
  urlStr: string,
  options: HttpRequestOptions,
): Promise<Record<string, unknown>> {
  const parsed = new URL(urlStr);
  if (parsed.protocol !== "https:" || !ALLOWED_API_HOSTS.has(parsed.hostname.toLowerCase())) {
    return Promise.reject(new Error("Refused request to disallowed host."));
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const payload = options.body !== undefined ? JSON.stringify(options.body) : null;

  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": USER_AGENT,
  };
  if (options.bearerToken) {
    headers.Authorization = `Bearer ${options.bearerToken}`;
  }
  if (payload !== null) {
    headers["Content-Type"] = "application/json";
    headers["Content-Length"] = String(Buffer.byteLength(payload, "utf8"));
  }

  return new Promise((resolvePromise, rejectPromise) => {
    let settled = false;
    const finish = (err: Error | null, value?: Record<string, unknown>) => {
      if (settled) return;
      settled = true;
      if (err) rejectPromise(err);
      else if (value) resolvePromise(value);
      else rejectPromise(new Error("Empty response."));
    };

    const req = httpsRequest(
      {
        protocol: "https:",
        hostname: parsed.hostname,
        port: 443,
        path: `${parsed.pathname}${parsed.search}`,
        method: options.method,
        headers,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          finish(new Error(`Unexpected redirect (HTTP ${status}).`));
          return;
        }

        const chunks: Buffer[] = [];
        let totalBytes = 0;

        res.on("data", (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes > maxBytes) {
            req.destroy();
            finish(new Error("Response exceeded maximum allowed size."));
            return;
          }
          chunks.push(chunk);
        });

        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          if (status < 200 || status >= 300) {
            finish(new Error(`HTTP ${status}`));
            return;
          }
          let data: unknown;
          try {
            data = JSON.parse(text);
          } catch {
            finish(new Error("Invalid JSON response."));
            return;
          }
          const rec = asRecord(data);
          if (!rec) {
            finish(new Error("Unexpected non-object JSON response."));
            return;
          }
          if (rec.error) {
            finish(new Error(String(rec.error)));
            return;
          }
          finish(null, rec);
        });

        res.on("error", (err) => finish(err));
      },
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy();
      finish(new Error("Request timed out."));
    });
    req.on("error", (err) => finish(err));

    if (payload !== null) {
      req.write(payload);
    }
    req.end();
  });
}

function parseGlobal(raw: Record<string, unknown>): GlobalSnapshot {
  const quota = asRecord(raw.quota) ?? {};
  const usage = asRecord(raw.usage) ?? {};
  return {
    realMultiplier: Number(quota.realMultiplier ?? 0),
    inflationMultiplier: Number(quota.inflationMultiplier ?? 0),
    deflationMultiplier: Number(quota.deflationMultiplier ?? 0),
    globalBaseQuota: Number(quota.globalBaseQuota ?? 0),
    globalUsedQuota: Number(quota.globalUsedQuota ?? 0),
    globalRemainingQuota: Number(quota.globalRemainingQuota ?? 0),
    globalStake: Number(raw.globalStake ?? quota.globalStake ?? 0),
    epochPhase: Number(quota.epochPhase ?? 0),
    epoch: Number(usage.epoch ?? 0),
    requests: Number(usage.requests ?? 0),
    tokensInput: Number(usage.tokens_input ?? 0),
    tokensOutput: Number(usage.tokens_output ?? 0),
  };
}

function parseWallet(address: string, raw: Record<string, unknown>): WalletSnapshot {
  return {
    address,
    balanceA0T: Number(raw.balanceA0T ?? 0),
    balanceEth: Number(raw.balanceEth ?? 0),
    stakeSum: Number(raw.stakeSum ?? 0),
    stakeScore: Number(raw.stakeScore ?? 0),
  };
}

function parseLeaderboard(raw: Record<string, unknown>, wallet: string): LeaderboardSnapshot {
  const rawEntries = Array.isArray(raw.entries) ? raw.entries.slice(0, 100) : [];
  const walletLower = wallet.toLowerCase();
  let userRank: number | null = null;
  let userTierTitle = "";

  const entries: LeaderboardEntry[] = [];
  for (let i = 0; i < rawEntries.length; i += 1) {
    const rec = asRecord(rawEntries[i]);
    if (!rec) continue;
    const rank = i + 1;
    const address = normalizeWalletAddress(rec.address);
    const tierTitle = rankTierFor(rank);
    if (walletLower && address.toLowerCase() === walletLower) {
      userRank = rank;
      userTierTitle = tierTitle;
    }
    entries.push({
      rank,
      address,
      nickname: sanitizePlainText(rec.nickname ?? "", 32),
      totalStake: Number(rec.totalStake ?? 0),
      totalScore: Number(rec.totalScore ?? 0),
      avgLockSeconds: Number(rec.avgLockSeconds ?? 0),
      tierTitle,
    });
  }

  const totals = asRecord(raw.totals) ?? {};
  return {
    entries,
    totals: {
      wallets: Number(totals.wallets ?? raw.total ?? entries.length),
      stake: Number(totals.stake ?? 0),
      score: Number(totals.score ?? 0),
      avgLockSeconds: Number(totals.avgLockSeconds ?? 0),
    },
    userRank,
    userTierTitle,
    userInTop100: userRank !== null,
  };
}

function deriveAutoKeyLabel(entry: ApiKeyEntry, index: number): string {
  if (!entry.ok) {
    return `Key ${index + 1}`;
  }
  if (
    entry.limitingState === "wallet-quota" &&
    entry.dailyUsdCap === null &&
    entry.percentageCap === null
  ) {
    return "Primary";
  }
  const summary = formatKeyCapSummary(entry);
  if (summary && summary !== "Active") {
    return summary;
  }
  return `Key ${index + 1}`;
}

function assignKeyLabels(entries: ApiKeyEntry[]): ApiKeyEntry[] {
  const seen = new Map<string, number>();
  return entries.map((entry, index) => {
    const explicit = entry.label.trim();
    const base = explicit || deriveAutoKeyLabel(entry, index);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    const finalLabel = explicit || count === 1 ? base : `${base} #${count}`;
    return { ...entry, label: sanitizePlainText(finalLabel, 40) };
  });
}

function safeError(err: unknown, secrets: readonly string[]): string {
  const raw = err instanceof Error ? err.message : String(err ?? "Request failed");
  return sanitizePlainText(redactSecrets(raw, secrets), 140);
}

export async function collectSnapshot(options: CollectOptions = {}): Promise<UsageSnapshot> {
  const configDir = options.configDir ?? resolveConfigDir();
  const nowMs = options.nowMs ?? Date.now();
  const requester = options.requester ?? httpsRequestJson;
  const includeLeaderboard = options.includeLeaderboard !== false;

  const loaded = loadConfigFile(configDir);
  const secrets = loaded.keys.map((k) => k.key);
  const warnings = [...loaded.warnings];

  let apiBaseUrl: string;
  try {
    apiBaseUrl = normalizeApiBaseUrl(loaded.apiBaseUrl);
  } catch (err) {
    return normalizeSnapshot({
      ...emptySnapshot(),
      fetchedAtMs: nowMs,
      config: loaded.config,
      error: safeError(err, secrets),
      warnings,
    });
  }

  const apiHost = new URL(apiBaseUrl).hostname;
  const walletAddress = loaded.walletAddress;

  const globalPromise = requester(`${apiBaseUrl}/get-api-dashboard-public`, {
    method: "POST",
    body: {},
  })
    .then((data) => ({ ok: true as const, data: parseGlobal(data) }))
    .catch((err) => ({ ok: false as const, error: safeError(err, secrets) }));

  const keyPromises = loaded.config.showKeyBalance
    ? loaded.keys.map((cfg) =>
        requester(`${apiBaseUrl}/v1/api-key/status`, {
          method: "GET",
          bearerToken: cfg.key,
        })
          .then(
            (data): ApiKeyEntry => ({
              id: cfg.id,
              label: cfg.label,
              ok: true,
              enabled: Boolean(data.enabled),
              status: sanitizePlainText(data.status ?? "active", 24),
              spent: Number(data.spent ?? 0),
              effectiveRemaining: Number(data.effectiveRemaining ?? 0),
              dailyUsdCap:
                data.dailyUsdCap === null || data.dailyUsdCap === undefined
                  ? null
                  : Number(data.dailyUsdCap),
              percentageCap:
                data.percentageCap === null || data.percentageCap === undefined
                  ? null
                  : Number(data.percentageCap),
              limitingState: sanitizePlainText(data.limitingState ?? "", 32),
              resetAt: sanitizePlainText(data.resetAt ?? "", 40),
              error: "",
            }),
          )
          .catch(
            (err): ApiKeyEntry => ({
              id: cfg.id,
              label: cfg.label,
              ok: false,
              enabled: false,
              status: "error",
              spent: 0,
              effectiveRemaining: 0,
              dailyUsdCap: null,
              percentageCap: null,
              limitingState: "",
              resetAt: "",
              error: safeError(err, secrets),
            }),
          ),
      )
    : [];

  const walletPromise = walletAddress
    ? requester(`${apiBaseUrl}/get-public-wallet-info`, {
        method: "POST",
        body: { address: walletAddress },
      })
        .then((data) => ({ ok: true as const, data: parseWallet(walletAddress, data) }))
        .catch((err) => ({ ok: false as const, error: safeError(err, secrets) }))
    : Promise.resolve(null);

  const leaderboardPromise = includeLeaderboard
    ? requester(`${apiBaseUrl}/a0t-leaderboard`, {
        method: "POST",
        body: { limit: 100 },
      })
        .then((data) => ({ ok: true as const, data: parseLeaderboard(data, walletAddress) }))
        .catch((err) => ({ ok: false as const, error: safeError(err, secrets) }))
    : Promise.resolve(null);

  const [globalRes, rawKeyResults, walletRes, leaderboardRes] = await Promise.all([
    globalPromise,
    Promise.all(keyPromises),
    walletPromise,
    leaderboardPromise,
  ]);
  const keyResults = assignKeyLabels(rawKeyResults);

  const anyKeyOk = keyResults.some((k) => k.ok);
  const ok = globalRes.ok || anyKeyOk;
  const topError = ok
    ? ""
    : !globalRes.ok
      ? globalRes.error
      : (keyResults[0]?.error ?? "Agent Zero API unavailable.");

  if (walletRes && !walletRes.ok) {
    warnings.push(`Wallet info unavailable: ${walletRes.error}`);
  }
  if (leaderboardRes && !leaderboardRes.ok) {
    warnings.push(`Leaderboard unavailable: ${leaderboardRes.error}`);
  }

  return normalizeSnapshot({
    schemaVersion: 1,
    ok,
    fetchedAtMs: nowMs,
    apiHost,
    error: topError,
    warnings,
    config: loaded.config,
    global: globalRes.ok ? globalRes.data : null,
    keys: keyResults,
    wallet: walletRes?.ok ? walletRes.data : null,
    leaderboard: leaderboardRes?.ok ? leaderboardRes.data : null,
  });
}

interface CliParsed {
  initConfig: boolean;
  configDir?: string;
  includeLeaderboard?: boolean;
}

function parseCliArgs(argv: readonly string[]): CliParsed {
  const parsed: CliParsed = { initConfig: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--init-config") {
      parsed.initConfig = true;
    } else if (arg === "--config-dir" && argv[i + 1] !== undefined) {
      parsed.configDir = argv[i + 1] ?? "";
      i += 1;
    } else if (arg === "--no-leaderboard") {
      parsed.includeLeaderboard = false;
    }
  }
  return parsed;
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
const selfPath = resolve(fileURLToPath(import.meta.url));
if (invokedPath === selfPath) {
  const parsed = parseCliArgs(process.argv.slice(2));
  const dir = parsed.configDir || resolveConfigDir(process.env);
  if (parsed.initConfig) {
    const configPath = ensureConfigFile(dir);
    process.stdout.write(`${configPath}\n`);
  } else {
    collectSnapshot({
      configDir: dir,
      ...(parsed.includeLeaderboard !== undefined
        ? { includeLeaderboard: parsed.includeLeaderboard }
        : {}),
    })
      .then((snapshot) => {
        process.stdout.write(`${JSON.stringify(snapshot)}\n`);
      })
      .catch((err: unknown) => {
        const fallback = normalizeSnapshot({
          ...emptySnapshot(),
          fetchedAtMs: Date.now(),
          error: safeError(err, []),
        });
        process.stdout.write(`${JSON.stringify(fallback)}\n`);
      });
  }
}
