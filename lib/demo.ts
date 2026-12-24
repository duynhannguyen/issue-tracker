// Constants and checks for the shared demo account. This file imports nothing,
// so scripts and the browser can use it.

export const DEMO_EMAIL = "demo@issue-tracker.dev";
/** Fake teammates in the demo group use this ending. Nobody can sign in as them. */
export const FAKE_EMAIL_DOMAIN = "@demo.invalid";
export const DEMO_GROUP_NAME = "Demo board";
/** The seed puts this word in at least 3 issue titles. */
export const DEMO_SEARCH_WORD = "login";

export function isDemoUser(
  user: { email?: string | null } | null | undefined
): boolean {
  return user?.email?.toLowerCase() === DEMO_EMAIL;
}

export function demoEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  return env.DEMO_ENABLED === "true";
}
