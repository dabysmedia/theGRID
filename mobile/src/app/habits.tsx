import { mutedFg } from "~/theme"
import { Screen } from "~/ui/Screen"
import { T } from "~/ui/Text"

/** Placeholder until the web app's HabitsPanel is ported. */
export default function HabitsScreen() {
  return (
    <Screen title="Habits">
      <T v="sm" c={mutedFg(0.8)}>
        Habits are not in the app yet. Use the web app for now.
      </T>
    </Screen>
  )
}
