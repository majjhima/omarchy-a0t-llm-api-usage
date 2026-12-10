.pragma library
// Generated from src/model.mts via pnpm build — do not edit directly.
const WALLET_RE = /^0x[0-9a-fA-F]{40}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const RANK_BANDS = [
    { min: 1, max: 1, title: "Supreme Commander" },
    { min: 2, max: 2, title: "Grand Marshal" },
    { min: 3, max: 3, title: "Elite Vanguard" },
    { min: 4, max: 5, title: "High Command" },
    { min: 6, max: 10, title: "Strike Leaders" },
    { min: 11, max: 20, title: "Field Captains" },
    { min: 21, max: 50, title: "Battle Cadets" },
    { min: 51, max: 100, title: "Signal Recruits" },
];
function finiteNum(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}
function nullableFiniteNum(value) {
    if (value === null || value === undefined || value === "")
        return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}
function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}
function asRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value)
        ? value
        : null;
}
function sanitizePlainText(value, maxLen = 200) {
    const limit = Math.max(1, Math.floor(finiteNum(maxLen, 200)));
    let text = String(value !== null && value !== void 0 ? value : "");
    text = text.replace(/<[^>]*>/g, " ");
    text = text.replace(/[<>]/g, "");
    // Strip ASCII control characters (keep spaces/newlines converted to single space)
    let cleaned = "";
    for (let i = 0; i < text.length; i += 1) {
        const code = text.charCodeAt(i);
        if (code === 10 || code === 13 || code === 9) {
            cleaned += " ";
        }
        else if (code >= 32 && code !== 127) {
            cleaned += text.charAt(i);
        }
    }
    cleaned = cleaned.replace(/\s+/g, " ").trim();
    if (cleaned.length > limit) {
        return `${cleaned.slice(0, Math.max(1, limit - 1))}…`;
    }
    return cleaned;
}
function normalizeWalletAddress(value) {
    const trimmed = String(value !== null && value !== void 0 ? value : "").trim();
    return WALLET_RE.test(trimmed) ? trimmed : "";
}
function shortWallet(address) {
    const valid = normalizeWalletAddress(address);
    if (!valid)
        return sanitizePlainText(address, 24);
    return `${valid.slice(0, 7)}...${valid.slice(-5)}`;
}
function formatMoney(value, compact = false) {
    const n = Math.max(0, finiteNum(value, 0));
    if (compact && n >= 100) {
        return `$${Math.round(n)}`;
    }
    return `$${n.toFixed(2)}`;
}
function formatCompact(value) {
    const n = finiteNum(value, 0);
    const abs = Math.abs(n);
    if (abs >= 1000000) {
        const scaled = n / 1000000;
        return `${abs >= 100000000 ? Math.round(scaled) : scaled.toFixed(2)}M`;
    }
    if (abs >= 1000) {
        const scaled = n / 1000;
        return `${abs >= 100000 ? Math.round(scaled) : scaled.toFixed(2)}k`;
    }
    return `${Math.round(n)}`;
}
function formatA0T(value) {
    const n = Math.max(0, finiteNum(value, 0));
    if (n >= 1000)
        return `${Math.round(n).toLocaleString("en-US")} A0T`;
    if (n >= 10)
        return `${n.toFixed(2)} A0T`;
    return `${n.toFixed(6).replace(/0+$/, "").replace(/\.$/, "") || "0"} A0T`;
}
function formatEth(value) {
    const n = Math.max(0, finiteNum(value, 0));
    if (n === 0)
        return "0 ETH";
    return `${n.toFixed(6)} ETH`;
}
function formatDuration(seconds) {
    const safe = Math.max(0, finiteNum(seconds, 0));
    const days = Math.ceil(safe / 86400);
    if (safe >= 86400) {
        return `${days}d`;
    }
    const hours = Math.floor(safe / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    if (hours > 0 && minutes > 0)
        return `${hours}h ${minutes}m`;
    if (hours > 0)
        return `${hours}h`;
    return `${Math.max(1, minutes)}m`;
}
function rankTierFor(rank) {
    const r = Math.floor(finiteNum(rank, 0));
    if (r <= 0)
        return "";
    for (let i = 0; i < RANK_BANDS.length; i += 1) {
        const band = RANK_BANDS[i];
        if (band && r >= band.min && r <= band.max) {
            return band.title;
        }
    }
    return "Staker";
}
function defaultPluginConfig() {
    return {
        showKeyBalance: true,
        showBarBalance: false,
        showBarPercent: false,
        showBarMultiplier: false,
        refreshIntervalSec: 300,
        autoRefresh: true,
        warnPercent: 25,
        urgentPercent: 10,
    };
}
function readBool(value, fallback) {
    if (typeof value === "boolean")
        return value;
    if (typeof value === "string")
        return !/^(false|0|no|off)$/i.test(value.trim());
    return fallback;
}
function normalizePluginConfig(raw) {
    var _a, _b, _c, _d, _e, _f, _g, _h;
    const rec = asRecord(raw);
    if (!rec)
        return defaultPluginConfig();
    const warnPercent = clamp(Math.floor(finiteNum((_a = rec.warnPercent) !== null && _a !== void 0 ? _a : rec.warn_percent, 25)), 5, 60);
    const urgentPercent = Math.min(warnPercent, clamp(Math.floor(finiteNum((_b = rec.urgentPercent) !== null && _b !== void 0 ? _b : rec.urgent_percent, 10)), 1, 40));
    return {
        showKeyBalance: readBool((_c = rec.showKeyBalance) !== null && _c !== void 0 ? _c : rec.show_key_balance, true),
        showBarBalance: readBool((_d = rec.showBarBalance) !== null && _d !== void 0 ? _d : rec.show_bar_balance, false),
        showBarPercent: readBool((_e = rec.showBarPercent) !== null && _e !== void 0 ? _e : rec.show_bar_percent, false),
        showBarMultiplier: readBool((_f = rec.showBarMultiplier) !== null && _f !== void 0 ? _f : rec.show_bar_multiplier, false),
        refreshIntervalSec: clamp(Math.floor(finiteNum((_g = rec.refreshIntervalSec) !== null && _g !== void 0 ? _g : rec.refresh_interval_sec, 300)), 60, 3600),
        autoRefresh: readBool((_h = rec.autoRefresh) !== null && _h !== void 0 ? _h : rec.auto_refresh, true),
        warnPercent,
        urgentPercent,
    };
}
function selectActiveKey(keys, selectedKeyId) {
    var _a;
    if (!Array.isArray(keys) || keys.length === 0)
        return null;
    const wanted = String(selectedKeyId !== null && selectedKeyId !== void 0 ? selectedKeyId : "").trim();
    if (wanted) {
        for (let i = 0; i < keys.length; i += 1) {
            const k = keys[i];
            if (k && k.id === wanted)
                return k;
        }
    }
    return (_a = keys[0]) !== null && _a !== void 0 ? _a : null;
}
function computeKeyQuota(key) {
    const remaining = Math.max(0, finiteNum(key.effectiveRemaining, 0));
    const spent = Math.max(0, finiteNum(key.spent, 0));
    const total = remaining + spent;
    if (total <= 0) {
        return { remaining, spent, total: 0, usedPercent: 0, remainingPercent: 0 };
    }
    const usedPercent = clamp((spent / total) * 100, 0, 100);
    const remainingPercent = clamp((remaining / total) * 100, 0, 100);
    return { remaining, spent, total, usedPercent, remainingPercent };
}
function computeGlobalQuota(global) {
    const base = Math.max(0, finiteNum(global.globalBaseQuota, 0));
    const remaining = Math.max(0, finiteNum(global.globalRemainingQuota, 0));
    const used = Math.max(0, finiteNum(global.globalUsedQuota, Math.max(0, base - remaining)));
    const total = base > 0 ? base : remaining + used;
    if (total <= 0) {
        return { remaining, spent: used, total: 0, usedPercent: 0, remainingPercent: 0 };
    }
    const usedPercent = clamp((used / total) * 100, 0, 100);
    const remainingPercent = clamp((remaining / total) * 100, 0, 100);
    return { remaining, spent: used, total, usedPercent, remainingPercent };
}
function computeResetInfo(resetAt, epochPhase, fetchedAtMs, nowMs) {
    const elapsedMs = Math.max(0, finiteNum(nowMs, 0) - finiteNum(fetchedAtMs, 0));
    const extrapolatedPhase = clamp(finiteNum(epochPhase, 0) + elapsedMs / DAY_MS, 0, 1);
    const cyclePercent = clamp(extrapolatedPhase * 100, 0, 100);
    let minutesRemaining;
    const parsedReset = resetAt ? Date.parse(resetAt) : Number.NaN;
    if (Number.isFinite(parsedReset)) {
        minutesRemaining = Math.max(0, Math.round((parsedReset - finiteNum(nowMs, 0)) / 60000));
    }
    else {
        minutesRemaining = Math.max(0, Math.round((1 - extrapolatedPhase) * 24 * 60));
    }
    let countdownText = "soon";
    if (minutesRemaining > 0) {
        const h = Math.floor(minutesRemaining / 60);
        const m = minutesRemaining % 60;
        if (h > 0 && m > 0)
            countdownText = `${h}h ${m}m`;
        else if (h > 0)
            countdownText = `${h}h`;
        else
            countdownText = `${m}m`;
    }
    return { minutesRemaining, cyclePercent, countdownText };
}
function formatKeyCapSummary(key) {
    const parts = [];
    if (key.dailyUsdCap !== null && key.dailyUsdCap > 0) {
        parts.push(formatMoney(key.dailyUsdCap));
    }
    if (key.percentageCap !== null && key.percentageCap > 0) {
        parts.push(`${Math.round(key.percentageCap)}%`);
    }
    if (parts.length > 0) {
        return `Cap ${parts.join(" · ")}`;
    }
    if (key.limitingState === "wallet-quota") {
        return "Wallet quota";
    }
    return sanitizePlainText(key.limitingState || "Active", 32);
}
function formatBarLabel(snapshot, options) {
    const wantBalance = Boolean(options.showBarBalance);
    const wantPercent = Boolean(options.showBarPercent);
    const wantMultiplier = Boolean(options.showBarMultiplier);
    if (!wantBalance && !wantPercent && !wantMultiplier) {
        return "";
    }
    if (options.loading && !snapshot.global && snapshot.keys.length === 0) {
        return "...";
    }
    const activeKey = options.showKeyBalance
        ? selectActiveKey(snapshot.keys, options.selectedKeyId)
        : null;
    const multiplier = snapshot.global ? snapshot.global.realMultiplier : 0;
    const multStr = multiplier > 0 ? `${multiplier.toFixed(2)}x` : "--";
    let moneyStr = "--";
    let usedPctStr = "--";
    if (activeKey === null || activeKey === void 0 ? void 0 : activeKey.ok) {
        const q = computeKeyQuota(activeKey);
        moneyStr = formatMoney(q.remaining, false);
        usedPctStr = `${Math.round(q.usedPercent)}%`;
    }
    else if (activeKey && !activeKey.ok) {
        moneyStr = "ERR";
        usedPctStr = "--";
    }
    else if (snapshot.global) {
        const g = computeGlobalQuota(snapshot.global);
        moneyStr = formatMoney(g.remaining, true);
        usedPctStr = `${Math.round(g.usedPercent)}%`;
    }
    else {
        return "A0T!";
    }
    const parts = [];
    if (wantBalance)
        parts.push(moneyStr);
    if (wantPercent)
        parts.push(usedPctStr);
    if (wantMultiplier)
        parts.push(multStr);
    return parts.join(" ");
}
function evaluateSeverity(snapshot, options) {
    if (!snapshot.ok && !snapshot.global && snapshot.keys.length === 0) {
        return "error";
    }
    const activeKey = options.showKeyBalance
        ? selectActiveKey(snapshot.keys, options.selectedKeyId)
        : null;
    let remainingPercent = 100;
    if (activeKey) {
        if (!activeKey.ok)
            return "error";
        const status = activeKey.status.toLowerCase();
        if (!activeKey.enabled || (status !== "" && status !== "active")) {
            return "urgent";
        }
        remainingPercent = computeKeyQuota(activeKey).remainingPercent;
    }
    else if (snapshot.global) {
        remainingPercent = computeGlobalQuota(snapshot.global).remainingPercent;
    }
    else {
        return "error";
    }
    const urgent = clamp(finiteNum(options.urgentPercent, 10), 0, 100);
    const warn = Math.max(urgent, clamp(finiteNum(options.warnPercent, 25), 0, 100));
    if (remainingPercent <= urgent)
        return "urgent";
    if (remainingPercent <= warn)
        return "warn";
    return "ok";
}
function buildTooltipText(snapshot, options) {
    const parts = [];
    const activeKey = options.showKeyBalance
        ? selectActiveKey(snapshot.keys, options.selectedKeyId)
        : null;
    if (activeKey === null || activeKey === void 0 ? void 0 : activeKey.ok) {
        const q = computeKeyQuota(activeKey);
        parts.push(`A0T (${sanitizePlainText(activeKey.label, 24)}): ${formatMoney(q.remaining)} left · ${Math.round(q.usedPercent)}% used`);
    }
    else if (activeKey && !activeKey.ok) {
        parts.push(`A0T (${sanitizePlainText(activeKey.label, 24)}): ${sanitizePlainText(activeKey.error || "Key unavailable", 60)}`);
    }
    else if (snapshot.global) {
        const g = computeGlobalQuota(snapshot.global);
        parts.push(`A0T Global: ${formatMoney(g.remaining, true)} / ${formatMoney(g.total, true)} · ${Math.round(g.usedPercent)}% used`);
    }
    else {
        parts.push(`A0T: ${sanitizePlainText(snapshot.error || "Unavailable", 80)}`);
    }
    if (snapshot.global) {
        const reset = computeResetInfo((activeKey === null || activeKey === void 0 ? void 0 : activeKey.ok) ? activeKey.resetAt : "", snapshot.global.epochPhase, snapshot.fetchedAtMs, options.nowMs);
        parts.push(`${snapshot.global.realMultiplier.toFixed(2)}x · Reset ${reset.countdownText}`);
    }
    if (snapshot.wallet) {
        const rankStr = snapshot.leaderboard && snapshot.leaderboard.userRank !== null
            ? `Rank #${snapshot.leaderboard.userRank}`
            : snapshot.leaderboard && snapshot.leaderboard.totals.wallets > 0
                ? `Rank >#100/${snapshot.leaderboard.totals.wallets}`
                : "";
        const stakePart = `Score ${formatCompact(snapshot.wallet.stakeScore)}`;
        parts.push(rankStr ? `${rankStr} · ${stakePart}` : stakePart);
    }
    return sanitizePlainText(parts.join(" | "), 240);
}
function emptySnapshot() {
    return {
        schemaVersion: 1,
        ok: false,
        fetchedAtMs: 0,
        apiHost: "",
        error: "",
        warnings: [],
        config: defaultPluginConfig(),
        global: null,
        keys: [],
        wallet: null,
        leaderboard: null,
    };
}
function normalizeSnapshot(raw) {
    const obj = asRecord(raw);
    if (!obj) {
        return Object.assign(Object.assign({}, emptySnapshot()), { error: "Invalid snapshot payload" });
    }
    const globalRaw = asRecord(obj.global);
    const global = globalRaw
        ? {
            realMultiplier: Math.max(0, finiteNum(globalRaw.realMultiplier, 0)),
            inflationMultiplier: Math.max(0, finiteNum(globalRaw.inflationMultiplier, 0)),
            deflationMultiplier: Math.max(0, finiteNum(globalRaw.deflationMultiplier, 0)),
            globalBaseQuota: Math.max(0, finiteNum(globalRaw.globalBaseQuota, 0)),
            globalUsedQuota: Math.max(0, finiteNum(globalRaw.globalUsedQuota, 0)),
            globalRemainingQuota: Math.max(0, finiteNum(globalRaw.globalRemainingQuota, 0)),
            globalStake: Math.max(0, finiteNum(globalRaw.globalStake, 0)),
            epochPhase: clamp(finiteNum(globalRaw.epochPhase, 0), 0, 1),
            epoch: Math.max(0, Math.floor(finiteNum(globalRaw.epoch, 0))),
            requests: Math.max(0, Math.floor(finiteNum(globalRaw.requests, 0))),
            tokensInput: Math.max(0, Math.floor(finiteNum(globalRaw.tokensInput, 0))),
            tokensOutput: Math.max(0, Math.floor(finiteNum(globalRaw.tokensOutput, 0))),
        }
        : null;
    const keysRaw = Array.isArray(obj.keys) ? obj.keys.slice(0, 12) : [];
    const keys = [];
    for (let i = 0; i < keysRaw.length; i += 1) {
        const k = asRecord(keysRaw[i]);
        if (!k)
            continue;
        const id = sanitizePlainText(k.id || `key-${i + 1}`, 32);
        keys.push({
            id,
            label: sanitizePlainText(k.label || id, 40),
            ok: Boolean(k.ok),
            enabled: Boolean(k.enabled),
            status: sanitizePlainText(k.status || "", 24),
            spent: Math.max(0, finiteNum(k.spent, 0)),
            effectiveRemaining: Math.max(0, finiteNum(k.effectiveRemaining, 0)),
            dailyUsdCap: nullableFiniteNum(k.dailyUsdCap),
            percentageCap: nullableFiniteNum(k.percentageCap),
            limitingState: sanitizePlainText(k.limitingState || "", 32),
            resetAt: sanitizePlainText(k.resetAt || "", 40),
            error: sanitizePlainText(k.error || "", 120),
        });
    }
    const walletRaw = asRecord(obj.wallet);
    const walletAddr = walletRaw ? normalizeWalletAddress(walletRaw.address) : "";
    const wallet = walletRaw && walletAddr
        ? {
            address: walletAddr,
            balanceA0T: Math.max(0, finiteNum(walletRaw.balanceA0T, 0)),
            balanceEth: Math.max(0, finiteNum(walletRaw.balanceEth, 0)),
            stakeSum: Math.max(0, finiteNum(walletRaw.stakeSum, 0)),
            stakeScore: Math.max(0, finiteNum(walletRaw.stakeScore, 0)),
        }
        : null;
    const lbRaw = asRecord(obj.leaderboard);
    let leaderboard = null;
    if (lbRaw) {
        const entriesRaw = Array.isArray(lbRaw.entries) ? lbRaw.entries.slice(0, 100) : [];
        const entries = [];
        for (let i = 0; i < entriesRaw.length; i += 1) {
            const e = asRecord(entriesRaw[i]);
            if (!e)
                continue;
            const rank = Math.max(1, Math.floor(finiteNum(e.rank, i + 1)));
            entries.push({
                rank,
                address: normalizeWalletAddress(e.address),
                nickname: sanitizePlainText(e.nickname || "", 32),
                totalStake: Math.max(0, finiteNum(e.totalStake, 0)),
                totalScore: Math.max(0, finiteNum(e.totalScore, 0)),
                avgLockSeconds: Math.max(0, finiteNum(e.avgLockSeconds, 0)),
                tierTitle: sanitizePlainText(e.tierTitle || rankTierFor(rank), 32),
            });
        }
        const totalsRaw = asRecord(lbRaw.totals);
        const userRankVal = nullableFiniteNum(lbRaw.userRank);
        const userRank = userRankVal !== null && userRankVal >= 1 ? Math.floor(userRankVal) : null;
        leaderboard = {
            entries,
            totals: {
                wallets: Math.max(0, Math.floor(finiteNum(totalsRaw === null || totalsRaw === void 0 ? void 0 : totalsRaw.wallets, entries.length))),
                stake: Math.max(0, finiteNum(totalsRaw === null || totalsRaw === void 0 ? void 0 : totalsRaw.stake, 0)),
                score: Math.max(0, finiteNum(totalsRaw === null || totalsRaw === void 0 ? void 0 : totalsRaw.score, 0)),
                avgLockSeconds: Math.max(0, finiteNum(totalsRaw === null || totalsRaw === void 0 ? void 0 : totalsRaw.avgLockSeconds, 0)),
            },
            userRank,
            userTierTitle: userRank !== null
                ? sanitizePlainText(lbRaw.userTierTitle || rankTierFor(userRank), 32)
                : "",
            userInTop100: userRank !== null,
        };
    }
    const warningsRaw = Array.isArray(obj.warnings) ? obj.warnings.slice(0, 10) : [];
    const warnings = [];
    for (let i = 0; i < warningsRaw.length; i += 1) {
        const w = sanitizePlainText(warningsRaw[i], 140);
        if (w)
            warnings.push(w);
    }
    return {
        schemaVersion: 1,
        ok: Boolean(obj.ok),
        fetchedAtMs: Math.max(0, finiteNum(obj.fetchedAtMs, 0)),
        apiHost: sanitizePlainText(obj.apiHost || "", 64),
        error: sanitizePlainText(obj.error || "", 160),
        warnings,
        config: normalizePluginConfig(obj.config),
        global,
        keys,
        wallet,
        leaderboard,
    };
}
function buildPreviewSnapshot(stateName, nowMs = Date.now()) {
    const state = String(stateName || "")
        .trim()
        .toLowerCase();
    const resetAt = new Date(nowMs + 18 * 60 * 60 * 1000).toISOString();
    if (state === "error") {
        return {
            schemaVersion: 1,
            ok: false,
            fetchedAtMs: nowMs,
            apiHost: "api.agent-zero.ai",
            error: "Agent Zero API unreachable (timeout)",
            warnings: [],
            config: defaultPluginConfig(),
            global: null,
            keys: [],
            wallet: null,
            leaderboard: null,
        };
    }
    const global = {
        realMultiplier: 1.08,
        inflationMultiplier: 1.08,
        deflationMultiplier: 1,
        globalBaseQuota: 1201,
        globalUsedQuota: 435,
        globalRemainingQuota: 766,
        globalStake: 2602720,
        epochPhase: 0.21,
        epoch: 20796,
        requests: 37020,
        tokensInput: 814000000,
        tokensOutput: 18480000,
    };
    const wallet = {
        address: "0xC0FFEE1234567890abcdef1234567890abcd0042",
        balanceA0T: 125.5,
        balanceEth: 0.0125,
        stakeSum: 500,
        stakeScore: 7500,
    };
    const leaderboard = {
        entries: [
            {
                rank: 1,
                address: "0x1111111111111111111111111111111111111111",
                nickname: "alpha",
                totalStake: 25000,
                totalScore: 375000,
                avgLockSeconds: 157706351,
                tierTitle: "Supreme Commander",
            },
            {
                rank: 2,
                address: "0x2222222222222222222222222222222222222222",
                nickname: "bravo",
                totalStake: 20000,
                totalScore: 300000,
                avgLockSeconds: 41024650,
                tierTitle: "Grand Marshal",
            },
            {
                rank: 3,
                address: "0x3333333333333333333333333333333333333333",
                nickname: "charlie",
                totalStake: 10000,
                totalScore: 150000,
                avgLockSeconds: 157762557,
                tierTitle: "Elite Vanguard",
            },
        ],
        totals: {
            wallets: 429,
            stake: 326821,
            score: 2567720,
            avgLockSeconds: 73361241,
        },
        userRank: 42,
        userTierTitle: "Battle Cadets",
        userInTop100: true,
    };
    if (state === "global") {
        return {
            schemaVersion: 1,
            ok: true,
            fetchedAtMs: nowMs,
            apiHost: "api.agent-zero.ai",
            error: "",
            warnings: [],
            config: defaultPluginConfig(),
            global,
            keys: [],
            wallet,
            leaderboard,
        };
    }
    const primaryKey = state === "urgent"
        ? {
            id: "primary",
            label: "Primary",
            ok: true,
            enabled: true,
            status: "active",
            spent: 2.61,
            effectiveRemaining: 0.21,
            dailyUsdCap: null,
            percentageCap: null,
            limitingState: "wallet-quota",
            resetAt,
            error: "",
        }
        : {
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
            resetAt,
            error: "",
        };
    const altKey = {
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
        resetAt,
        error: "",
    };
    return {
        schemaVersion: 1,
        ok: true,
        fetchedAtMs: nowMs,
        apiHost: "api.agent-zero.ai",
        error: "",
        warnings: [],
        config: defaultPluginConfig(),
        global,
        keys: [primaryKey, altKey],
        wallet,
        leaderboard,
    };
}
