/**
 * The Program tab's "Account" block: everyone on this server, switching to
 * another profile with its PIN, adding a new one, and locking the current
 * profile. Port of `ProfileSwitcher` and `CreateProfileForm` in
 * src/components/ProfileSwitcher.tsx.
 */
import { Check, Lock, LogOut, Plus, UserCircle } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import type { Profile } from "~/api/session"
import { apiSend, useApi } from "~/data/query"
import { messageOf } from "~/features/profile/data"
import { Reveal, ToneLayer, useHeld } from "~/features/profile/motion"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import {
  Btn,
  Enter,
  FieldLabel,
  Input,
  NoteReveal,
  SectionDescription,
  SectionHeading,
  leading,
  text,
} from "~/features/profile/ui"
import { useSession, useUser } from "~/session/SessionContext"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"

function CreateProfileForm({ onClose }: { onClose: () => void }) {
  const { restore } = useSession()
  const [name, setName] = useState("")
  const [pin, setPin] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")

  async function submit() {
    if (submitting) return
    const trimmed = name.trim()
    if (!trimmed) {
      setError("Enter a name for this profile.")
      return
    }
    setError("")
    setSubmitting(true)
    try {
      // The server signs the new profile in; reading the session back switches the app to it.
      await apiSend("POST", "/api/users", { name: trimmed, pin })
      haptic("success")
      await restore()
    } catch (caught) {
      haptic("error")
      setError(messageOf(caught, "Could not create profile.", "Could not reach the server. Try again."))
      setSubmitting(false)
    }
  }

  return (
    <View style={[styles.card, styles.form]}>
      <SectionHeading icon={Plus} title="New profile" description="Pick a name and a PIN to lock it with." />
      <View style={styles.field}>
        <FieldLabel>Profile name</FieldLabel>
        <Input
          value={name}
          onChangeText={setName}
          maxLength={40}
          autoCorrect={false}
          autoFocus
          editable={!submitting}
          accessibilityLabel="Profile name"
        />
      </View>
      <View style={styles.field}>
        <FieldLabel>PIN (4–8 digits)</FieldLabel>
        <Input
          value={pin}
          onChangeText={(value) => setPin(value.replace(/\D/g, ""))}
          keyboardType="number-pad"
          secureTextEntry
          maxLength={8}
          editable={!submitting}
          onSubmitEditing={() => void submit()}
          accessibilityLabel="PIN, 4 to 8 digits"
        />
      </View>
      <NoteReveal kind="error" text={error} size={text.xs} gap={FORM_GAP} />
      <View style={styles.formActions}>
        <Btn onPress={() => void submit()} busy={submitting} style={styles.grow}>
          {submitting ? "Creating…" : "Create profile"}
        </Btn>
        <Btn variant="outline" onPress={onClose} disabled={submitting}>
          Cancel
        </Btn>
      </View>
    </View>
  )
}

