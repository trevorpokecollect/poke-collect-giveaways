// The giveaway's Whatnot step: the entrant opens Poke-Collect's Whatnot invite, signs up, then
// types the Whatnot username they signed up with to unlock the bonus. Only the name's format,
// our own names and duplicates are checked. The name is never looked up on Whatnot (a brand-new
// account may not show up there yet). Pure helpers; the database side is in actions.server.ts.

/** Names nobody may claim: our own accounts and obvious placeholders (compared lower-case). */
export const RESERVED_WHATNOT_NAMES = [
  "pokecollectcards",
  "pokecollect",
  "poke-collect",
  "whatnot",
  "username",
  "none",
  "test",
];

// 3-40 letters, numbers, dots, dashes and underscores; starts and ends with a letter or number.
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{1,38})[A-Za-z0-9]$/;

export const WHATNOT_NAME_ERRORS = {
  missing: "Type the Whatnot username you signed up with.",
  format:
    "That doesn't look like a Whatnot username. Use 3 to 40 letters, numbers, dots, dashes or underscores, starting and ending with a letter or number.",
  reserved: "That's Poke-Collect's name. Type your own Whatnot username.",
  taken: "That Whatnot username is already linked to another account.",
} as const;

/**
 * Cleans what the entrant typed: trims it, drops a leading @, and takes NAME from a pasted
 * profile link (whatnot.com/user/NAME or whatnot.com/NAME; an invite link gives the inviter's
 * name, which is ours and refused). Doesn't validate.
 */
export function cleanWhatnotUsername(raw: unknown): string {
  let s = String(raw ?? "").trim();
  const link = s.match(
    /^(?:https?:\/\/)?(?:www\.)?whatnot\.com\/(?:(?:user|invite)\/)?([^/?#\s]+)/i,
  );
  if (link) {
    try {
      s = decodeURIComponent(link[1]);
    } catch {
      s = link[1];
    }
  }
  return s.trim().replace(/^@+/, "").trim();
}

export type WhatnotNameCheck =
  { ok: true; username: string; key: string } | { ok: false; error: string };

/** Cleans and checks a typed username. `key` is the lower-case form kept unique per shop. */
export function checkWhatnotUsername(raw: unknown): WhatnotNameCheck {
  const username = cleanWhatnotUsername(raw);
  if (!username) return { ok: false, error: WHATNOT_NAME_ERRORS.missing };
  if (!NAME.test(username))
    return { ok: false, error: WHATNOT_NAME_ERRORS.format };
  const key = username.toLowerCase();
  if (RESERVED_WHATNOT_NAMES.includes(key))
    return { ok: false, error: WHATNOT_NAME_ERRORS.reserved };
  return { ok: true, username, key };
}

/** The giveaway's Whatnot step: a one-time follow pointing at whatnot.com (not a Daily Task). */
export function isWhatnotStep(action: { type: string; config?: unknown }) {
  if (action.type !== "SOCIAL_FOLLOW") return false;
  const cfg = (action.config ?? {}) as { url?: unknown; daily?: unknown };
  if (cfg.daily === true) return false;
  try {
    const host = new URL(String(cfg.url ?? "")).hostname.toLowerCase();
    return /(^|\.)whatnot\.com$/.test(host);
  } catch {
    return false;
  }
}

/**
 * Whether the Whatnot step needs a username. On unless GIVEAWAY_WHATNOT_USERNAME is set to
 * off (or false/0/no), which goes back to "a tap counts" without a deploy.
 */
export function whatnotNameRequired(
  env: Record<string, string | undefined> = process.env,
) {
  const v = (env.GIVEAWAY_WHATNOT_USERNAME ?? "").trim().toLowerCase();
  return !["off", "false", "0", "no"].includes(v);
}
