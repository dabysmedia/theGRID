import type { Letter } from "./letter"

// Edit this copy, then run npm run emails:preview. Blank lines separate paragraphs.
export const letter: Letter = {
  subject: "Thank you for being here early",
  preheader: "A personal note from theGRID.",
  label: "A personal note",
  title: "Thank you for being here early.",
  greeting: "Hey everyone,",
  message: `I started building theGRID because I kept ending the day with the same question. Did the work I put in today actually add up?

Some days that work is a hard set at the gym. Other days it’s getting out for a walk or finally getting a full night of sleep. I wanted those days to count, too.

You took a chance on that idea while it was still taking shape. That means a lot to me.

If there’s one thing you’d love to see in theGRID, hit reply. I’d love to hear it.`,
  closing: "Thank you,",
  signature: "Carlos",
  // action: { label: "Read the update", url: "https://thegridfit.com/" },
  // postalAddress: "Your business mailing address",
}
