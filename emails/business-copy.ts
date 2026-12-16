import type { BusinessLetter } from "./business"

// One-to-one correspondence. Edit the sample, then run npm run emails:preview.
export const businessCopy: BusinessLetter = {
  subject: "Pilot scope and next steps",
  greeting: "Hi Jordan,",
  message: `Thank you for walking me through how your coaches review member progress. I’d suggest starting with one coaching team and a four-week pilot.

I’ll draft a one-page plan covering onboarding, support, and how we’ll evaluate the pilot. Could you send me the number of coaches you’d like to include and your preferred start date?

Once I have those details, I’ll send the plan for your review.`,
  closing: "Best regards,",
  name: "Carlos A. Rodriguez",
  company: "theGRID",
  // role: "Your title",
  // email: "Your direct email address",
}
