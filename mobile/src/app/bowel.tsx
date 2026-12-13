import { mutedFg } from "~/theme"
import { Screen } from "~/ui/Screen"
import { T } from "~/ui/Text"

/** Placeholder until the web app's Bowel screen is ported. */
export default function BowelRoute() {
  return (
    <Screen title="Bowel">
      <T c={mutedFg(0.8)}>Bowel is on its way to the app.</T>
    </Screen>
  )
}
