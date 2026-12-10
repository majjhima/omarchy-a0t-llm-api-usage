import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  collectSnapshot,
  ensureConfigFile,
  type HttpRequester,
  loadConfigFile,
  normalizeApiBaseUrl,
  redactSecrets,
  resolveConfigDir,
} from "../src/fetch-a0t.mjs";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "a0t-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("normalizeApiBaseUrl", () => {
  it("accepts official Agent Zero HTTPS hosts", () => {
    expect(normalizeApiBaseUrl("https://api.agent-zero.ai")).toBe("https://api.agent-zero.ai");
    expect(normalizeApiBaseUrl("https://tapi.agent-zero.ai/")).toBe("https://tapi.agent-zero.ai");
  });

  it("rejects non-HTTPS, third-party hosts, custom ports, and userinfo", () => {
    expect(() => normalizeApiBaseUrl("http://api.agent-zero.ai")).toThrow();
    expect(() => normalizeApiBaseUrl("https://evil.example.com")).toThrow();
    expect(() => normalizeApiBaseUrl("https://api.agent-zero.ai:8443")).toThrow();
    expect(() => normalizeApiBaseUrl("https://user:pass@api.agent-zero.ai")).toThrow();
    expect(() => normalizeApiBaseUrl("https://api.agent-zero.ai/v1?x=1")).toThrow();
  });
});

describe("unified config.json resolution", () => {
  it("resolves config directory under XDG_CONFIG_HOME/omarchy-a0t-llm-api-usage", () => {
    expect(resolveConfigDir({ XDG_CONFIG_HOME: "/tmp/xdg-test" }, "/home/u")).toBe(
      "/tmp/xdg-test/omarchy-a0t-llm-api-usage",
    );
    expect(resolveConfigDir({}, "/home/u")).toBe("/home/u/.config/omarchy-a0t-llm-api-usage");
  });

  it("bootstraps a mode-600 unified config.json with all defaults and ignores untouched placeholders", () => {
    const dir = makeTempDir();
    const configPath = ensureConfigFile(dir);
    expect(configPath).toBe(join(dir, "config.json"));
    expect(statSync(configPath).mode & 0o777).toBe(0o600);

    const parsed = JSON.parse(readFileSync(configPath, "utf8")) as Record<string, unknown>;
    expect(parsed.wallet_address).toBe("0x0000000000000000000000000000000000000000");
    expect(parsed.api_base_url).toBe("https://api.agent-zero.ai");
    expect(parsed.api_keys).toEqual([
      "REPLACE_WITH_YOUR_A0T_API_KEY",
      "OPTIONAL_SECOND_A0T_API_KEY",
      "OPTIONAL_THIRD_A0T_API_KEY",
    ]);
    expect(parsed.show_bar_balance).toBe(false);
    expect(parsed.show_bar_percent).toBe(false);
    expect(parsed.show_bar_multiplier).toBe(false);

    const loaded = loadConfigFile(dir);
    expect(loaded.keys).toEqual([]);
    expect(loaded.walletAddress).toBe("");
    expect(loaded.warnings).toEqual([]);
    expect(loaded.config.showBarBalance).toBe(false);

    // Existing file is never overwritten
    writeFileSync(configPath, '{"wallet_address":"0x1111111111111111111111111111111111111111"}\n');
    ensureConfigFile(dir);
    expect(readFileSync(configPath, "utf8")).toContain(
      "0x1111111111111111111111111111111111111111",
    );
  });

  it("loads plain string keys, object keys, wallet, and display options from config.json and warns on open perms", () => {
    const dir = makeTempDir();
    const configFile = join(dir, "config.json");
    writeFileSync(
      configFile,
      JSON.stringify({
        wallet_address: "0x1111111111111111111111111111111111111111",
        api_base_url: "https://tapi.agent-zero.ai",
        show_bar_balance: true,
        show_bar_multiplier: true,
        refresh_interval_sec: 120,
        api_keys: [
          "plain-key-1",
          { id: "monitor", label: "Monitor $0.01", key: "file-monitor" },
          "OPTIONAL_SECOND_A0T_API_KEY",
        ],
      }),
      { mode: 0o644 },
    );
    chmodSync(configFile, 0o644);

    const loaded = loadConfigFile(dir);
    expect(loaded.walletAddress).toBe("0x1111111111111111111111111111111111111111");
    expect(loaded.apiBaseUrl).toBe("https://tapi.agent-zero.ai");
    expect(loaded.config.showBarBalance).toBe(true);
    expect(loaded.config.showBarPercent).toBe(false);
    expect(loaded.config.showBarMultiplier).toBe(true);
    expect(loaded.config.refreshIntervalSec).toBe(120);
    expect(loaded.keys).toEqual([
      { id: "key-1", label: "", key: "plain-key-1" },
      { id: "monitor", label: "Monitor $0.01", key: "file-monitor" },
    ]);
    expect(loaded.warnings.some((w) => w.includes("chmod 600"))).toBe(true);
  });
});

describe("secret redaction", () => {
  it("scrubs API keys and Bearer tokens from error text", () => {
    const secret = "a0t_super_secret_token_value_12345";
    const msg = `Request failed for Authorization: Bearer ${secret} (key=${secret})`;
    const clean = redactSecrets(msg, [secret]);
    expect(clean).not.toContain(secret);
    expect(clean).toContain("[redacted]");
  });
});

