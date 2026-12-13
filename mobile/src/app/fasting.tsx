import { mutedFg } from "~/theme"
import { Screen } from "~/ui/Screen"
import { T } from "~/ui/Text"

/** Placeholder until the web app's Fasting screen is ported. */
export default function FastingRoute() {
  return (
    <Screen title="Fasting">
      <T c={mutedFg(0.8)}>Fasting is on its way to the app.</T>
    </Screen>
  )
}
