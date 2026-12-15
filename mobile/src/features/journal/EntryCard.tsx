/**
 * One post on the timeline: who and when, the mood, the photos, the note and
 * the day's attached stats, with edit and delete for its owner, plus the
 * full-screen photo viewer a tapped photo opens. Port of `EntryCard` and `StatChips` in
 * src/app/journal/page.tsx.
 */
import { format } from "date-fns"
import { Image } from "expo-image"
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Gauge,
  MapPin,
  Moon,
  Pencil,
  Scale,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react-native"
import { memo, useState } from "react"
import { Modal, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"

import type { AttachedStats } from "@/lib/journal"

import {
  MOODS,
  formatDurationMins,
  formatRunDistanceMi,
  formatRunDuration,
  photoUri,
  type JournalEntry,
} from "~/features/journal/model"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { Enter } from "~/features/profile/ui"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

const PHOTO_RADIUS = rem(1.15)
const NOTE_SIZE = 13

type Chip = { key: string; icon: LucideIcon; label: string }

function chipsOf(stats: AttachedStats): Chip[] {
  const chips: Chip[] = []
  if (stats.run) {
    chips.push({
      key: "run",
      icon: MapPin,
      label: `${formatRunDistanceMi(stats.run.distance)} · ${formatRunDuration(stats.run.duration)}`,
    })
  }
  if (stats.calories) chips.push({ key: "calories", icon: Flame, label: `${stats.calories.total.toLocaleString()} kcal` })
  if (stats.steps) chips.push({ key: "steps", icon: Footprints, label: `${stats.steps.count.toLocaleString()} steps` })
  if (stats.weight) chips.push({ key: "weight", icon: Scale, label: `${stats.weight.value} ${stats.weight.unit}` })
  if (stats.sleep) chips.push({ key: "sleep", icon: Moon, label: formatDurationMins(stats.sleep.durationMins) })
  if (stats.water) chips.push({ key: "water", icon: Droplets, label: `${stats.water.amountOz} oz water` })
  if (stats.workouts) {
    chips.push({
      key: "workouts",
      icon: Dumbbell,
      label: `${stats.workouts.count} ${stats.workouts.count === 1 ? "workout" : "workouts"}`,
    })
  }
  if (stats.recovery) chips.push({ key: "recovery", icon: Activity, label: `${stats.recovery.score}/10 recovery` })
  if (stats.readiness) chips.push({ key: "readiness", icon: Gauge, label: `${stats.readiness.score} readiness` })
  return chips
}

/** The day's attached numbers, two to a row between hairlines. */
function StatChips({ stats }: { stats: AttachedStats }) {
  const chips = chipsOf(stats)
  if (chips.length === 0) return null
  const rows: Chip[][] = []
  for (let i = 0; i < chips.length; i += 2) rows.push(chips.slice(i, i + 2))
  return (
    <View style={styles.chips} accessible accessibilityLabel={`Day signals: ${chips.map((c) => c.label).join(", ")}`}>
      {rows.map((row) => (
        <View key={row[0].key} style={styles.chipRow}>
          {row.map((chip, index) => (
            <View key={chip.key} style={[styles.chip, index === 0 ? styles.chipLeft : styles.chipRight]}>
              <chip.icon size={sp(3)} color={alpha(colors.primary, 0.75)} strokeWidth={2} />
              <T size={px(10)} w="medium" tabular c={mutedFg(0.65)} numberOfLines={1} style={styles.chipLabel}>
                {chip.label}
              </T>
            </View>
          ))}
          {row.length === 1 ? <View style={styles.chipSpacer} /> : null}
        </View>
      ))}
    </View>
  )
}

function Photo({
  url,
  label,
  onOpen,
  style,
}: {
  url: string
  label: string
  onOpen: (url: string) => void
  style: StyleProp<ViewStyle>
}) {
  return (
    <Press
      onPress={() => onOpen(url)}
      accessibilityRole="imagebutton"
      accessibilityLabel={label}
      pressedScale={1}
      pressedOpacity={0.85}
      style={[styles.photo, style]}
    >
      <Image source={{ uri: photoUri(url) }} style={styles.fill} contentFit="cover" transition={200} accessibilityIgnoresInvertColors />
    </Press>
  )
}

/** The photo block: one wide frame, or squares two to a row (three: one tall beside two). */
function PhotoGrid({ images, author, onOpen }: { images: string[]; author: string; onOpen: (url: string) => void }) {
  const label = (i: number) => `View image ${i + 1}: ${author} progress photo`
  if (images.length === 1) {
    return (
      <Enter style={styles.photos} distance={6} delay={120}>
        <Photo url={images[0]} label={label(0)} onOpen={onOpen} style={styles.photoWide} />
      </Enter>
    )
  }
  if (images.length === 3) {
    return (
      <Enter style={[styles.photos, styles.photoRow]} distance={6} delay={120}>
        <Photo url={images[0]} label={label(0)} onOpen={onOpen} style={styles.photoTall} />
        <View style={styles.photoColumn}>
          <Photo url={images[1]} label={label(1)} onOpen={onOpen} style={styles.photoSquare} />
          <Photo url={images[2]} label={label(2)} onOpen={onOpen} style={styles.photoSquare} />
        </View>
      </Enter>
    )
  }
  const rows: number[][] = []
  for (let i = 0; i < images.length; i += 2) rows.push(i + 1 < images.length ? [i, i + 1] : [i])
  return (
    <Enter style={[styles.photos, styles.photoRows]} distance={6} delay={120}>
      {rows.map((row) => (
        <View key={row[0]} style={styles.photoRow}>
          {row.map((i) => (
            <Photo key={i} url={images[i]} label={label(i)} onOpen={onOpen} style={styles.photoCell} />
          ))}
          {row.length === 1 ? <View style={styles.photoCellSpacer} /> : null}
        </View>
      ))}
    </Enter>
  )
}

/** A photo on its own, over a dimmed screen. Tap anywhere to close. */
export function Lightbox({ url, onClose }: { url: string | null; onClose: () => void }) {
  return (
    <Modal visible={url !== null} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <SafeAreaProvider>
        <Pressable style={styles.lightbox} onPress={onClose} accessibilityLabel="Close photo" accessibilityRole="button">
          {url ? (
            <Image source={{ uri: photoUri(url) }} style={styles.lightboxImage} contentFit="contain" accessibilityIgnoresInvertColors />
          ) : null}
          <SafeAreaView style={styles.lightboxChrome} pointerEvents="box-none">
            <Press onPress={onClose} accessibilityLabel="Close" style={styles.lightboxClose} hitSlop={8}>
              <X size={sp(5)} color={colors.white} strokeWidth={2} />
            </Press>
          </SafeAreaView>
        </Pressable>
      </SafeAreaProvider>
    </Modal>
  )
}

export const EntryCard = memo(function EntryCard({
  entry,
  isOwner,
  onEdit,
  onDelete,
  onOpenPhoto,
}: {
  entry: JournalEntry
  isOwner: boolean
  onEdit: (entry: JournalEntry) => void
  onDelete: (id: string) => void
  onOpenPhoto: (url: string) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const isLong = entry.content.length > 200
  const mood = MOODS.find((m) => m.value === entry.mood)
  const author = entry.user
  const when = `${format(new Date(entry.date), "MMM d, yyyy")} · ${format(new Date(entry.createdAt), "h:mm a")}`

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.who}>
          {author ? <ProfileAvatar user={{ ...author, avatarUrl: author.avatarUrl ?? null }} size="sm" noPhotoStyle="color" /> : null}
          <View style={styles.whoText}>
            {author ? (
              <T size={px(12)} w="semibold" c={fg(0.9)} numberOfLines={1} style={styles.name}>
                {author.name}
              </T>
            ) : null}
            <T v="hudCaption" c={mutedFg(0.5)} style={styles.when}>
              {when}
            </T>
          </View>
        </View>
        <View style={styles.actions}>
          {mood ? (
            <View style={styles.mood} accessible accessibilityLabel={`Mood: ${mood.label}`}>
              <mood.icon size={sp(3.5)} color={mood.color} strokeWidth={2} />
            </View>
          ) : null}
          {isOwner ? (
            <>
              <Press onPress={() => onEdit(entry)} accessibilityLabel="Edit entry" style={styles.action} pressedOpacity={0.6}>
                <Pencil size={sp(3.5)} color={mutedFg(0.45)} strokeWidth={2} />
              </Press>
              <Press onPress={() => onDelete(entry.id)} accessibilityLabel="Delete entry" style={styles.action} pressedOpacity={0.6}>
                <Trash2 size={sp(3.5)} color={colors.destructive} strokeWidth={2} />
              </Press>
            </>
          ) : null}
        </View>
      </View>

      {entry.images.length > 0 ? (
        <PhotoGrid images={entry.images} author={author?.name ?? "Profile"} onOpen={onOpenPhoto} />
      ) : null}

      <View style={entry.images.length > 0 ? styles.bodyAfterPhotos : styles.body}>
        {entry.content ? (
          <View>
            <T size={NOTE_SIZE} c={fg(0.82)} numberOfLines={!expanded && isLong ? 3 : undefined} style={styles.note}>
              {entry.content}
            </T>
            {isLong ? (
              <Press
                onPress={() => setExpanded((v) => !v)}
                accessibilityState={{ expanded }}
                style={styles.more}
                hitSlop={10}
                pressedOpacity={0.6}
              >
                {expanded ? (
                  <ChevronUp size={sp(3)} color={alpha(colors.primary, 0.75)} strokeWidth={2} />
                ) : (
                  <ChevronDown size={sp(3)} color={alpha(colors.primary, 0.75)} strokeWidth={2} />
                )}
                <T v="hudMicro" c={alpha(colors.primary, 0.75)}>
                  {expanded ? "Show less" : "Show more"}
                </T>
              </Press>
            ) : null}
          </View>
        ) : null}
        <StatChips stats={entry.attachedStats} />
      </View>
    </View>
  )
})

