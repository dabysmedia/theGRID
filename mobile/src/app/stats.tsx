import { mutedFg } from "~/theme"
import { Screen } from "~/ui/Screen"
import { T } from "~/ui/Text"

/** Placeholder until the web app's Stats screen is ported. */
export default function StatsRoute() {
  return (
    <Screen title="Stats">
      <T c={mutedFg(0.8)}>Stats is on its way to the app.</T>
    </Screen>
  )
}
