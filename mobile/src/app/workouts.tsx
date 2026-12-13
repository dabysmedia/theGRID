import { mutedFg } from "~/theme"
import { Screen } from "~/ui/Screen"
import { T } from "~/ui/Text"

/** Placeholder until the web app's Workouts screen is ported. */
export default function WorkoutsRoute() {
  return (
    <Screen title="Workouts">
      <T c={mutedFg(0.8)}>Workouts is on its way to the app.</T>
    </Screen>
  )
}
