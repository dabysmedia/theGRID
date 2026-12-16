/**
 * One trophy, up close: big enough to turn in your hand (TiltTrophy), what it is, when it was won
 * or how close it is, and pinning it to the front of your trophy case (or unpinning it). With
 * three pinned already, it asks which one to swap out.
 */
import { Check, Pin, PinOff, Repeat2, X } from "lucide-react-native"
import { useEffect, useState } from "react"
import { Image, Modal, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"

import { FORM_LABEL, formatTrophyProgress, SERIES_META, SHOWCASE_SIZE, TIER_LABEL, trophyById } from "@/lib/trophies"

import { barSheen, glassControl, LIME_INK, panel } from "~/features/hub/glass"
import { progressOf, useMarkSeen, useSetShowcase, type TrophyEntry } from "~/features/trophies/data"
import { TiltTrophy } from "~/features/trophies/TiltTrophy"
import { METALS, Trophy } from "~/features/trophies/Trophy"
import { Reveal, useHeld } from "~/features/profile/motion"
import { alpha, colors, mutedFg, radius, rem, sp, ui, white } from "~/theme"
import { Button } from "~/ui/Button"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

export function TrophyViewer({
  entry,
  showcase,
  onClose,
  readOnly = false,
}: {
  entry: TrophyEntry | null
  /** The ids pinned to the front of the case, in order. */
  showcase: string[]
  onClose: () => void
  /** Someone else's trophy: nothing to pin, nothing to mark seen. */
  readOnly?: boolean
}) {
  // Held so it fades away still showing the trophy.
  const shown = useHeld(entry)
  // Whether this opening is its first: read once as it opens, so marking it seen doesn't stop the spin.
  const [reveal, setReveal] = useState(false)
  const [opens, setOpens] = useState(0)
  const markSeen = useMarkSeen()
  useEffect(() => {
    if (!entry) return
    setReveal(entry.state.isNew)
    setOpens((count) => count + 1)
    if (entry.state.isNew && !readOnly) markSeen(entry.trophy.id)
    // Only a new trophy opening counts, not its state changing while open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry?.trophy.id])

  return (
    <Modal visible={entry != null} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={styles.fill}>
        <SafeAreaProvider>
          <View style={styles.backdrop}>
            <Image source={require("../../../assets/hub-graphite.png")} style={styles.texture} resizeMode="stretch" accessible={false} />
            <Press onPress={onClose} style={StyleSheet.absoluteFill} accessibilityLabel="Close trophy" feedback={false} pressedScale={1} />
            {shown ? <Body key={opens} entry={shown} showcase={showcase} reveal={reveal} onClose={onClose} readOnly={readOnly} /> : null}
          </View>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </Modal>
  )
}

function Body({
  entry,
  showcase,
  reveal,
  onClose,
  readOnly,
}: {
  entry: TrophyEntry
  showcase: string[]
  reveal: boolean
  onClose: () => void
  readOnly: boolean
}) {
  const { trophy, state } = entry
  const { width, height } = useWindowDimensions()
  const fullSize = Math.min(width * 0.58, height * 0.265, 248)
  const series = SERIES_META[trophy.series]
  const metal = METALS[trophy.tier]
  const setShowcase = useSetShowcase()
  const [choosing, setChoosing] = useState(false)
  // Choosing which one makes room: this one steps back to give the choices space.
  const size = choosing ? fullSize * 0.7 : fullSize
  const [busy, setBusy] = useState(false)
  const onCard = showcase.includes(trophy.id)
  const full = showcase.length >= SHOWCASE_SIZE
  const earnedOn = state.earnedAt
    ? new Date(state.earnedAt).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })
    : null

  async function save(ids: string[]) {
    setBusy(true)
    const ok = await setShowcase(ids)
    setBusy(false)
    if (ok) {
      haptic("success")
      setChoosing(false)
    }
  }

  return (
    <SafeAreaView style={styles.body} pointerEvents="box-none" edges={["top", "bottom"]}>
      <View style={styles.top} pointerEvents="box-none">
        <Press onPress={onClose} accessibilityLabel="Close" style={styles.close} hitSlop={8}>
          <X size={sp(4.5)} color={colors.foreground} strokeWidth={2} />
        </Press>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.center}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View style={styles.eyebrow}>
          <View style={[styles.dot, { backgroundColor: state.earned ? metal.mid : mutedFg(0.5) }]} />
          <T v="hudChip" numberOfLines={1} adjustsFontSizeToFit style={styles.category} c={state.earned ? metal.light : colors.mutedForeground}>
            {series.label} · {TIER_LABEL[trophy.tier]} {FORM_LABEL[trophy.form].toLowerCase()}
          </T>
        </View>

        <TiltTrophy trophy={trophy} earned={state.earned} progress={progressOf(state)} size={size} reveal={reveal && state.earned} />

        <View style={styles.text}>
          {reveal && state.earned ? (
            <T v="hudChip" c={colors.primary} style={styles.unlocked}>
              Unlocked
            </T>
          ) : null}
          <T size={rem(1.875)} w="semibold" c="#f4f7fb" style={styles.name} accessibilityRole="header">
            {trophy.name}
          </T>
          <T v="sm" c="#b2bdc8" style={styles.description}>
            {trophy.description}
          </T>
        </View>

        {state.earned ? (
          <T v="xs" c="#98a5b0">
            Earned {earnedOn}
          </T>
        ) : (
          <View style={styles.progress} accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progressOf(state) * 100) }}>
            <View style={styles.track}>
              <View style={[styles.fill2, { width: `${progressOf(state) * 100}%`, backgroundColor: series.ribbon[1] }]} />
            </View>
            <T v="xs" c={colors.mutedForeground} tabular>
              {formatTrophyProgress(trophy, state.current)}
            </T>
          </View>
        )}

        {state.earned && !readOnly ? (
          <View style={styles.actions}>
            {onCard ? (
              <View style={styles.row}>
                <View style={styles.onCard}>
                  <Check size={sp(3.5)} color={colors.primary} strokeWidth={2.4} />
                  <T v="sm" w="medium" c={colors.primary}>
                    Pinned to the front
                  </T>
                </View>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={PinOff}
                  color={colors.mutedForeground}
                  loading={busy}
                  onPress={() => void save(showcase.filter((id) => id !== trophy.id))}
                >
                  Unpin
                </Button>
              </View>
            ) : full ? (
              <Button variant="tinted" style={styles.cta} color={LIME_INK} icon={Repeat2} onPress={() => setChoosing((open) => !open)} disabled={busy}>
                Swap into the front
              </Button>
            ) : (
              <Button variant="tinted" style={styles.cta} color={LIME_INK} icon={Pin} loading={busy} onPress={() => void save([...showcase, trophy.id])}>
                Pin to the front
              </Button>
            )}
            {/* Full width: a reveal in a centred column would shrink to nothing. */}
            <View style={styles.stretch}>
              <Reveal open={choosing && !onCard} gap={sp(3)}>
                <View style={styles.swap}>
                  <T v="xs" c={colors.mutedForeground} style={styles.center2}>
                    Three fit at the front of your case. Which one makes room?
                  </T>
                  <View style={styles.swapRow}>
                    {showcase.map((id, slot) => {
                      const other = trophyById(id)
                      if (!other) return null
                      return (
                        <Press
                          key={id}
                          onPress={() => void save(showcase.map((current, i) => (i === slot ? trophy.id : current)))}
                          accessibilityLabel={`Swap out ${other.name}`}
                          style={styles.swapItem}
                          pressedScale={0.94}
                          disabled={busy}
                        >
                          <Trophy trophy={other} size={ui(58)} earned />
                          <T v="xs" c={colors.foreground} numberOfLines={1}>
                            {other.name}
                          </T>
                        </Press>
                      )
                    })}
                  </View>
                </View>
              </Reveal>
            </View>
          </View>
        ) : null}
      </ScrollView>

      <T v="hudCaption" style={styles.hint}>
        Drag to rotate
      </T>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: "#080b0e" },
  texture: { position: "absolute", width: "100%", height: "100%" },
  cta: { ...glassControl(LIME_INK, true), borderRadius: radius.full, paddingHorizontal: sp(6) },
  body: { flex: 1 },
  top: { flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: sp(4), paddingTop: sp(2) },
  close: {
    width: sp(10),
    height: sp(10),
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    ...glassControl("#94a6b6"),
  },
  scroll: { flex: 1 },
  center: { flexGrow: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: sp(6), paddingVertical: sp(4), gap: sp(4) },
  eyebrow: { flexDirection: "row", alignItems: "center", gap: sp(2), paddingHorizontal: sp(3), paddingVertical: sp(1.5), borderRadius: radius.full, borderWidth: 1, borderColor: white(0.09), backgroundColor: white(0.03) },
  category: { flexShrink: 1, letterSpacing: 1.1 },
  dot: { width: ui(6), height: ui(6), borderRadius: radius.full },
  text: { alignItems: "center", gap: sp(1.5) },
  unlocked: { letterSpacing: 2.4 },
  name: { letterSpacing: -1.1, textAlign: "center", lineHeight: rem(2.25) },
  description: { textAlign: "center", maxWidth: ui(300) },
  progress: { width: "70%", alignItems: "center", gap: sp(2) },
  track: { alignSelf: "stretch", height: sp(1.5), borderRadius: radius.full, backgroundColor: white(0.08), overflow: "hidden" },
  fill2: { ...barSheen, height: "100%", borderRadius: radius.full },
  actions: { alignSelf: "stretch", alignItems: "center", gap: sp(2) },
  row: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  onCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
    borderRadius: radius.full,
    backgroundColor: alpha(colors.primary, 0.1),
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.25),
  },
  swap: {
    alignSelf: "stretch",
    padding: sp(3),
    gap: sp(3),
    borderRadius: radius.xl,
    ...panel,
  },
  center2: { textAlign: "center" },
  stretch: { alignSelf: "stretch" },
  swapRow: { flexDirection: "row", justifyContent: "space-around" },
  swapItem: { alignItems: "center", gap: sp(1), flex: 1, minWidth: 0 },
  hint: { color: "#87949f", textAlign: "center", paddingBottom: sp(3) },
})
