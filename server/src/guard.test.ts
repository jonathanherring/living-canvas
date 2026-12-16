import { describe, expect, it } from "vitest";
import { DisplayGate, createOriginCheck } from "./guard";

describe("origin check", () => {
  const ok = createOriginCheck({ PUBLIC_URL: "https://canvas.example.com/", ALLOWED_ORIGINS: "https://kiosk.example.org" });
  it("allows same-origin requests (prod, localhost, LAN)", () => {
    expect(ok("https://x.up.railway.app", "x.up.railway.app")).toBe(true);
    expect(ok("http://localhost:5173", "localhost:5173")).toBe(true);
    expect(ok("http://192.168.0.112:5173", "192.168.0.112:5173")).toBe(true);
  });
  it("allows configured origins", () => {
    expect(ok("https://canvas.example.com", "internal:3000")).toBe(true);
    expect(ok("https://kiosk.example.org", "internal:3000")).toBe(true);
  });
  it("rejects other sites, missing and malformed origins", () => {
    expect(ok("https://evil.example", "x.up.railway.app")).toBe(false);
    expect(ok("http://x.up.railway.app.evil.example", "x.up.railway.app")).toBe(false);
    expect(ok(undefined, "x.up.railway.app")).toBe(false);
    expect(ok("null", "x.up.railway.app")).toBe(false);
  });
});

describe("display gate", () => {
  it("caps per IP and in total, and frees slots on release", () => {
    const g = new DisplayGate(3, 2);
    expect([g.admit("a"), g.admit("a"), g.admit("a")]).toEqual([true, true, false]);
    expect(g.admit("b")).toBe(true);
    expect(g.admit("c")).toBe(false); // total full
    g.release("a");
    expect(g.admit("c")).toBe(true);
  });
});
