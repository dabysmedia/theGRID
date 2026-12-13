import { mutedFg } from "~/theme"
import { Screen } from "~/ui/Screen"
import { T } from "~/ui/Text"

/** Placeholder until the web app's Running screen is ported. */
export default function RunningRoute() {
  return (
    <Screen title="Running">
      <T c={mutedFg(0.8)}>Running is on its way to the app.</T>
    </Screen>
  )
}
