import { mutedFg } from "~/theme"
import { Screen } from "~/ui/Screen"
import { T } from "~/ui/Text"

/** Placeholder until the web app's Goals screen is ported. */
export default function GoalsRoute() {
  return (
    <Screen title="Goals">
      <T c={mutedFg(0.8)}>Goals is on its way to the app.</T>
    </Screen>
  )
}
