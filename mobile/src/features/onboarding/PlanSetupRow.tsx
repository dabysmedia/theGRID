/**
 * Profile → Program → Plan setup: runs the setup wizard again. Port of the
 * button at the top of the web's ProfilePanel program tab (it fires
 * `grid:onboarding-open`; here, `openPlanSetup`).
 */
import { ChevronRight, ListChecks } from "lucide-react-native"
import { StyleSheet, View } from "react-native"

import { openPlanSetup } from "~/features/onboarding/store"
import { IconChip, Panel, SectionDescription, SectionTitle } from "~/features/profile/ui"
import { mutedFg, sp } from "~/theme"
import { Press } from "~/ui/Press"

export function PlanSetupRow() {
  return (
    <Panel>
      <Press
        onPress={openPlanSetup}
        feedback="light"
        pressedScale={0.985}
        accessibilityLabel="Plan setup. Redo your phase, calories, macros and training in one pass"
        style={styles.row}
      >
        <IconChip icon={ListChecks} tone="primary" />
        <View style={styles.text}>
          <SectionTitle>Plan setup</SectionTitle>
          <SectionDescription style={styles.description}>
            Redo your phase, calories, macros and training in one pass
          </SectionDescription>
        </View>
        <ChevronRight size={sp(4)} color={mutedFg(0.7)} strokeWidth={2} />
      </Press>
    </Panel>
  )
}

const styles = StyleSheet.create({
  // The disclosure header's layout, so the row lines up with the cards under it.
  row: { flexDirection: "row", alignItems: "center", gap: sp(3), padding: sp(4) },
  text: { flex: 1, minWidth: 0 },
  description: { marginTop: sp(0.5) },
})
