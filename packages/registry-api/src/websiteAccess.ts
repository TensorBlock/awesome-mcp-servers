import { createHash, timingSafeEqual } from "node:crypto";

type Refusal = { status: 401 | 429; message: string; retryAfter?: number };
export interface WebsiteAccess {
  authorize(authorization: string, client: string | string[] | undefined, detail: boolean): Refusal | undefined;
}

// The deployed Registry has one replica. Keep website limits here, not in
// independently scaled Vercel functions. Only authenticated proxy calls enter.
export const loadWebsiteAccess = (env = process.env, now = Date.now): WebsiteAccess | undefined => {
  const secret = env.REGISTRY_WEBSITE_SECRET;
  if (!secret) return undefined;
  if (!/^tbw_[A-Za-z0-9_-]{43}$/.test(secret)) throw new Error("Invalid Registry website credential");
  const expected = createHash("sha256").update(secret).digest();
  let window = -1;
  let total = 0;
  const clients = new Map<string, { requests: number; details: number }>();
  return {
    authorize(authorization, client, detail) {
      const token = /^Bearer (tbw_[A-Za-z0-9_-]{43})$/i.exec(authorization)?.[1] ?? "";
      if (!timingSafeEqual(createHash("sha256").update(token).digest(), expected)
        || typeof client !== "string" || !/^[a-f0-9]{64}$/.test(client)) {
        return { status: 401, message: "Invalid website credentials" };
      }
      const time = now();
      const currentWindow = Math.floor(time / 60_000);
      if (window !== currentWindow) {
        window = currentWindow;
        total = 0;
        clients.clear();
      }
      const counter = clients.get(client) ?? { requests: 0, details: 0 };
      if (total >= 3000 || counter.requests >= 120 || (detail && counter.details >= 30)) {
        return { status: 429, message: "Website request limit reached. Please try again shortly.", retryAfter: 60 - Math.floor(time / 1000) % 60 };
      }
      counter.requests += 1;
      if (detail) counter.details += 1;
      clients.set(client, counter);
      total += 1;
      return undefined;
    },
  };
};
