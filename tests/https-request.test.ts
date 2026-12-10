import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

interface FakeResponse {
  status: number;
  chunks: string[];
}

const state = vi.hoisted(() => ({
  response: { status: 200, chunks: ['{"ok":true}'] } as { status: number; chunks: string[] },
  calls: [] as Array<{ hostname: string; headers: Record<string, string> }>,
  destroyed: 0,
}));

vi.mock("node:https", () => ({
  request: (
    options: { hostname: string; headers: Record<string, string> },
    onResponse: (res: EventEmitter & { statusCode: number; resume: () => void }) => void,
  ) => {
    state.calls.push({ hostname: options.hostname, headers: options.headers });
    const req = Object.assign(new EventEmitter(), {
      setTimeout: () => req,
      write: () => true,
      destroy: () => {
        state.destroyed += 1;
      },
      end: () => {
        const res = Object.assign(new EventEmitter(), {
          statusCode: state.response.status,
          resume: () => undefined,
        });
        onResponse(res);
        for (const chunk of state.response.chunks) res.emit("data", Buffer.from(chunk));
        res.emit("end");
      },
    });
    return req;
  },
}));

const { httpsRequestJson } = await import("../src/fetch-a0t.mjs");

function respond(response: FakeResponse): void {
  state.response = response;
}

beforeEach(() => {
  respond({ status: 200, chunks: ['{"ok":true}'] });
  state.calls = [];
  state.destroyed = 0;
});

describe("httpsRequestJson", () => {
  it("returns parsed JSON and sends the bearer token only as a header", async () => {
    await expect(
      httpsRequestJson("https://api.agent-zero.ai/v1/api-key/status", {
        method: "GET",
        bearerToken: "a0t_test_token",
      }),
    ).resolves.toEqual({ ok: true });
    expect(state.calls[0]?.headers.Authorization).toBe("Bearer a0t_test_token");
  });

  it("refuses redirects instead of following them with credentials", async () => {
    respond({ status: 302, chunks: [] });
    await expect(
      httpsRequestJson("https://api.agent-zero.ai/v1/api-key/status", {
        method: "GET",
        bearerToken: "a0t_test_token",
      }),
    ).rejects.toThrow("Unexpected redirect (HTTP 302).");
    expect(state.calls).toHaveLength(1);
  });

  it("aborts responses larger than the size cap", async () => {
    respond({ status: 200, chunks: ["x".repeat(600), "x".repeat(600)] });
    await expect(
      httpsRequestJson("https://api.agent-zero.ai/a0t-leaderboard", {
        method: "POST",
        body: {},
        maxBytes: 1024,
      }),
    ).rejects.toThrow("Response exceeded maximum allowed size.");
    expect(state.destroyed).toBe(1);
  });

  it("never opens a connection to a non-allowlisted host", async () => {
    await expect(
      httpsRequestJson("https://evil.example.com/v1/api-key/status", {
        method: "GET",
        bearerToken: "a0t_test_token",
      }),
    ).rejects.toThrow("Refused request to disallowed host.");
    await expect(
      httpsRequestJson("http://api.agent-zero.ai/v1/api-key/status", { method: "GET" }),
    ).rejects.toThrow("Refused request to disallowed host.");
    expect(state.calls).toHaveLength(0);
  });

  it("rejects non-2xx statuses and API error payloads", async () => {
    respond({ status: 401, chunks: ['{"error":"unauthorized"}'] });
    await expect(
      httpsRequestJson("https://api.agent-zero.ai/v1/api-key/status", { method: "GET" }),
    ).rejects.toThrow("HTTP 401");
    respond({ status: 200, chunks: ['{"error":"bad key"}'] });
    await expect(
      httpsRequestJson("https://api.agent-zero.ai/v1/api-key/status", { method: "GET" }),
    ).rejects.toThrow("bad key");
  });
});
