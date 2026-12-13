import { mutedFg } from "~/theme"
import { Screen } from "~/ui/Screen"
import { T } from "~/ui/Text"

/** Placeholder until the web app's Settings screen is ported. */
export default function SettingsRoute() {
  return (
    <Screen title="Settings">
      <T c={mutedFg(0.8)}>Settings is on its way to the app.</T>
    </Screen>
  )
}
