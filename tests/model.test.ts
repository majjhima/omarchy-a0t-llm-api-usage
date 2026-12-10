import { describe, expect, it } from "vitest";
import {
  type ApiKeyEntry,
  buildPreviewSnapshot,
  buildTooltipText,
  computeGlobalQuota,
  computeKeyQuota,
  computeResetInfo,
  defaultPluginConfig,
  evaluateSeverity,
  formatBarLabel,
  formatCompact,
  formatDuration,
  formatKeyCapSummary,
  formatMoney,
  normalizePluginConfig,
  normalizeSnapshot,
  normalizeWalletAddress,
  rankTierFor,
  sanitizePlainText,
  selectActiveKey,
  shortWallet,
} from "../src/model.mjs";

const samplePrimaryKey: ApiKeyEntry = {
  id: "primary",
  label: "Primary",
  ok: true,
  enabled: true,
  status: "active",
  spent: 0.17242025,
  effectiveRemaining: 2.63371411,
  dailyUsdCap: null,
  percentageCap: null,
  limitingState: "wallet-quota",
  resetAt: "2026-12-10T00:00:00.000Z",
  error: "",
};

const sampleAltKey: ApiKeyEntry = {
  id: "alt-1",
  label: "Alt 1",
  ok: true,
  enabled: true,
  status: "active",
  spent: 0,
  effectiveRemaining: 0.01,
  dailyUsdCap: 0.01,
  percentageCap: 1,
  limitingState: "combined",
  resetAt: "2026-12-10T00:00:00.000Z",
  error: "",
};

describe("sanitizePlainText", () => {
  it("neutralizes HTML/QML markup tags and strips control characters", () => {
    const hostile = '<img src="https://evil.invalid/p.png"><b>hi</b>\u0000\u0007\nworld';
    const safe = sanitizePlainText(hostile);
    expect(safe).not.toContain("<");
    expect(safe).not.toContain(">");
    expect(safe).not.toContain("\u0000");
    expect(safe).toContain("hi");
    expect(safe).toContain("world");
  });

  it("bounds excessively long strings", () => {
    const out = sanitizePlainText("a".repeat(500), 64);
    expect(out.length).toBeLessThanOrEqual(64);
  });
});

describe("wallet & formatting helpers", () => {
  it("validates 0x wallet addresses and formats short wallet like dashboard", () => {
    const addr = "0xC0FFEE1234567890abcdef1234567890abcd0042";
    expect(normalizeWalletAddress(`  ${addr}  `)).toBe(addr);
    expect(normalizeWalletAddress("0x1234")).toBe("");
    expect(shortWallet(addr)).toBe("0xC0FFE...d0042");
  });

  it("formats money, compact numbers, and durations", () => {
    expect(formatMoney(2.6337)).toBe("$2.63");
    expect(formatMoney(0.01)).toBe("$0.01");
    expect(formatMoney(766.2, true)).toBe("$766");
    expect(formatCompact(82)).toBe("82");
    expect(formatCompact(37020)).toBe("37.02k");
    expect(formatCompact(814000000)).toBe("814M");
    expect(formatCompact(2602720)).toBe("2.60M");
    expect(formatDuration(157706351)).toBe("1826d");
    expect(formatDuration(7200 + 1800)).toBe("2h 30m");
    expect(formatDuration(900)).toBe("15m");
  });

  it("maps official A0T leaderboard rank bands", () => {
    expect(rankTierFor(1)).toBe("Supreme Commander");
    expect(rankTierFor(2)).toBe("Grand Marshal");
    expect(rankTierFor(3)).toBe("Elite Vanguard");
    expect(rankTierFor(5)).toBe("High Command");
    expect(rankTierFor(10)).toBe("Strike Leaders");
    expect(rankTierFor(20)).toBe("Field Captains");
    expect(rankTierFor(42)).toBe("Battle Cadets");
    expect(rankTierFor(100)).toBe("Signal Recruits");
  });
});

describe("quota math, countdown, and multi-key selection", () => {
  it("computes key used and remaining percentages accurately", () => {
    const q = computeKeyQuota(samplePrimaryKey);
    expect(q.total).toBeCloseTo(2.80613436, 4);
    expect(q.usedPercent).toBeCloseTo(6.14, 1);
    expect(q.remainingPercent).toBeCloseTo(93.86, 1);
  });

  it("handles zero total safely", () => {
    const q = computeKeyQuota({ ...sampleAltKey, spent: 0, effectiveRemaining: 0 });
    expect(q.usedPercent).toBe(0);
    expect(q.remainingPercent).toBe(0);
  });

  it("computes global quota percentages", () => {
    const g = computeGlobalQuota({
      realMultiplier: 1.08,
      inflationMultiplier: 1.08,
      deflationMultiplier: 1,
      globalBaseQuota: 1201,
      globalUsedQuota: 435,
      globalRemainingQuota: 766,
      globalStake: 2600000,
      epochPhase: 0.21,
      epoch: 20796,
      requests: 37020,
      tokensInput: 814000000,
      tokensOutput: 18480000,
    });
    expect(Math.round(g.remainingPercent)).toBe(64);
    expect(Math.round(g.usedPercent)).toBe(36);
  });

  it("extrapolates reset countdown from resetAt ISO timestamp or epochPhase", () => {
    const now = Date.parse("2026-12-09T18:00:00.000Z");
    const fromIso = computeResetInfo("2026-12-10T00:00:00.000Z", 0.5, now, now);
    expect(fromIso.minutesRemaining).toBe(360);
    expect(fromIso.countdownText).toBe("6h");

    const fromPhase = computeResetInfo("", 0.5, now - 60 * 60 * 1000, now);
    expect(fromPhase.minutesRemaining).toBe(660);
    expect(fromPhase.countdownText).toBe("11h");
    expect(Math.round(fromPhase.cyclePercent)).toBe(54);
  });

  it("selects configured keys by id with fallback to first key", () => {
    const keys = [samplePrimaryKey, sampleAltKey];
    expect(selectActiveKey(keys, "")?.id).toBe("primary");
    expect(selectActiveKey(keys, "alt-1")?.id).toBe("alt-1");
    expect(selectActiveKey(keys, "missing")?.id).toBe("primary");
  });

  it("normalizes and clamps plugin config options from config.json", () => {
    expect(defaultPluginConfig()).toEqual({
      showKeyBalance: true,
      showBarBalance: false,
      showBarPercent: false,
      showBarMultiplier: false,
      refreshIntervalSec: 300,
      autoRefresh: true,
      warnPercent: 25,
      urgentPercent: 10,
    });

    expect(
      normalizePluginConfig({
        show_bar_balance: true,
        show_bar_multiplier: true,
        refresh_interval_sec: 10,
        warn_percent: 20,
        urgent_percent: 35,
      }),
    ).toMatchObject({
      showBarBalance: true,
      showBarPercent: false,
      showBarMultiplier: true,
      refreshIntervalSec: 60,
      warnPercent: 20,
      urgentPercent: 20,
    });
  });

  it("describes key cap metadata clearly", () => {
    expect(formatKeyCapSummary(samplePrimaryKey)).toBe("Wallet quota");
    expect(formatKeyCapSummary(sampleAltKey)).toBe("Cap $0.01 · 1%");
    expect(formatKeyCapSummary({ ...sampleAltKey, dailyUsdCap: null, percentageCap: 50 })).toBe(
      "Cap 50%",
    );
  });
});

