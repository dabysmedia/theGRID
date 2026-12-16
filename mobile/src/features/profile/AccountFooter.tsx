/** Session controls at the foot of Settings. PIN users can still switch profiles here. */
import Constants from "expo-constants"
import { LogOut, Users } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import { useAccountStatus } from "~/features/auth/account"
import { DeleteAccount, deleteProofFor } from "~/features/auth/AccountSettings"
import { panel, glassControl } from "~/features/hub/glass"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { ProfileSwitcher } from "~/features/profile/ProfileSwitcher"
import { Disclosure, Panel } from "~/features/profile/ui"
import { useAuthFlags } from "~/session/AuthConfig"
import { useSession, useUser } from "~/session/SessionContext"
import { colors, mutedFg, radius, sp, wash } from "~/theme"
import { Button } from "~/ui/Button"
import { T } from "~/ui/Text"

export function AccountFooter() {
  const user = useUser()
  const { signOut } = useSession()
  const { accountLogin, legacyPinLogin } = useAuthFlags()
  const { status } = useAccountStatus()
  const account = status?.account ?? null
  const [leaving, setLeaving] = useState(false)
  const version = Constants.expoConfig?.version

  return (
    <View style={styles.foot} accessibilityLabel="Account">
      <T v="hudLabel" style={styles.label}>
        Account
      </T>
      {legacyPinLogin ? (
        <Disclosure lazy title="Switch profile" description="Other profiles on this device" icon={Users}>
          <ProfileSwitcher hideSignOut />
        </Disclosure>
      ) : null}

      <Panel style={styles.signedIn}>
        <View style={styles.who}>
          <ProfileAvatar user={user} />
          <View style={styles.whoText}>
            <T v="xs" c={colors.mutedForeground}>
              Signed in as
            </T>
            <T v="sm" w="semibold" numberOfLines={1} selectable>
              {account?.email ?? user.name}
            </T>
          </View>
        </View>
        <Button
          variant="outline"
          icon={LogOut}
          style={styles.signOut}
          color={colors.foreground}
          loading={leaving}
          onPress={() => {
            setLeaving(true)
            void signOut()
          }}
        >
          Sign out
        </Button>
      </Panel>

      {/* When Account is available it already includes the deletion flow. */}
      {status && !accountLogin ? (
        <View style={styles.danger}>
          <DeleteAccount proof={deleteProofFor(account)} />
        </View>
      ) : null}

      <T v="hudCaption" style={styles.version}>
        theGRID{version ? ` ${version}` : ""}
      </T>
    </View>
  )
}

const styles = StyleSheet.create({
  foot: { gap: sp(3), marginTop: sp(2) },
  label: { paddingHorizontal: sp(1) },
  signedIn: { ...panel, backgroundColor: "transparent", padding: sp(4), gap: sp(4) },
  signOut: { ...glassControl("#adbcc9"), borderRadius: radius.full },
  who: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  whoText: { flex: 1, minWidth: 0 },
  danger: {
    padding: sp(4),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: wash(colors.destructive, 18),
    backgroundColor: wash(colors.destructive, 3),
  },
  version: { textAlign: "center", color: mutedFg(0.45), marginTop: sp(2) },
})