const styles = StyleSheet.create({
  fill: { ...absoluteFill },
  card: { paddingVertical: sp(5), borderBottomWidth: 1, borderBottomColor: white(0.065) },
  head: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: sp(3) },
  who: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(2.5) },
  whoText: { flex: 1, minWidth: 0 },
  name: { letterSpacing: px(12) * 0.025 },
  when: { marginTop: sp(0.5), letterSpacing: 0 },
  actions: { flexDirection: "row", alignItems: "center", gap: sp(1) },
  mood: { marginRight: sp(1) },
  action: { width: sp(11), height: sp(11), borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  photos: { marginTop: sp(3), borderRadius: PHOTO_RADIUS, overflow: "hidden", backgroundColor: "rgba(0, 0, 0, 0.2)" },
  photo: { overflow: "hidden", backgroundColor: white(0.025) },
  photoWide: { aspectRatio: 16 / 11 },
  photoRows: { gap: 1 },
  photoRow: { flexDirection: "row", gap: 1 },
  photoCell: { flex: 1, aspectRatio: 1 },
  photoCellSpacer: { flex: 1 },
  photoTall: { flex: 1 },
  photoColumn: { flex: 1, gap: 1 },
  photoSquare: { aspectRatio: 1 },
  body: { paddingTop: sp(3) },
  bodyAfterPhotos: { paddingTop: sp(3.5) },
  note: { lineHeight: Math.round(NOTE_SIZE * 1.65 * 100) / 100 },
  more: { marginTop: sp(1.5), flexDirection: "row", alignItems: "center", gap: sp(1), alignSelf: "flex-start" },
  chips: { marginTop: sp(3), borderTopWidth: 1, borderBottomWidth: 1, borderColor: white(0.055) },
  chipRow: { flexDirection: "row" },
  chip: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(2), paddingVertical: sp(2.5) },
  chipLeft: { paddingRight: sp(2) },
  chipRight: { paddingLeft: sp(3), borderLeftWidth: 1, borderLeftColor: white(0.05) },
  chipSpacer: { flex: 1 },
  chipLabel: { flexShrink: 1, letterSpacing: px(10) * 0.025 },
  lightbox: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0, 0, 0, 0.88)" },
  lightboxImage: { width: "95%", height: "90%" },
  lightboxChrome: { ...absoluteFill, alignItems: "flex-end" },
  lightboxClose: {
    marginTop: sp(4),
    marginRight: sp(4),
    width: sp(9),
    height: sp(9),
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0, 0, 0, 0.5)",
  },
})
