import { expect, it } from "vitest";
import { loadWebsiteAccess } from "../src/websiteAccess.js";

const secret = `tbw_${"a".repeat(43)}`;
const authorization = `Bearer ${secret}`;
const client = "b".repeat(64);

it("is disabled without a credential and rejects malformed configuration", () => {
  expect(loadWebsiteAccess({})).toBeUndefined();
  expect(() => loadWebsiteAccess({ REGISTRY_WEBSITE_SECRET: "short" })).toThrow();
});

it("authenticates the proxy before trusting its client marker", () => {
  const access = loadWebsiteAccess({ REGISTRY_WEBSITE_SECRET: secret })!;
  for (const bad of ["", "Bearer tbr_" + "a".repeat(43), authorization + "x", "Bearer tbw_" + "c".repeat(43)]) {
    expect(access.authorize(bad, client, false)?.status).toBe(401);
  }
  for (const bad of [undefined, [client], "203.0.113.1", ""]) {
    expect(access.authorize(authorization, bad, false)?.status).toBe(401);
  }
  expect(access.authorize(authorization, client, false)).toBeUndefined();
});

it("shares a detail budget across profiles and install configs, with isolated clients and expiry", () => {
  let now = 0;
  const access = loadWebsiteAccess({ REGISTRY_WEBSITE_SECRET: secret }, () => now)!;
  for (let i = 0; i < 30; i++) expect(access.authorize(authorization, client, true)).toBeUndefined();
  expect(access.authorize(authorization, client, true)).toMatchObject({ status: 429, retryAfter: 60 });
  expect(access.authorize(authorization, "c".repeat(64), true)).toBeUndefined();
  for (let i = 0; i < 90; i++) expect(access.authorize(authorization, client, false)).toBeUndefined();
  expect(access.authorize(authorization, client, false)?.status).toBe(429);
  now = 60_000;
  expect(access.authorize(authorization, client, true)).toBeUndefined();
});

it("bounds total proxy traffic and stored client buckets per minute", () => {
  const access = loadWebsiteAccess({ REGISTRY_WEBSITE_SECRET: secret }, () => 15_000)!;
  for (let i = 0; i < 3000; i++) {
    expect(access.authorize(authorization, i.toString(16).padStart(64, "0"), false)).toBeUndefined();
  }
  expect(access.authorize(authorization, client, false)).toMatchObject({ status: 429, retryAfter: 45 });
});
