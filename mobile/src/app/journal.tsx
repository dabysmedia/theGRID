import { mutedFg } from "~/theme"
import { Screen } from "~/ui/Screen"
import { T } from "~/ui/Text"

/** Placeholder until the web app's Journal screen is ported. */
export default function JournalRoute() {
  return (
    <Screen title="Journal">
      <T c={mutedFg(0.8)}>Journal is on its way to the app.</T>
    </Screen>
  )
}