describe("collectSnapshot", () => {
  it("fetches global, multiple keys, wallet, and leaderboard using config.json and auto-labels keys", async () => {
    const dir = makeTempDir();
    const wallet = "0xC0FFEE1234567890abcdef1234567890abcd0042";
    const primarySecret = "a0t_secret_primary_999";
    const altSecret1 = "a0t_secret_alt_888";
    const altSecret2 = "a0t_secret_alt_777";
    const namedSecret = "a0t_secret_named_666";

    writeFileSync(
      join(dir, "config.json"),
      JSON.stringify({
        wallet_address: wallet,
        show_bar_balance: true,
        api_keys: [
          primarySecret,
          altSecret1,
          altSecret2,
          { label: "Custom Named", key: namedSecret },
        ],
      }),
      { mode: 0o600 },
    );

    const requester: HttpRequester = async (url, req) => {
      if (url.endsWith("/get-api-dashboard-public")) {
        return {
          quota: {
            realMultiplier: 1.08,
            inflationMultiplier: 1.08,
            deflationMultiplier: 1,
            globalBaseQuota: 1201,
            globalUsedQuota: 435,
            globalRemainingQuota: 766,
            epochPhase: 0.21,
          },
          globalStake: 2602720,
          usage: {
            epoch: 20796,
            requests: 37020,
            tokens_input: 814000000,
            tokens_output: 18480000,
          },
        };
      }
      if (url.endsWith("/v1/api-key/status")) {
        if (req.bearerToken === primarySecret) {
          return {
            enabled: true,
            status: "active",
            dailyUsdCap: null,
            percentageCap: null,
            spent: 0.17,
            effectiveRemaining: 2.65,
            limitingState: "wallet-quota",
            resetAt: "2026-12-10T00:00:00.000Z",
          };
        }
        return {
          enabled: true,
          status: "active",
          dailyUsdCap: 0.01,
          percentageCap: 1,
          spent: 0,
          effectiveRemaining: 0.01,
          limitingState: "combined",
          resetAt: "2026-12-10T00:00:00.000Z",
        };
      }
      if (url.endsWith("/get-public-wallet-info")) {
        return {
          balanceA0T: 125.5,
          balanceEth: 0.0125,
          stakeSum: 500,
          stakeScore: 7500,
        };
      }
      if (url.endsWith("/a0t-leaderboard")) {
        return {
          entries: [
            {
              address: "0x1111111111111111111111111111111111111111",
              nickname: "alpha",
              totalStake: 20000,
              totalScore: 300000,
              avgLockSeconds: 157706351,
            },
            {
              address: wallet.toLowerCase(),
              nickname: "<b>me</b>",
              totalStake: 500,
              totalScore: 7500,
              avgLockSeconds: 864000,
            },
          ],
          totals: { wallets: 429, stake: 326820, score: 2567720, avgLockSeconds: 73361241 },
        };
      }
      throw new Error(`Unexpected URL ${url}`);
    };

    const snap = await collectSnapshot({
      configDir: dir,
      requester,
      nowMs: Date.parse("2026-12-09T18:00:00.000Z"),
    });

    const serialized = JSON.stringify(snap);
    expect(serialized).not.toContain(primarySecret);
    expect(serialized).not.toContain(altSecret1);
    expect(serialized).not.toContain(namedSecret);

    expect(snap.ok).toBe(true);
    expect(snap.config.showBarBalance).toBe(true);
    expect(snap.keys.map((k) => k.label)).toEqual([
      "Primary",
      "Cap $0.01 · 1%",
      "Cap $0.01 · 1% #2",
      "Custom Named",
    ]);
    expect(snap.wallet?.stakeScore).toBe(7500);
    expect(snap.leaderboard?.userRank).toBe(2);
    expect(snap.leaderboard?.userTierTitle).toBe("Grand Marshal");
    expect(snap.leaderboard?.entries[1]?.nickname).toBe("me");
  });

  it("keeps global data working and redacts secrets if a key status call fails", async () => {
    const dir = makeTempDir();
    const leakedSecret = "a0t_must_never_leak_777";
    writeFileSync(join(dir, "config.json"), JSON.stringify({ api_keys: [leakedSecret] }), {
      mode: 0o600,
    });

    const requester: HttpRequester = async (url) => {
      if (url.endsWith("/get-api-dashboard-public")) {
        return {
          quota: {
            realMultiplier: 1.05,
            globalBaseQuota: 1200,
            globalUsedQuota: 300,
            globalRemainingQuota: 900,
            epochPhase: 0.25,
          },
          globalStake: 2500000,
          usage: { epoch: 1, requests: 100, tokens_input: 1000, tokens_output: 500 },
        };
      }
      if (url.endsWith("/v1/api-key/status")) {
        throw new Error(`Unauthorized token ${leakedSecret}`);
      }
      if (url.endsWith("/a0t-leaderboard")) {
        throw new Error("leaderboard temporarily down");
      }
      throw new Error(`Unexpected ${url}`);
    };

    const snap = await collectSnapshot({
      configDir: dir,
      requester,
    });

    expect(snap.ok).toBe(true);
    expect(snap.global?.realMultiplier).toBe(1.05);
    expect(snap.keys[0]?.ok).toBe(false);
    expect(snap.keys[0]?.label).toBe("Key 1");
    expect(snap.keys[0]?.error).not.toContain(leakedSecret);
    expect(snap.keys[0]?.error).toContain("[redacted]");
    expect(snap.leaderboard).toBeNull();
  });
});