describe("bar readout options & severity", () => {
  it("returns empty bar label by default (icon-only bar) when all metric flags are false", () => {
    const snap = buildPreviewSnapshot("key", Date.parse("2026-12-09T18:00:00.000Z"));
    expect(
      formatBarLabel(snap, {
        showBarBalance: false,
        showBarPercent: false,
        showBarMultiplier: false,
        selectedKeyId: "primary",
        showKeyBalance: true,
      }),
    ).toBe("");
  });

  it("formats enabled bar metrics in exact order: dollar remaining, percent used, multiplier", () => {
    const snap = buildPreviewSnapshot("key", Date.parse("2026-12-09T18:00:00.000Z"));
    expect(
      formatBarLabel(snap, {
        showBarBalance: true,
        showBarPercent: true,
        showBarMultiplier: true,
        selectedKeyId: "primary",
        showKeyBalance: true,
      }),
    ).toBe("$2.63 6% 1.08x");

    expect(
      formatBarLabel(snap, {
        showBarBalance: true,
        showBarPercent: false,
        showBarMultiplier: true,
        selectedKeyId: "primary",
        showKeyBalance: true,
      }),
    ).toBe("$2.63 1.08x");

    expect(
      formatBarLabel(snap, {
        showBarBalance: false,
        showBarPercent: true,
        showBarMultiplier: false,
        selectedKeyId: "alt-1",
        showKeyBalance: true,
      }),
    ).toBe("0%");

    expect(
      formatBarLabel(snap, {
        showBarBalance: true,
        showBarPercent: true,
        showBarMultiplier: true,
        selectedKeyId: "",
        showKeyBalance: false,
      }),
    ).toBe("$766 36% 1.08x");
  });

  it("evaluates ok, warn, urgent, and disabled key states", () => {
    const snap = buildPreviewSnapshot("key");
    expect(
      evaluateSeverity(snap, {
        selectedKeyId: "primary",
        showKeyBalance: true,
        warnPercent: 25,
        urgentPercent: 10,
      }),
    ).toBe("ok");

    const urgentSnap = buildPreviewSnapshot("urgent");
    expect(
      evaluateSeverity(urgentSnap, {
        selectedKeyId: "primary",
        showKeyBalance: true,
        warnPercent: 25,
        urgentPercent: 10,
      }),
    ).toBe("urgent");

    const disabledSnap = {
      ...snap,
      keys: [{ ...samplePrimaryKey, enabled: false, status: "disabled" }],
    };
    expect(
      evaluateSeverity(disabledSnap, {
        selectedKeyId: "primary",
        showKeyBalance: true,
        warnPercent: 25,
        urgentPercent: 10,
      }),
    ).toBe("urgent");
  });

  it("normalizes untrusted snapshots and produces sanitized tooltips", () => {
    const raw = {
      schemaVersion: 1,
      ok: true,
      fetchedAtMs: Date.parse("2026-12-09T18:00:00.000Z"),
      apiHost: "api.agent-zero.ai",
      error: "",
      warnings: ["<b>warn</b>"],
      global: {
        realMultiplier: 1.08,
        globalBaseQuota: 1201,
        globalUsedQuota: 435,
        globalRemainingQuota: 766,
        globalStake: 2600000,
        epochPhase: 0.21,
        epoch: 20796,
        requests: 37020,
        tokensInput: 814000000,
        tokensOutput: 18480000,
      },
      keys: [
        {
          ...samplePrimaryKey,
          label: '<img src="x">Primary',
        },
      ],
      wallet: null,
      leaderboard: null,
    };
    const normalized = normalizeSnapshot(raw);
    expect(normalized.keys[0]?.label).not.toContain("<");
    const tip = buildTooltipText(normalized, {
      selectedKeyId: "primary",
      showKeyBalance: true,
      nowMs: Date.parse("2026-12-09T18:00:00.000Z"),
    });
    expect(tip).not.toContain("<");
    expect(tip).toContain("$2.63");
    expect(tip).toContain("1.08x");
  });
});
