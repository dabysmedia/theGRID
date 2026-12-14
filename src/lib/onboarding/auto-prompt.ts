/**
 * When the setup wizard opens on its own. Only profiles created after the wizard shipped
 * get it automatically; every profile that existed before keeps its goals untouched and
 * reaches the wizard only from Profile → Plan setup, because finishing it replaces the
 * daily calorie / macro goals and the training split.
 */

/** Profiles created at or after this moment are new to the app and get the wizard on first open. */
export const SETUP_AUTO_PROMPT_SINCE = Date.parse("2026-12-14T07:45:00Z")

export function shouldAutoPromptSetup(
  user: { onboardingCompletedAt?: string | Date | null; createdAt?: string | Date | null } | null | undefined,
): boolean {
  // `undefined` = this copy of the profile never loaded the field; never prompt on a guess.
  if (!user || user.onboardingCompletedAt !== null || user.createdAt == null) return false
  const created = new Date(user.createdAt).getTime()
  return Number.isFinite(created) && created >= SETUP_AUTO_PROMPT_SINCE
}
