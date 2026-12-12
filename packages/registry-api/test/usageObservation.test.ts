import { afterEach, expect, it, vi } from "vitest";
import { hashRegistryKey, loadUsageObservation } from "../src/usageObservation.js";

afterEach(() => { vi.unstubAllGlobals(); });
const env = {
  REGISTRY_USAGE_ENABLED: "true",
  REGISTRY_USAGE_URL: "https://forge.example/v1/webhooks/registry-usage",
  REGISTRY_USAGE_SECRET: "x".repeat(32),
};
const event = { key_hash: "a".repeat(64), route: "search" as const, status: 200, records: 2 };

it("accepts only a well-formed account quota refusal", async () => {
  const reply = { valid: false, limit: "daily_records", retry_after: 60 };
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json(reply))
    .mockResolvedValueOnce(Response.json({ ...reply, retry_after: -1 })));
  const usage = loadUsageObservation(env)!;
  expect(await usage.validateAndRecord(event)).toEqual({ limit: "daily_records", retryAfter: 60 });
  await expect(usage.validateAndRecord(event)).rejects.toThrow("Registry key service unavailable");
});

it("is default off and validates enabled service settings", () => {
  expect(loadUsageObservation({})).toBeUndefined();
  expect(() => loadUsageObservation({ REGISTRY_USAGE_ENABLED: "true" })).toThrow();
  expect(() => loadUsageObservation({ ...env, REGISTRY_USAGE_URL: "http://forge.example/v1/webhooks/registry-usage" })).toThrow();
  expect(() => loadUsageObservation({ ...env, REGISTRY_USAGE_SECRET: "short" })).toThrow();
  expect(hashRegistryKey("Bearer provider-key")).toBeUndefined();
  expect(hashRegistryKey(`Bearer tbr_${"a".repeat(43)}`)).toMatch(/^[a-f0-9]{64}$/);
});

it("sends a hash and fixed observation fields without following redirects", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ valid: true })));
  vi.stubGlobal("fetch", fetchMock);
  expect(await loadUsageObservation(env)!.validateAndRecord(event)).toBe(true);
  expect(fetchMock).toHaveBeenCalledWith(new URL(env.REGISTRY_USAGE_URL), expect.objectContaining({
    method: "POST", redirect: "error", body: JSON.stringify(event),
    headers: { Authorization: `Bearer ${env.REGISTRY_USAGE_SECRET}`, "Content-Type": "application/json" },
  }));
});

it.each([new Response("unauthorized", { status: 401 }), new Response("{}"), new Response('{"valid":"true"}')])("fails closed on service errors", async (response) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  await expect(loadUsageObservation(env)!.validateAndRecord(event)).rejects.toThrow("Registry key service unavailable");
});
