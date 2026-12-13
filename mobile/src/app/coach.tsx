import { mutedFg } from "~/theme"
import { Screen } from "~/ui/Screen"
import { T } from "~/ui/Text"

/** Placeholder until the web app's Coach screen is ported. */
export default function CoachRoute() {
  return (
    <Screen title="Coach">
      <T c={mutedFg(0.8)}>Coach is on its way to the app.</T>
    </Screen>
  )
}