export function ProfileSwitcher() {
  const user = useUser()
  const { unlock, signOut } = useSession()
  const profiles = useApi<Profile[]>("/api/users")
  const users = profiles.data ?? [user]
  const [pinPrompt, setPinPrompt] = useState<Profile | null>(null)
  const [pin, setPin] = useState("")
  const [pinError, setPinError] = useState("")
  const [unlocking, setUnlocking] = useState(false)
  const [creating, setCreating] = useState(false)
  // Held so the prompt folds away with its name still on it; each opening
  // mounts it afresh, so the PIN field takes focus again as it always has.
  const prompt = useHeld(pinPrompt)
  const [promptOpens, setPromptOpens] = useState(0)

  function select(profile: Profile) {
    if (profile.id === user.id) return
    setPinError("")
    setPin("")
    setPinPrompt(profile)
    if (pinPrompt?.id !== profile.id) setPromptOpens((count) => count + 1)
  }

  async function handleUnlock() {
    if (!pinPrompt || unlocking) return
    setUnlocking(true)
    try {
      // Signs the other profile in and re-reads the session: the whole app follows.
      await unlock(pinPrompt.id, pin)
      haptic("success")
    } catch (caught) {
      haptic("error")
      setPinError(messageOf(caught, "Wrong PIN", "Network error"))
      setUnlocking(false)
    }
  }

  // Adding a profile swaps the list for the form in place.
  return (
    <Swap swapKey={creating}>
      {creating ? (
        <CreateProfileForm onClose={() => setCreating(false)} />
      ) : (
        <View style={styles.switcher}>
          <SectionHeading
            icon={UserCircle}
            title="Profiles"
            description={`${users.length} on this device`}
            trailing={
              <Btn
                size="sm"
                icon={Plus}
                onPress={() => {
                  setPinPrompt(null)
                  setPin("")
                  setCreating(true)
                }}
              >
                Add profile
              </Btn>
            }
          />

          <View style={styles.list}>
            {users.map((profile) => {
              const isActive = profile.id === user.id
              return (
                <Press
                  key={profile.id}
                  onPress={() => select(profile)}
                  accessibilityLabel={isActive ? `${profile.name}, active profile` : `Switch to ${profile.name}`}
                  accessibilityState={{ selected: isActive }}
                  pressedScale={0.985}
                  style={[styles.card, styles.cardClear, styles.row]}
                >
                  {/* `.ui-press`: the row being unlocked lifts its tint (180ms). */}
                  <ToneLayer
                    on={pinPrompt?.id === profile.id}
                    off={isActive ? CARD_SELECTED : CARD_IDLE}
                    onTone={CARD_PROMPTED}
                    radius={radius.xl}
                  />
                  <ProfileAvatar user={profile} />
                  <T size={text.sm} w="semibold" style={styles.name}>
                    {profile.name}
                  </T>
                  {isActive ? (
                    <View style={styles.active}>
                      <Check size={sp(3)} color={colors.primary} strokeWidth={2} />
                      <T size={px(11)} w="medium" c={colors.primary} style={{ lineHeight: leading.snug(px(11)) }}>
                        Active
                      </T>
                    </View>
                  ) : (
                    <Lock size={sp(3.5)} color={mutedFg(0.5)} strokeWidth={2} />
                  )}
                </Press>
              )
            })}
          </View>

          <Btn variant="outline" icon={LogOut} color={colors.mutedForeground} onPress={() => void signOut()}>
            Lock {user.name}&apos;s profile
          </Btn>

          {/* `ui-view-enter`: the PIN card rises in (6pt, 280ms) as its space opens. */}
          <Reveal open={pinPrompt != null} gap={SWITCHER_GAP}>
            {prompt ? (
              <Enter key={`${prompt.id}-${promptOpens}`} distance={6} duration={280} style={[styles.card, styles.prompt]}>
                <View style={styles.promptHead}>
                  <Lock size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2} />
                  <SectionDescription style={styles.grow}>
                    Enter PIN for{" "}
                    <T size={text.xs} w="semibold" c={fg(1)} style={{ lineHeight: leading.relaxed(text.xs) }}>
                      {prompt.name}
                    </T>
                  </SectionDescription>
                </View>
                <View style={styles.promptRow}>
                  <Input
                    value={pin}
                    onChangeText={(value) => {
                      setPin(value.replace(/\D/g, ""))
                      setPinError("")
                    }}
                    onSubmitEditing={() => void handleUnlock()}
                    keyboardType="number-pad"
                    secureTextEntry
                    maxLength={8}
                    placeholder="PIN"
                    autoFocus
                    editable={!unlocking}
                    invalid={Boolean(pinError)}
                    accessibilityLabel={`PIN for ${prompt.name}`}
                    style={styles.grow}
                  />
                  <Btn onPress={() => void handleUnlock()} busy={unlocking} style={styles.promptButton}>
                    Unlock
                  </Btn>
                  <Btn
                    variant="ghost"
                    color={colors.mutedForeground}
                    disabled={unlocking}
                    onPress={() => {
                      setPinPrompt(null)
                      setPin("")
                      setPinError("")
                    }}
                    style={styles.promptCancel}
                  >
                    Cancel
                  </Btn>
                </View>
                <NoteReveal kind="error" text={pinError} size={text.xs} gap={PROMPT_GAP} />
              </Enter>
            ) : null}
          </Reveal>
        </View>
      )}
    </Swap>
  )
}

const SWITCHER_GAP = sp(4)
const PROMPT_GAP = sp(3)
const FORM_GAP = sp(4)
const CARD_IDLE = { borderColor: white(0.1), backgroundColor: white(0.025) }
const CARD_SELECTED = { borderColor: alpha(colors.primary, 0.35), backgroundColor: alpha(colors.primary, 0.07) }
const CARD_PROMPTED = { borderColor: white(0.2), backgroundColor: white(0.05) }

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  switcher: { gap: SWITCHER_GAP },
  card: { borderRadius: radius.xl, borderWidth: 1, borderColor: white(0.1), backgroundColor: white(0.025) },
  // A row's visible outline and fill are its ToneLayer's.
  cardClear: { borderColor: "transparent", backgroundColor: "transparent" },
  list: { gap: sp(2), padding: sp(1) },
  row: { flexDirection: "row", alignItems: "center", gap: sp(3), paddingHorizontal: sp(3.5), paddingVertical: sp(3) },
  name: { flex: 1, minWidth: 0, lineHeight: rem(1.25) },
  active: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    borderRadius: radius.full,
    backgroundColor: alpha(colors.primary, 0.1),
    paddingHorizontal: sp(2),
    paddingVertical: sp(0.5),
  },
  prompt: { padding: sp(4), gap: PROMPT_GAP },
  promptHead: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  promptRow: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  promptButton: { minHeight: sp(10), paddingHorizontal: sp(4) },
  promptCancel: { minHeight: sp(10), paddingHorizontal: sp(3) },
  form: { padding: sp(4), gap: FORM_GAP },
  field: { gap: sp(1.5) },
  formActions: { flexDirection: "row", gap: sp(2) },
})
