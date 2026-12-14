import { describe, expect, it } from "vitest"
import { SETUP_AUTO_PROMPT_SINCE, shouldAutoPromptSetup } from "@/lib/onboarding/auto-prompt"

const before = new Date(SETUP_AUTO_PROMPT_SINCE - 1).toISOString()
const after = new Date(SETUP_AUTO_PROMPT_SINCE + 60_000).toISOString()

describe("shouldAutoPromptSetup", () => {
  it("prompts a new profile that has not finished setup", () => {
    expect(shouldAutoPromptSetup({ onboardingCompletedAt: null, createdAt: after })).toBe(true)
    expect(
      shouldAutoPromptSetup({ onboardingCompletedAt: null, createdAt: new Date(SETUP_AUTO_PROMPT_SINCE) }),
    ).toBe(true)
  })

  it("never prompts a profile that existed before the wizard shipped", () => {
    expect(shouldAutoPromptSetup({ onboardingCompletedAt: null, createdAt: before })).toBe(false)
    expect(shouldAutoPromptSetup({ onboardingCompletedAt: null, createdAt: "2025-03-01T12:00:00Z" })).toBe(false)
  })

  it("does not prompt once setup is finished", () => {
    expect(shouldAutoPromptSetup({ onboardingCompletedAt: after, createdAt: after })).toBe(false)
  })

  it("does not prompt when the profile copy lacks the fields", () => {
    expect(shouldAutoPromptSetup(null)).toBe(false)
    expect(shouldAutoPromptSetup({ createdAt: after })).toBe(false)
    expect(shouldAutoPromptSetup({ onboardingCompletedAt: null })).toBe(false)
    expect(shouldAutoPromptSetup({ onboardingCompletedAt: null, createdAt: "not a date" })).toBe(false)
  })
})
