/**
 * Stands in for the web hub's links into the Workouts screen (starting a
 * session or a routine, the routine builder), which is not in the app yet.
 * The controls keep the web's labels; this sheet says where they will lead.
 */
import { Dumbbell } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import { alpha, mutedFg, sp } from "~/theme"
import { Button } from "~/ui/Button"
import { Sheet } from "~/ui/Sheet"

import { T } from "./Text"
import { LIME, LIME_300 } from "./palette"

/** Which control was pressed: names the sheet and what it would have opened. */
export type WorkoutAction =
  | { kind: "start-free" }
  | { kind: "start-planned"; name: string }
  | { kind: "start-routine"; name: string }
  | { kind: "new-routine" }
  | { kind: "edit-routine"; name: string }

function describe(action: WorkoutAction): { title: string; subtitle?: string; body: string } {
  switch (action.kind) {
    case "start-free":
      return {
        title: "Start training",
        body: "Starting and running a workout is coming to the app.",
      }
    case "start-planned":
      return {
        title: "Start scheduled workout",
        subtitle: action.name,
        body: "Starting and running a scheduled workout is coming to the app.",
      }
    case "start-routine":
      return {
        title: "Start routine",
        subtitle: action.name,
        body: "Starting and running a routine is coming to the app.",
      }
    case "new-routine":
      return {
        title: "New routine",
        body: "The routine builder is coming to the app.",
      }
    case "edit-routine":
      return {
        title: "Edit routine",
        subtitle: action.name,
        body: "The routine builder is coming to the app.",
      }
  }
}

export function WorkoutComingSheet({ action, onClose }: { action: WorkoutAction | null; onClose: () => void }) {
  // Keep the last action's words on the sheet while it slides away.
  const [shown, setShown] = useState(action)
  if (action && action !== shown) setShown(action)
  const copy = shown ? describe(shown) : null
  return (
    <Sheet
      open={action != null}
      onClose={onClose}
      title={copy?.title ?? "Workouts"}
      subtitle={copy?.subtitle}
      accent={LIME}
      footer={
        <Button variant="outline" onPress={onClose}>
          Close
        </Button>
      }
    >
      <View style={styles.row}>
        <View style={styles.icon}>
          <Dumbbell size={sp(5)} color={alpha(LIME_300, 0.8)} strokeWidth={2} />
        </View>
        <View style={styles.text}>
          <T v="sm" w="semibold">
            The workout screen is coming to the app
          </T>
          <T v="sm" c={mutedFg(0.85)}>
            {copy?.body ?? ""} Use the web app for now; anything you log there shows up here.
          </T>
        </View>
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: sp(3) },
  icon: {
    width: sp(11),
    height: sp(11),
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: alpha(LIME_300, 0.15),
    backgroundColor: alpha(LIME, 0.06),
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1, minWidth: 0, gap: sp(1) },
})
