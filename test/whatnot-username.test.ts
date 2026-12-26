import { describe, expect, it } from "vitest";
import {
  checkWhatnotUsername,
  cleanWhatnotUsername,
  isWhatnotStep,
  WHATNOT_NAME_ERRORS,
  whatnotCredit,
  whatnotInviteFirst,
  whatnotNameRequired,
} from "../app/lib/whatnot-username";

describe("cleanWhatnotUsername", () => {
  it("trims, drops a leading @ and takes the name from a profile link", () => {
    expect(cleanWhatnotUsername("  @AshK_99 ")).toBe("AshK_99");
    expect(cleanWhatnotUsername("https://www.whatnot.com/user/misty.w")).toBe(
      "misty.w",
    );
    expect(cleanWhatnotUsername("whatnot.com/user/brock-r?ref=x")).toBe(
      "brock-r",
    );
    expect(cleanWhatnotUsername("https://whatnot.com/ashk")).toBe("ashk");
    expect(cleanWhatnotUsername(undefined)).toBe("");
  });
});

describe("checkWhatnotUsername", () => {
  it("accepts 3-40 letters, numbers, dots, dashes and underscores", () => {
    expect(checkWhatnotUsername("@Ash.K-99_x")).toEqual({
      ok: true,
      username: "Ash.K-99_x",
      key: "ash.k-99_x",
    });
    expect(checkWhatnotUsername("abc").ok).toBe(true);
    expect(checkWhatnotUsername("a".repeat(40)).ok).toBe(true);
  });

  it("refuses a missing or badly formed name", () => {
    expect(checkWhatnotUsername("  ")).toEqual({
      ok: false,
      error: WHATNOT_NAME_ERRORS.missing,
    });
    for (const bad of [
      "ab",
      "a".repeat(41),
      "_ash",
      "ash.",
      "ash k",
      "ash!",
      "ásh",
    ])
      expect(checkWhatnotUsername(bad)).toEqual({
        ok: false,
        error: WHATNOT_NAME_ERRORS.format,
      });
  });

  it("refuses our own names and placeholders, in any case or as a link", () => {
    for (const name of [
      "pokecollectcards",
      "@PokeCollectCards",
      "https://www.whatnot.com/user/pokecollectcards",
      "whatnot.com/invite/pokecollectcards",
      "pokecollect",
      "Poke-Collect",
      "whatnot",
      "username",
      "None",
      "test",
    ])
      expect(checkWhatnotUsername(name)).toMatchObject({ ok: false });
    expect(checkWhatnotUsername("pokecollect").ok).toBe(false);
  });
});

describe("isWhatnotStep", () => {
  it("is a one-time follow pointing at whatnot.com", () => {
    const url = "https://whatnot.com/invite/pokecollectcards";
    expect(isWhatnotStep({ type: "SOCIAL_FOLLOW", config: { url } })).toBe(
      true,
    );
    expect(
      isWhatnotStep({ type: "SOCIAL_FOLLOW", config: { url, daily: true } }),
    ).toBe(false);
    expect(isWhatnotStep({ type: "VISIT_URL", config: { url } })).toBe(false);
    expect(
      isWhatnotStep({
        type: "SOCIAL_FOLLOW",
        config: { url: "https://discord.gg/x" },
      }),
    ).toBe(false);
  });
});

describe("whatnotNameRequired", () => {
  it("is on unless GIVEAWAY_WHATNOT_USERNAME is off", () => {
    expect(whatnotNameRequired({})).toBe(true);
    expect(whatnotNameRequired({ GIVEAWAY_WHATNOT_USERNAME: "on" })).toBe(true);
    for (const v of ["off", "OFF", " false ", "0", "no"])
      expect(whatnotNameRequired({ GIVEAWAY_WHATNOT_USERNAME: v })).toBe(false);
  });
});

describe("whatnotInviteFirst", () => {
  it("is on unless GIVEAWAY_WHATNOT_INVITE_FIRST is off", () => {
    expect(whatnotInviteFirst({})).toBe(true);
    expect(whatnotInviteFirst({ GIVEAWAY_WHATNOT_INVITE_FIRST: "on" })).toBe(
      true,
    );
    for (const v of ["off", "OFF", " false ", "0", "no"])
      expect(whatnotInviteFirst({ GIVEAWAY_WHATNOT_INVITE_FIRST: v })).toBe(
        false,
      );
  });
});

describe("whatnotCredit", () => {
  it("is $25 unless GIVEAWAY_WHATNOT_CREDIT says otherwise", () => {
    expect(whatnotCredit({})).toBe(25);
    expect(whatnotCredit({ GIVEAWAY_WHATNOT_CREDIT: " 15 " })).toBe(15);
    for (const v of ["off", "0", "-5", "12.5", "$25", "9999"])
      expect(whatnotCredit({ GIVEAWAY_WHATNOT_CREDIT: v })).toBe(null);
  });
});
