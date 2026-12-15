import { describe, expect, it } from "vitest";
import { checkSafety } from "./safety";
import { RateLimiter, createSubmissionLimiter } from "./rateLimit";

describe("checkSafety", () => {
  it.each(["I want to die", "i dont want to live anymore", "thinking about suicide", "I can't go on", "I want to hurt myself"])(
    "flags crisis: %s",
    (t) => expect(checkSafety(t)).toBe("crisis"),
  );
  it.each(["fuuuuck", "you're a b1tch", "shit day"])("blocks: %s", (t) =>
    expect(checkSafety(t)).not.toBe("ok"),
  );
  it.each(["damn tired", "happy", "scunthorpe", "assessment stress", "dickens fan", "hell of a day"])("allows: %s", (t) =>
    expect(checkSafety(t)).toBe("ok"),
  );
  it("crisis wins over profanity", () => expect(checkSafety("fuck it i want to die")).toBe("crisis"));
});

describe("rate limiting", () => {
  it("allows a burst of 3, then 1 per 10 s", () => {
    let t = 0;
    const rl = new RateLimiter(3, 10_000, () => t);
    expect([rl.take("a"), rl.take("a"), rl.take("a"), rl.take("a")]).toEqual([true, true, true, false]);
    t = 10_000;
    expect(rl.take("a")).toBe(true);
    expect(rl.take("a")).toBe(false);
  });
  it("separate devices behind one IP don't block each other", () => {
    const limit = createSubmissionLimiter(() => 0);
    for (let i = 0; i < 3; i++) limit("1.2.3.4", "phone-a");
    expect(limit("1.2.3.4", "phone-a")).toBe(false);
    expect(limit("1.2.3.4", "phone-b")).toBe(true);
  });
});
