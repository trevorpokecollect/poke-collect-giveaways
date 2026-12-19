import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The Whatnot step's username check against a real Postgres. Runs when DATABASE_URL is set.
const enabled = !!process.env.DATABASE_URL;

describe.skipIf(!enabled)("Whatnot username step", async () => {
  const { default: db } = await import("../app/db.server");
  const { completeAction } = await import("../app/lib/entries/actions.server");
  const { award, eligibleTickets } =
    await import("../app/lib/entries/ledger.server");
  const { issueEntrantToken } = await import("../app/lib/token.server");
  const { WHATNOT_NAME_ERRORS } = await import("../app/lib/whatnot-username");

  const shop = `wn-${Date.now()}.myshopify.com`;
  let campaignId = "";
  let whatnotId = "";
  let discordId = "";
  let amoeId = "";
  const people: Record<string, { id: string; token: string }> = {};

  const step = (who: string, username?: string) =>
    completeAction(
      people[who].token,
      whatnotId,
      username === undefined ? {} : { username },
    );
  const whatnotEvents = (who: string) =>
    db.entryEvent.count({
      where: { entrantId: people[who].id, actionId: whatnotId },
    });
  const saved = (who: string) =>
    db.entrant.findUniqueOrThrow({
      where: { id: people[who].id },
      select: {
        whatnotUsername: true,
        whatnotUsernameKey: true,
        whatnotShop: true,
      },
    });

  beforeAll(async () => {
    process.env.ENTRANT_TOKEN_SECRET = "test-secret";
    delete process.env.GIVEAWAY_WHATNOT_USERNAME;
    const c = await db.campaign.create({
      data: {
        shop,
        slug: "daily",
        title: "Daily giveaway",
        status: "ACTIVE",
        settings: {},
        actions: {
          create: [
            { type: "SIGNUP", label: "Enter", entries: 1 },
            {
              type: "SOCIAL_FOLLOW",
              label: "Follow us on Whatnot",
              entries: 100,
              mandatory: true,
              config: { url: "https://whatnot.com/invite/pokecollectcards" },
            },
            {
              type: "SOCIAL_FOLLOW",
              label: "Join our Discord",
              entries: 50,
              config: { url: "https://discord.gg/x" },
            },
            { type: "ALTERNATE_ENTRY", label: "Mail-in entry", entries: 1 },
          ],
        },
      },
      include: { actions: true },
    });
    campaignId = c.id;
    whatnotId = c.actions.find((a) => a.label.includes("Whatnot"))!.id;
    discordId = c.actions.find((a) => a.label.includes("Discord"))!.id;
    amoeId = c.actions.find((a) => a.type === "ALTERNATE_ENTRY")!.id;
    for (const name of [
      "ash",
      "brock",
      "misty",
      "gary",
      "oak",
      "jessie",
      "james",
      "may",
    ]) {
      const e = await db.entrant.create({
        data: {
          campaignId: c.id,
          email: `${name}@example.com`,
          emailNormalized: `${name}@example.com`,
          status: "ACTIVE",
          referralCode: `${name}-${Date.now()}`,
        },
      });
      people[name] = { id: e.id, token: issueEntrantToken(e.id, c.id) };
    }
  });

  afterAll(async () => {
    delete process.env.GIVEAWAY_WHATNOT_USERNAME;
    await db.campaign.deleteMany({ where: { shop } });
    await db.$disconnect();
  });

  it("refuses a tap without a username, and a badly formed one", async () => {
    expect(await step("ash")).toEqual({
      ok: false,
      error: WHATNOT_NAME_ERRORS.missing,
    });
    expect(await step("ash", "  @ ")).toEqual({
      ok: false,
      error: WHATNOT_NAME_ERRORS.missing,
    });
    expect(await step("ash", "no spaces allowed")).toEqual({
      ok: false,
      error: WHATNOT_NAME_ERRORS.format,
    });
    expect(await whatnotEvents("ash")).toBe(0);
    // Still locked: the other tasks wait for the Whatnot step.
    expect(await completeAction(people.ash.token, discordId, {})).toMatchObject(
      { ok: false },
    );
  });

  it("refuses our own name", async () => {
    for (const name of ["pokecollectcards", "@PokeCollectCards", "whatnot"])
      expect(await step("ash", name)).toEqual({
        ok: false,
        error: WHATNOT_NAME_ERRORS.reserved,
      });
    expect(await whatnotEvents("ash")).toBe(0);
  });

  it("awards the bonus once and keeps the name as typed plus a lower-case key", async () => {
    const r = await step("ash", "https://www.whatnot.com/user/AshK_99");
    expect(r).toMatchObject({ ok: true, awarded: true, entries: 100 });
    expect(await saved("ash")).toEqual({
      whatnotUsername: "AshK_99",
      whatnotUsernameKey: "ashk_99",
      whatnotShop: shop,
    });
    // Never twice, with the same name or another one; the first name stays.
    expect(await step("ash", "AshK_99")).toMatchObject({
      ok: true,
      awarded: false,
    });
    expect(await step("ash", "other.name")).toMatchObject({
      ok: true,
      awarded: false,
    });
    expect(await whatnotEvents("ash")).toBe(1);
    expect((await saved("ash")).whatnotUsername).toBe("AshK_99");
    // The rest unlock.
    expect(await completeAction(people.ash.token, discordId, {})).toMatchObject(
      { ok: true, awarded: true },
    );
  });

  it("refuses a name already linked to another account (any case)", async () => {
    expect(await step("brock", "@ASHK_99")).toEqual({
      ok: false,
      error: WHATNOT_NAME_ERRORS.taken,
    });
    expect(await whatnotEvents("brock")).toBe(0);
    expect((await saved("brock")).whatnotUsername).toBeNull();
  });

  it("lets only one of two accounts racing for the same name win", async () => {
    const results = await Promise.all([
      step("misty", "racer"),
      step("gary", "Racer"),
    ]);
    const wins = results.filter((r) => r.ok);
    expect(wins).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([
      { ok: false, error: WHATNOT_NAME_ERRORS.taken },
    ]);
    const holders = await db.entrant.findMany({
      where: { whatnotShop: shop, whatnotUsernameKey: "racer" },
    });
    expect(holders).toHaveLength(1);
    expect((await whatnotEvents("misty")) + (await whatnotEvents("gary"))).toBe(
      1,
    );
  });

  it("never awards twice when the same account double-submits", async () => {
    const results = await Promise.all([
      step("may", "maymay"),
      step("may", "maymay"),
      step("may", "may.two"),
    ]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.filter((r) => r.ok && r.awarded)).toHaveLength(1);
    expect(await whatnotEvents("may")).toBe(1);
  });

  it("keeps earlier completions and saves a username they send later", async () => {
    // Oak did the Whatnot step back when a tap counted.
    await award({
      campaignId,
      entrantId: people.oak.id,
      entries: 100,
      source: "ACTION",
      actionId: whatnotId,
      dedupeKey: `action:${whatnotId}:${people.oak.id}`,
    });
    const before = await db.entryEvent.aggregate({
      where: { entrantId: people.oak.id },
      _sum: { entries: true },
    });
    // Their entries count without a username.
    const eligible = await eligibleTickets(campaignId);
    expect(eligible.map((t) => t.entrantId)).toContain(people.oak.id);
    // Sent later: saved, nothing more awarded.
    expect(await step("oak", "@ProfOak")).toMatchObject({
      ok: true,
      awarded: false,
    });
    expect((await saved("oak")).whatnotUsername).toBe("ProfOak");
    const after = await db.entryEvent.aggregate({
      where: { entrantId: people.oak.id },
      _sum: { entries: true },
    });
    expect(after._sum.entries).toBe(before._sum.entries);
  });

  it("goes back to tap-only with GIVEAWAY_WHATNOT_USERNAME=off", async () => {
    process.env.GIVEAWAY_WHATNOT_USERNAME = "off";
    try {
      expect(await step("jessie")).toMatchObject({ ok: true, awarded: true });
      expect(await step("jessie")).toMatchObject({ ok: true, awarded: false });
      expect(await whatnotEvents("jessie")).toBe(1);
      expect((await saved("jessie")).whatnotUsername).toBeNull();
    } finally {
      delete process.env.GIVEAWAY_WHATNOT_USERNAME;
    }
  });

  it("doesn't need Whatnot for the free alternate method of entry", async () => {
    expect(
      await completeAction(people.james.token, amoeId, {
        answer: "1 Pallet Town Rd, Huntsville AL 35801",
      }),
    ).toMatchObject({ ok: true, awarded: true });
    expect(await whatnotEvents("james")).toBe(0);
    const eligible = await eligibleTickets(campaignId);
    expect(eligible.map((t) => t.entrantId)).toContain(people.james.id);
    // Someone with neither still doesn't count.
    expect(eligible.map((t) => t.entrantId)).not.toContain(people.brock.id);
  });
});
