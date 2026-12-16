import type { IncomingMessage } from "node:http";

/**
 * Origin check. Browsers always send Origin on POST and on WebSocket upgrades,
 * and a page on another site can't forge it, so this stops other sites from
 * driving the canvas through a visitor's browser. (A script outside a browser
 * can fake any header; the rate limits are what bound that.)
 *
 * Allowed: same origin as the request's Host (covers production, localhost and
 * the LAN address in dev), plus PUBLIC_URL and any ALLOWED_ORIGINS.
 */
export function createOriginCheck(env: { PUBLIC_URL?: string; ALLOWED_ORIGINS?: string } = process.env) {
  const extra = new Set(
    [env.PUBLIC_URL, ...(env.ALLOWED_ORIGINS ?? "").split(",")]
      .map((s) => s?.trim())
      .filter((s): s is string => !!s)
      .map((s) => {
        try {
          return new URL(s).origin;
        } catch {
          return "";
        }
      })
      .filter(Boolean),
  );
  return (origin: string | undefined, host: string | undefined): boolean => {
    if (!origin) return false;
    let o: URL;
    try {
      o = new URL(origin);
    } catch {
      return false;
    }
    if (extra.has(o.origin)) return true;
    return !!host && o.host === host;
  };
}

/** Client IP the same way Express does with `trust proxy = 1`: the last X-Forwarded-For hop. */
export function clientIp(req: IncomingMessage): string {
  const xff = req.headers["x-forwarded-for"];
  const hops = (Array.isArray(xff) ? xff.join(",") : xff ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return hops.at(-1) ?? req.socket.remoteAddress ?? "unknown";
}

/**
 * Display connection caps. Visitors never hold a socket (they POST), so only
 * displays count: a venue needs a handful, not hundreds.
 */
export class DisplayGate {
  private perIp = new Map<string, number>();
  private total = 0;
  constructor(readonly maxTotal: number, readonly maxPerIp: number) {}

  admit(ip: string): boolean {
    const n = this.perIp.get(ip) ?? 0;
    if (this.total >= this.maxTotal || n >= this.maxPerIp) return false;
    this.perIp.set(ip, n + 1);
    this.total++;
    return true;
  }

  release(ip: string) {
    const n = (this.perIp.get(ip) ?? 1) - 1;
    if (n <= 0) this.perIp.delete(ip);
    else this.perIp.set(ip, n);
    this.total = Math.max(0, this.total - 1);
  }
}
