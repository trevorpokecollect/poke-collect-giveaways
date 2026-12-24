import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Code-sending and code-guessing limits (Dec 2026: a script re-typed an entered email to send
// 13 codes to one inbox in a night). Runs when DATABASE_URL is set.
const enabled = !!process.env.DATABASE_URL;

describe.skipIf(!enabled)("email code limits", async () => {
  const { default: db } = await import("../app/db.server");
  const { signup, CODE_LIMITS } =
    await import("../app/lib/entries/signup.server");
  const { verifyEntrant, MAX_WRONG_CODES_PER_DAY } =
    await import("../app/lib/entries/actions.server");

  const shop = `otp-${Date.now()}.myshopify.com`;
  const codes: string[] = [];
  let n = 0;
  const base = () => ({
    shop,
    campaignSlug: "otp-limits",
    elapsedMs: 8000,
    userAgent: "vitest",
    name: "Misty Waterflower",
    // A fresh IP each call so the per-IP flood limit never interferes.
    ip: `203.0.113.${++n}`,
  });

  beforeAll(async () => {
    process.env.ENTRANT_TOKEN_SECRET = "test-secret";
    vi.spyOn(console, "info").mockImplementation((msg: string) => {
      const m = /verification code is (\d{6})/.exec(msg);
      if (m) codes.push(m[1]);
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await db.campaign.create({
      data: {
        shop,
        slug: "otp-limits",
        title: "Code limits",
        status: "ACTIVE",
        actions: { create: [{ type: "SIGNUP", label: "Enter", entries: 1 }] },
      },
    });
  });

  afterAll(async () => {
    await db.rateLimitHit.deleteMany({
      where: { key: { startsWith: "otp:" } },
    });
    await db.campaign.deleteMany({ where: { shop } });
    await db.$disconnect();
  });

  it("sends at most 3 codes an hour to an email that already entered", async () => {
    const email = "misty.cerulean@gmail.com";
    const results = [];
    for (let i = 0; i < CODE_LIMITS.perHour + 2; i++)
      results.push(await signup({ ...base(), email }));
    const sent = results.filter((r) => r.ok).length;
    expect(sent).toBe(CODE_LIMITS.perHour);
    expect(results.at(-1)).toMatchObject({ ok: false, status: 429 });
  });

  it("sends only 1 code an hour when the human check didn't pass", async () => {
    const prevSecret = process.env.TURNSTILE_SECRET_KEY;
    const email = "brock.pewter@gmail.com";
    // First sign-up with no Turnstile secret (dev bypass), then re-type with the check missing.
    expect(await signup({ ...base(), email })).toMatchObject({ ok: true });
    process.env.TURNSTILE_SECRET_KEY = "test-secret-key";
    try {
      const a = await signup({ ...base(), email });
      const b = await signup({ ...base(), email });
      expect(a).toMatchObject({ ok: true, state: "verify" });
      expect(b).toMatchObject({ ok: false, status: 429 });
    } finally {
      process.env.TURNSTILE_SECRET_KEY = prevSecret;
    }
  });

  it("locks code guessing after 10 wrong codes a day, even with a right code", async () => {
    const email = "gary.oak@gmail.com";
    expect(await signup({ ...base(), email })).toMatchObject({ ok: true });
    const good = codes.at(-1)!;
    const wrong = good === "000000" ? "111111" : "000000";
    for (let i = 0; i < MAX_WRONG_CODES_PER_DAY; i++) {
      // A fresh code every 5 wrong tries, as an attacker would request.
      if (i % 5 === 0 && i > 0) {
        await db.rateLimitHit.deleteMany({
          where: { key: { startsWith: "otp:send" } },
        });
        await signup({ ...base(), email });
      }
      const r = await verifyEntrant(shop, "otp-limits", email, wrong);
      expect(r.ok).toBe(false);
    }
    const latest = codes.at(-1)!;
    const locked = await verifyEntrant(shop, "otp-limits", email, latest);
    expect(locked).toMatchObject({ ok: false });
    expect((locked as { error: string }).error).toMatch(
      /too many wrong codes/i,
    );
  });

  it("still verifies a real person who types the right code", async () => {
    const email = "may.petalburg@gmail.com";
    expect(await signup({ ...base(), email })).toMatchObject({
      ok: true,
      state: "verify",
    });
    const v = await verifyEntrant(shop, "otp-limits", email, codes.at(-1)!);
    expect(v).toMatchObject({ ok: true, state: "active" });
  });
});
