import { createHash } from "node:crypto";

export type UsageRoute = "search" | "recent" | "updated" | "profile" | "install_config";
export interface UsageEvent {
  key_hash: string;
  route: UsageRoute;
  status: number;
  records: number;
}
interface QuotaRefusal {
  limit: "minute_requests" | "daily_requests" | "daily_records";
  retryAfter: number;
}
export interface UsageObservation {
  validateAndRecord: (event: UsageEvent) => Promise<boolean | QuotaRefusal>;
  log: (event: { route: UsageRoute; status: number; records: number; keyed: boolean; website: boolean }) => void;
}

export const hashRegistryKey = (authorization: string): string | undefined => {
  const match = /^[Bb][Ee][Aa][Rr][Ee][Rr] (tbr_[A-Za-z0-9_-]{43})$/.exec(authorization);
  return match ? createHash("sha256").update(match[1]).digest("hex") : undefined;
};

export const loadUsageObservation = (env = process.env): UsageObservation | undefined => {
  if (env.REGISTRY_USAGE_ENABLED !== "true") return undefined;
  const secret = env.REGISTRY_USAGE_SECRET ?? "";
  const endpoint = new URL(env.REGISTRY_USAGE_URL ?? "");
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password
    || endpoint.pathname !== "/v1/webhooks/registry-usage" || endpoint.search || endpoint.hash
    || !/^[\x21-\x7e]{32,}$/.test(secret)) {
    throw new Error("Invalid Registry usage service configuration");
  }
  return {
    async validateAndRecord(event) {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
        body: JSON.stringify(event),
        signal: AbortSignal.timeout(2000),
        redirect: "error",
      });
      if (response.status !== 200) throw new Error("Registry key service unavailable");
      const result: unknown = await response.json();
      if (!result || typeof result !== "object" || !("valid" in result) || typeof result.valid !== "boolean") {
        throw new Error("Registry key service unavailable");
      }
      if ("limit" in result) {
        const { limit } = result;
        if (result.valid || (limit !== "minute_requests" && limit !== "daily_requests" && limit !== "daily_records")
          || !("retry_after" in result) || typeof result.retry_after !== "number"
          || !Number.isInteger(result.retry_after) || result.retry_after < 1 || result.retry_after > 86400) {
          throw new Error("Registry key service unavailable");
        }
        return { limit, retryAfter: result.retry_after };
      }
      return result.valid;
    },
    log: (event) => console.log(JSON.stringify({ event: "registry_usage", ...event })),
  };
};
