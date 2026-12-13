import { mutedFg } from "~/theme"
import { Screen } from "~/ui/Screen"
import { T } from "~/ui/Text"

/** Placeholder until the web app's Community screen is ported. */
export default function CommunityRoute() {
  return (
    <Screen title="Community">
      <T c={mutedFg(0.8)}>Community is on its way to the app.</T>
    </Screen>
  )
}
