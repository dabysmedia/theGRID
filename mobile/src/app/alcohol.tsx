import { mutedFg } from "~/theme"
import { Screen } from "~/ui/Screen"
import { T } from "~/ui/Text"

/** Placeholder until the web app's Alcohol screen is ported. */
export default function AlcoholRoute() {
  return (
    <Screen title="Alcohol">
      <T c={mutedFg(0.8)}>Alcohol is on its way to the app.</T>
    </Screen>
  )
}
