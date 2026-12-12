import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  collectSnapshot,
  ensureConfigFile,
  type HttpRequester,
  loadConfigFile,
  normalizeApiBaseUrl,
  redactSecrets,
  resolveConfigDir,
  validateConfigDirStat,
  validateConfigFileStat,
} from "../src/fetch-a0t.mjs";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "a0t-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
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

  it("loads plain string keys, object keys, wallet, and display options from private config.json (0600, 0400, 0755 dir)", () => {
    for (const fileMode of [0o600, 0o400]) {
      const dir = makeTempDir();
      chmodSync(dir, 0o755);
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
        { mode: 0o600 },
      );
      chmodSync(configFile, fileMode);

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
      expect(loaded.warnings).toEqual([]);
    }
  });

  it("rejects open-permission config.json files before reading credentials", () => {
    for (const badMode of [0o644, 0o640, 0o604, 0o660, 0o666]) {
      const dir = makeTempDir();
      const configFile = join(dir, "config.json");
      writeFileSync(
        configFile,
        JSON.stringify({
          wallet_address: "0x1111111111111111111111111111111111111111",
          show_bar_balance: true,
          api_keys: ["a0t_secret_must_not_be_loaded"],
        }),
        { mode: 0o600 },
      );
      chmodSync(configFile, badMode);

      const loaded = loadConfigFile(dir);
      expect(loaded.keys).toEqual([]);
      expect(loaded.walletAddress).toBe("");
      expect(loaded.config.showBarBalance).toBe(false);
      expect(loaded.warnings.some((w) => w.includes("chmod 600"))).toBe(true);
    }

    // Malformed JSON with open permissions must fail permission validation before JSON parsing
    const malformedDir = makeTempDir();
    const malformedFile = join(malformedDir, "config.json");
    writeFileSync(malformedFile, "{not-valid-json", { mode: 0o600 });
    chmodSync(malformedFile, 0o644);
    const loadedMalformed = loadConfigFile(malformedDir);
    expect(loadedMalformed.keys).toEqual([]);
    expect(loadedMalformed.warnings.some((w) => w.includes("chmod 600"))).toBe(true);
    expect(loadedMalformed.warnings.some((w) => w.includes("Could not parse"))).toBe(false);
  });

  it("rejects symlinks, non-regular files, oversized files, and unsafe config directories", () => {
    // Symlinked config.json to a valid 0600 file
    const symFileDir = makeTempDir();
    const realTarget = join(symFileDir, "real.json");
    writeFileSync(realTarget, JSON.stringify({ api_keys: ["a0t_symlink_secret"] }), {
      mode: 0o600,
    });
    symlinkSync(realTarget, join(symFileDir, "config.json"));
    const symLoaded = loadConfigFile(symFileDir);
    expect(symLoaded.keys).toEqual([]);
    expect(symLoaded.warnings.some((w) => w.includes("symlink"))).toBe(true);

    // Dangling symlinked config.json
    const danglingDir = makeTempDir();
    symlinkSync(join(danglingDir, "missing.json"), join(danglingDir, "config.json"));
    const danglingLoaded = loadConfigFile(danglingDir);
    expect(danglingLoaded.keys).toEqual([]);
    expect(danglingLoaded.warnings.some((w) => w.includes("symlink"))).toBe(true);

    // Directory at config.json
    const dirAsFileParent = makeTempDir();
    mkdirSync(join(dirAsFileParent, "config.json"), { mode: 0o700 });
    const dirAsFileLoaded = loadConfigFile(dirAsFileParent);
    expect(dirAsFileLoaded.keys).toEqual([]);
    expect(dirAsFileLoaded.warnings.some((w) => w.includes("regular file"))).toBe(true);

    // Oversized (> 64 KiB) mode-0600 config.json
    const oversizedDir = makeTempDir();
    const bigPadding = "x".repeat(70 * 1024);
    writeFileSync(
      join(oversizedDir, "config.json"),
      JSON.stringify({ api_keys: ["a0t_big_secret"], pad: bigPadding }),
      { mode: 0o600 },
    );
    const oversizedLoaded = loadConfigFile(oversizedDir);
    expect(oversizedLoaded.keys).toEqual([]);
    expect(oversizedLoaded.warnings.some((w) => w.includes("maximum allowed size"))).toBe(true);

    // Symlinked configDir (including trailing slash)
    const parent = makeTempDir();
    const realDir = join(parent, "real-dir");
    mkdirSync(realDir, { mode: 0o700 });
    writeFileSync(join(realDir, "config.json"), JSON.stringify({ api_keys: ["a0t_dir_sym"] }), {
      mode: 0o600,
    });
    const linkDir = join(parent, "link-dir");
    symlinkSync(realDir, linkDir);
    const symDirLoaded = loadConfigFile(`${linkDir}/`);
    expect(symDirLoaded.keys).toEqual([]);
    expect(symDirLoaded.warnings.some((w) => w.includes("symlink"))).toBe(true);

    // Group/world-writable configDir (0775 / 0777)
    for (const badDirMode of [0o775, 0o777]) {
      const openDir = makeTempDir();
      writeFileSync(
        join(openDir, "config.json"),
        JSON.stringify({ api_keys: ["a0t_open_dir_secret"] }),
        { mode: 0o600 },
      );
      chmodSync(openDir, badDirMode);
      const openDirLoaded = loadConfigFile(openDir);
      expect(openDirLoaded.keys).toEqual([]);
      expect(openDirLoaded.warnings.some((w) => w.includes("chmod 700"))).toBe(true);
    }

    // Foreign-owned configDir
    const foreignDir = makeTempDir();
    writeFileSync(join(foreignDir, "config.json"), JSON.stringify({ api_keys: ["a0t_foreign"] }), {
      mode: 0o600,
    });
    const currentUid = typeof process.geteuid === "function" ? process.geteuid() : 1000;
    vi.spyOn(process, "geteuid").mockReturnValue(currentUid + 1);
    const foreignLoaded = loadConfigFile(foreignDir);
    expect(foreignLoaded.keys).toEqual([]);
    expect(foreignLoaded.warnings.some((w) => w.includes("owned by the current user"))).toBe(true);
  });

  it("validates file and directory stat invariants including ownership and special mode bits", () => {
    expect(
      validateConfigFileStat({ isFile: () => false, uid: 1000, mode: 0o100600, size: 128 }, 1000),
    ).toContain("regular file");
    expect(
      validateConfigFileStat({ isFile: () => true, uid: 0, mode: 0o100600, size: 128 }, 1000),
    ).toContain("owned by the current user");
    expect(
      validateConfigFileStat({ isFile: () => true, uid: 1000, mode: 0o104600, size: 128 }, 1000),
    ).toContain("chmod 600");
    expect(
      validateConfigFileStat({ isFile: () => true, uid: 1000, mode: 0o102600, size: 128 }, 1000),
    ).toContain("chmod 600");
    expect(
      validateConfigFileStat({ isFile: () => true, uid: 1000, mode: 0o100644, size: 128 }, 1000),
    ).toContain("chmod 600");
    expect(
      validateConfigFileStat({ isFile: () => true, uid: 1000, mode: 0o100600, size: 70_000 }, 1000),
    ).toContain("maximum allowed size");
    expect(
      validateConfigFileStat({ isFile: () => true, uid: 1000, mode: 0o100600, size: 128 }, 1000),
    ).toBeNull();

    expect(
      validateConfigDirStat(
        { isSymbolicLink: () => true, isDirectory: () => false, uid: 1000, mode: 0o0700 },
        1000,
      ),
    ).toContain("symlink");
    expect(
      validateConfigDirStat(
        { isSymbolicLink: () => false, isDirectory: () => false, uid: 1000, mode: 0o100700 },
        1000,
      ),
    ).toContain("not a directory");
    expect(
      validateConfigDirStat(
        { isSymbolicLink: () => false, isDirectory: () => true, uid: 0, mode: 0o040700 },
        1000,
      ),
    ).toContain("owned by the current user");
    expect(
      validateConfigDirStat(
        { isSymbolicLink: () => false, isDirectory: () => true, uid: 1000, mode: 0o040775 },
        1000,
      ),
    ).toContain("chmod 700");
    expect(
      validateConfigDirStat(
        { isSymbolicLink: () => false, isDirectory: () => true, uid: 1000, mode: 0o040700 },
        1000,
      ),
    ).toBeNull();
  });

  it("ensureConfigFile repairs owned open-read files safely and rejects unsafe directories or files", () => {
    // Repairs owned 0644 -> 0600 without overwriting contents
    const repairRwDir = makeTempDir();
    const rwPath = join(repairRwDir, "config.json");
    const rwContent = '{"wallet_address":"0x1111111111111111111111111111111111111111"}\n';
    writeFileSync(rwPath, rwContent, { mode: 0o600 });
    chmodSync(rwPath, 0o644);
    expect(ensureConfigFile(repairRwDir)).toBe(rwPath);
    expect(statSync(rwPath).mode & 0o777).toBe(0o600);
    expect(readFileSync(rwPath, "utf8")).toBe(rwContent);

    // Repairs owned 0444 -> 0400 without overwriting contents
    const repairRoDir = makeTempDir();
    const roPath = join(repairRoDir, "config.json");
    const roContent = '{"api_keys":["a0t_ro_secret"]}\n';
    writeFileSync(roPath, roContent, { mode: 0o600 });
    chmodSync(roPath, 0o444);
    expect(ensureConfigFile(repairRoDir)).toBe(roPath);
    expect(statSync(roPath).mode & 0o777).toBe(0o400);
    chmodSync(roPath, 0o600);
    expect(readFileSync(roPath, "utf8")).toBe(roContent);

    // Rejects group-writable (0664) and world-writable (0666) config.json
    for (const writableMode of [0o664, 0o666]) {
      const badFileDir = makeTempDir();
      const badFilePath = join(badFileDir, "config.json");
      writeFileSync(badFilePath, "{}\n", { mode: 0o600 });
      chmodSync(badFilePath, writableMode);
      expect(() => ensureConfigFile(badFileDir)).toThrow(/chmod 600/);
    }

    // Rejects symlinked config.json and directory at config.json
    const symFileDir = makeTempDir();
    const realFile = join(symFileDir, "real.json");
    writeFileSync(realFile, "{}\n", { mode: 0o600 });
    symlinkSync(realFile, join(symFileDir, "config.json"));
    expect(() => ensureConfigFile(symFileDir)).toThrow(/symlink/);

    const dirAtFile = makeTempDir();
    mkdirSync(join(dirAtFile, "config.json"), { mode: 0o700 });
    expect(() => ensureConfigFile(dirAtFile)).toThrow(/regular file/);

    // Rejects symlinked and group-writable configDir
    const symParent = makeTempDir();
    const realTargetDir = join(symParent, "real-config");
    mkdirSync(realTargetDir, { mode: 0o700 });
    const symDir = join(symParent, "sym-config");
    symlinkSync(realTargetDir, symDir);
    expect(() => ensureConfigFile(symDir)).toThrow(/symlink/);

    const openConfigDir = makeTempDir();
    chmodSync(openConfigDir, 0o775);
    expect(() => ensureConfigFile(openConfigDir)).toThrow(/chmod 700/);

    // Rejects foreign-owned configDir and foreign-owned config.json
    const foreignDir = makeTempDir();
    const foreignFile = join(foreignDir, "config.json");
    writeFileSync(foreignFile, "{}\n", { mode: 0o600 });
    const uid = typeof process.geteuid === "function" ? process.geteuid() : 1000;
    vi.spyOn(process, "geteuid").mockReturnValue(uid + 1);
    expect(() => ensureConfigFile(foreignDir)).toThrow(/owned by the current user/);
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

  it("refuses to use keys or wallet from open-permission config.json while keeping public global pool active", async () => {
    const dir = makeTempDir();
    const configFile = join(dir, "config.json");
    writeFileSync(
      configFile,
      JSON.stringify({
        wallet_address: "0xC0FFEE1234567890abcdef1234567890abcd0042",
        api_keys: ["a0t_must_never_be_sent_when_0644"],
      }),
      { mode: 0o600 },
    );
    chmodSync(configFile, 0o644);

    const calledUrls: string[] = [];
    const requester: HttpRequester = async (url) => {
      calledUrls.push(url);
      if (url.endsWith("/get-api-dashboard-public")) {
        return {
          quota: {
            realMultiplier: 1.1,
            globalBaseQuota: 1200,
            globalUsedQuota: 300,
            globalRemainingQuota: 900,
            epochPhase: 0.25,
          },
          globalStake: 2500000,
          usage: { epoch: 1, requests: 100, tokens_input: 1000, tokens_output: 500 },
        };
      }
      if (url.endsWith("/a0t-leaderboard")) {
        return {
          entries: [],
          totals: { wallets: 1, stake: 100, score: 100, avgLockSeconds: 3600 },
        };
      }
      throw new Error(`Unexpected call to ${url}`);
    };

    const snap = await collectSnapshot({
      configDir: dir,
      requester,
    });

    expect(calledUrls).not.toContain("https://api.agent-zero.ai/v1/api-key/status");
    expect(calledUrls).not.toContain("https://api.agent-zero.ai/get-public-wallet-info");
    expect(snap.ok).toBe(true);
    expect(snap.keys).toEqual([]);
    expect(snap.wallet).toBeNull();
    expect(snap.warnings[0]).toContain("chmod 600");
  });
});
