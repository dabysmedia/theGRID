/**
 * The bell's tray: what's waiting, dropped down from the hub's header over the feed (a tap
 * outside, the bell again or Android's back puts it away). The week still to plan ("3 workouts
 * to plan this week"), each plan that didn't happen with where it can go (move it to an open
 * day, trade days with another session, or let it go), and community invites. Nothing here costs a
 * grade: a missed plan only asks where it should go, and a week's leftovers go quietly once it's over.
 *
 * Glass, not a card: Liquid Glass on iOS 26 (a frosted blur elsewhere), over a light dim so the
 * hub shows through it. Built on its first opening and kept, folded away, after that.
 */
import { format } from "date-fns"
import { ArrowLeftRight, Bell, CalendarRange, Check, MoveRight, Trash2 } from "lucide-react-native"
import { useEffect, useState, type ReactNode } from "react"
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native"
import Animated, { useAnimatedStyle } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { cardioPlanText, type InboxItem, type PlanMode } from "@/lib/week-plan"

import { communitiesApi, useCommunityAction } from "~/features/communities/api"
import { InviteRow } from "~/features/communities/CommunityBar"
import { CommunityTile } from "~/features/communities/CommunityTile"
import { ColorLayer } from "~/features/hub/areas/grade/parts"
import { LIME, LIME_150, LIME_300 } from "~/features/hub/areas/training/palette"
import { HUB_BAR, hubBellSpot } from "~/features/hub/HubHeader"
import { useInbox, useInboxActions } from "~/features/inbox/data"
import { inboxTray, useInboxTrayOpen } from "~/features/inbox/tray"
import { planWeek } from "~/features/plan/planWeek"
import { useFriendActions, useOpenPerson } from "~/features/profile/friends"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { Btn, Note, SectionDescription, SectionTitle } from "~/features/profile/ui"
import { parseDayKey } from "~/state/ActiveDate"
import { alpha, colors, fg, mutedFg, px, radius, sp, white } from "~/theme"
import { Segmented } from "~/ui/Field"
import { Glass } from "~/ui/Glass"
import { absoluteFill } from "~/ui/layout"
import { easeOut, enter, exit, layout, useTimedValue } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/** The tray's widest, and its gap to the screen's edges. */
const MAX_WIDTH = sp(88)
const EDGE = sp(3)
/** How far up it starts as it drops. A number, for the worklet. */
const DROP = sp(3)
const RADIUS = radius["2xl"] * 1.2

export function InboxTray() {
  const open = useInboxTrayOpen()
  const [built, setBuilt] = useState(open)
  if (open && !built) setBuilt(true)
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const shown = useTimedValue(open ? 1 : 0, { duration: open ? 300 : 200, easing: easeOut })

  useEffect(() => {
    if (!open) return
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      inboxTray.close()
      return true
    })
    return () => subscription.remove()
  }, [open])

  const bell = hubBellSpot(width, insets.top)
  const trayWidth = Math.min(MAX_WIDTH, width - 2 * EDGE)
  const top = insets.top + HUB_BAR
  // It grows out of the bell: the bell's centre, measured from the tray's left edge.
  const origin = Math.min(trayWidth, bell.x + bell.size / 2 - (width - EDGE - trayWidth))

  const backdrop = useAnimatedStyle(() => ({ opacity: shown.value }))
  // From just under the bell, a touch small, to its place. No opacity here: the glass fades itself.
  const tray = useAnimatedStyle(() => ({
    transform: [{ translateY: -DROP * (1 - shown.value) }, { scale: 0.92 + 0.08 * shown.value }],
  }))
  const fade = useAnimatedStyle(() => ({ opacity: Math.min(1, shown.value * 1.5) }))

  if (!built) return null
  // Two layers, on either side of the header (zIndex 50): the dim goes under it, so the header's
  // buttons stay lit and the bell can put the tray away again; the tray goes over it, clear of its blur.
  return (
    <>
      <Animated.View style={[styles.backdrop, backdrop]} pointerEvents={open ? "auto" : "none"}>
        <Pressable style={absoluteFill} onPress={inboxTray.close} accessibilityLabel="Close the inbox" accessibilityRole="button" />
      </Animated.View>
      <Animated.View
        style={[styles.tray, { top, right: EDGE, width: trayWidth, transformOrigin: [origin, 0, 0] }, tray]}
        pointerEvents={open ? "box-none" : "none"}
        accessibilityViewIsModal={open}
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? "auto" : "no-hide-descendants"}
      >
        <Animated.View style={[absoluteFill, styles.shadow, fade]} pointerEvents="none" />
        <Glass radius={RADIUS} visible={open} style={styles.panel}>
          <Animated.View style={fade}>
            <ScrollView
              style={{ maxHeight: Math.max(sp(60), (height - top - insets.bottom) * 0.78) }}
              contentContainerStyle={styles.content}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <TrayContent />
            </ScrollView>
          </Animated.View>
        </Glass>
      </Animated.View>
    </>
  )
}

function TrayContent() {
  const inbox = useInbox()
  const actions = useInboxActions()
  const community = useCommunityAction()
  const joins = useCommunityAction()
  const friends = useFriendActions()
  const openPerson = useOpenPerson()
  const week = inbox.items.filter((item) => item.kind === "plan-week")
  const next = inbox.items.filter((item) => item.kind === "plan-next")
  const missed = inbox.items.filter((item): item is MissedItem => item.kind !== "plan-week" && item.kind !== "plan-next")

  return (
    <>
      <View style={styles.head}>
        <Bell size={sp(4)} color={colors.primary} strokeWidth={2} />
        <T v="sm" w="semibold" style={styles.headText} accessibilityRole="header">
          Inbox
        </T>
        <T size={px(11)} c={mutedFg(0.7)}>
          {inbox.loading ? "" : inbox.count === 0 ? "All caught up" : `${inbox.count} waiting`}
        </T>
      </View>

      {inbox.loading ? (
        <View style={styles.status}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : inbox.failed ? (
        <View style={styles.status}>
          <T v="xs" c={colors.mutedForeground}>
            Couldn’t load what’s waiting.
          </T>
          <Btn size="sm" variant="outline" onPress={inbox.refetch}>
            Retry
          </Btn>
        </View>
      ) : inbox.count === 0 ? (
        <Animated.View entering={enter.fade} style={styles.clear}>
          <View style={styles.clearMark}>
            <Check size={sp(4.5)} color={LIME_150} strokeWidth={2.4} />
          </View>
          <T v="xs" c={colors.mutedForeground} style={styles.clearText}>
            Nothing waiting. Your week is in hand.
          </T>
        </Animated.View>
      ) : null}

      {week.map((item) =>
        item.kind === "plan-week" ? (
          <PlanWeekRow
            key={item.key}
            item={item}
            busy={actions.busy === item.key}
            error={actions.error?.key === item.key ? actions.error.message : ""}
            onDismiss={() => void actions.dismiss(item.key)}
          />
        ) : null,
      )}

      {next.map((item) =>
        item.kind === "plan-next" ? (
          <PlanNextRow
            key={item.key}
            item={item}
            busy={actions.busy === item.key}
            error={actions.error?.key === item.key ? actions.error.message : ""}
            onDismiss={() => void actions.dismiss(item.key)}
          />
        ) : null,
      )}

      {missed.length > 0 && (
        <Group title="Didn’t happen" note="No harm done. Pick a new day, trade, or let it go.">
          {missed.map((item) => (
            <Animated.View key={item.key} entering={enter.row} exiting={exit.row} layout={layout.smooth}>
              <MissedRow item={item} actions={actions} today={inbox.today} />
            </Animated.View>
          ))}
        </Group>
      )}

      {inbox.friendRequests.length > 0 && (
        <Group title="Friend requests">
          {inbox.friendRequests.map((request) => (
            <Animated.View key={request.id} entering={enter.row} exiting={exit.row} layout={layout.smooth} style={styles.social}>
              <Press
                onPress={() => {
                  inboxTray.close()
                  openPerson(request.person.id)
                }}
                style={styles.socialWho}
                accessibilityLabel={"Open " + request.person.name + "’s profile"}
              >
                <ProfileAvatar user={request.person} size="sm" noPhotoStyle="color" />
                <T v="xs" c={colors.mutedForeground} style={styles.rowText} numberOfLines={2}>
                  <T v="xs" w="semibold" c={colors.foreground}>
                    {request.person.name}
                  </T>
                  {" wants to be friends"}
                </T>
              </Press>
              <View style={styles.socialButtons}>
                <Btn size="sm" icon={Check} disabled={friends.busy != null} busy={friends.busy === request.id} onPress={() => void friends.answer(request.id, "accept")}>
                  Accept
                </Btn>
                <Btn size="sm" variant="ghost" color={colors.mutedForeground} disabled={friends.busy != null} onPress={() => void friends.answer(request.id, "decline")}>
                  Decline
                </Btn>
              </View>
              {friends.errorFor(request.id) ? <Note kind="error">{friends.errorFor(request.id)}</Note> : null}
            </Animated.View>
          ))}
        </Group>
      )}

      {inbox.joinRequests.length > 0 && (
        <Group title="Waiting to join" note="You organize these communities. Joining lets them see its members’ activity.">
          {inbox.joinRequests.map((request) => (
            <Animated.View key={request.id} entering={enter.row} exiting={exit.row} layout={layout.smooth} style={styles.social}>
              <Press
                onPress={() => {
                  inboxTray.close()
                  openPerson(request.user.id)
                }}
                style={styles.socialWho}
                accessibilityLabel={"Open " + request.user.name + "’s profile"}
              >
                <CommunityTile community={request.community} size="sm" />
                <T v="xs" c={colors.mutedForeground} style={styles.rowText} numberOfLines={3}>
                  {request.invitedBy ? (
                    <>
                      {request.invitedBy + " invited "}
                      <T v="xs" w="semibold" c={colors.foreground}>{request.user.name}</T>
                      {" to "}
                      <T v="xs" w="semibold" c={colors.foreground}>{request.community.name}</T>
                      {" and they accepted. Let them in?"}
                    </>
                  ) : (
                    <>
                      <T v="xs" w="semibold" c={colors.foreground}>{request.user.name}</T>
                      {" asked to join "}
                      <T v="xs" w="semibold" c={colors.foreground}>{request.community.name}</T>
                    </>
                  )}
                </T>
              </Press>
              <View style={styles.socialButtons}>
                <Btn size="sm" icon={Check} disabled={joins.busy} onPress={() => void joins.run(() => communitiesApi.answerJoin(request.id, "approve"))}>
                  Let in
                </Btn>
                <Btn
                  size="sm"
                  variant="ghost"
                  color={colors.mutedForeground}
                  disabled={joins.busy}
                  onPress={() => void joins.run(() => communitiesApi.answerJoin(request.id, "decline"), { success: false })}
                >
                  Decline
                </Btn>
              </View>
            </Animated.View>
          ))}
          {joins.message ? <Note kind="error">{joins.message}</Note> : null}
        </Group>
      )}

      {inbox.invites.length > 0 && (
        <Group title="Invites">
          {inbox.invites.map((invite) => (
            <InviteRow
              key={invite.id}
              invite={invite}
              busy={community.busy}
              onAnswer={(action) =>
                void community.run(() => communitiesApi.respond(invite.id, action), { success: action === "accept" })
              }
            />
          ))}
          {community.message ? <Note kind="error">{community.message}</Note> : null}
        </Group>
      )}

    </>
  )
}

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <View>
        <T v="hudSubsection" accessibilityRole="header">
          {title}
        </T>
        {note ? (
          <T size={px(11)} c={mutedFg(0.65)} style={styles.groupNote}>
            {note}
          </T>
        ) : null}
      </View>
      {children}
    </View>
  )
}

/* ── The week ───────────────────────────────────────────────────────────── */

function PlanWeekRow({
  item,
  busy,
  error,
  onDismiss,
}: {
  item: Extract<InboxItem, { kind: "plan-week" }>
  busy: boolean
  error: string
  onDismiss: () => void
}) {
  const counted = [`goal ${item.goal}`, item.done > 0 ? `${item.done} done` : null, item.planned > 0 ? `${item.planned} planned` : null]
    .filter(Boolean)
    .join(" · ")
  return (
    <View style={styles.weekCard}>
      <ColorLayer bg={alpha(LIME, 0.08)} border={alpha(LIME_300, 0.3)} style={styles.weekFace} />
      <View style={styles.row}>
        <View style={styles.tile}>
          <CalendarRange size={sp(4.5)} color={LIME_150} strokeWidth={2} />
        </View>
        <View style={styles.rowText}>
          <T v="sm" w="semibold">
            {item.unplanned} {item.unplanned === 1 ? "workout" : "workouts"} to plan {item.period}
          </T>
          <T size={px(11)} c={mutedFg(0.75)}>
            {counted.charAt(0).toUpperCase() + counted.slice(1)}
          </T>
        </View>
      </View>
      <View style={styles.row}>
        <Press
          onPress={() => {
            inboxTray.close()
            planWeek.open()
          }}
          feedback="medium"
          style={styles.go}
          accessibilityLabel={`Plan ${item.period}`}
        >
          <T size={px(12)} w="semibold" c={LIME_150}>
            Plan it
          </T>
        </Press>
        <Press onPress={onDismiss} disabled={busy} hitSlop={6} style={styles.later}>
          {busy ? (
            <ActivityIndicator size="small" color={colors.mutedForeground} />
          ) : (
            <T size={px(12)} w="medium" c={mutedFg(0.8)}>
              Not {item.period}
            </T>
          )}
        </Press>
      </View>
      {error ? <Note kind="error">{error}</Note> : null}
    </View>
  )
}

/* ── What didn't happen ─────────────────────────────────────────────────── */

type MissedItem = Exclude<InboxItem, { kind: "plan-week" } | { kind: "plan-next" }>

/**
 * Near the end of the week (Sunday, or a rotation's second night shift): the next one isn't
 * planned yet. "Plan it" opens plan-ahead mode on the hub at the next week's first open day.
 */
function PlanNextRow({
  item,
  busy,
  error,
  onDismiss,
}: {
  item: Extract<InboxItem, { kind: "plan-next" }>
  busy: boolean
  error: string
  onDismiss: () => void
}) {
  const note =
    item.planned > 0
      ? `${item.planned} of ${item.goal} planned · ${item.unplanned} to go`
      : `Goal ${item.goal} ${item.goal === 1 ? "workout" : "workouts"}`
  return (
    <View style={styles.weekCard}>
      <ColorLayer bg={alpha(LIME, 0.08)} border={alpha(LIME_300, 0.3)} style={styles.weekFace} />
      <View style={styles.row}>
        <View style={styles.tile}>
          <CalendarRange size={sp(4.5)} color={LIME_150} strokeWidth={2} />
        </View>
        <View style={styles.rowText}>
          <T v="sm" w="semibold">
            Your {item.period} is still unplanned
          </T>
          <T size={px(11)} c={mutedFg(0.75)}>
            {note}
          </T>
        </View>
      </View>
      <View style={styles.row}>
        <Press
          onPress={() => {
            inboxTray.close()
            planWeek.open(item.periodStart)
          }}
          feedback="medium"
          style={styles.go}
          accessibilityLabel={`Plan ${item.period}`}
        >
          <T size={px(12)} w="semibold" c={LIME_150}>
            Plan it
          </T>
        </Press>
        <Press onPress={onDismiss} disabled={busy} hitSlop={6} style={styles.later}>
          {busy ? (
            <ActivityIndicator size="small" color={colors.mutedForeground} />
          ) : (
            <T size={px(12)} w="medium" c={mutedFg(0.8)}>
              Dismiss
            </T>
          )}
        </Press>
      </View>
      {error ? <Note kind="error">{error}</Note> : null}
    </View>
  )
}

/** "Mon", or a rotation's "D1 · Mon". */
function dayWord(label: string, date: string): string {
  const day = format(parseDayKey(date), "EEE")
  return /^[DNO]\d+$/.test(label) ? `${label} · ${day}` : day
}

/** A day to move to: "Today", "Thu" or "N2". */
function targetWord(target: { date: string; label: string }, today: string | null): string {
  return target.date === today ? "Today" : target.label
}

function MissedRow({
  item,
  actions,
  today,
}: {
  item: MissedItem
  actions: ReturnType<typeof useInboxActions>
  today: string | null
}) {
  const [open, setOpen] = useState<"move" | "swap" | null>(null)
  const busy = actions.busy === item.key
  const kind = item.kind === "missed-workout" ? "workout" : "cardio"
  const what = item.kind === "missed-workout" ? item.name : cardioPlanText(item.minutes, item.placement)
  const run = (action: Parameters<typeof actions.missed>[1]) => void actions.missed(item.key, action)
  const toggle = (next: "move" | "swap") => setOpen((current) => (current === next ? null : next))
  const targets =
    open === "move"
      ? item.moveTo.map((target) => ({
          key: target.date,
          label: targetWord(target, today),
          run: () => run({ kind, id: item.id, action: "move", to: target.date }),
        }))
      : open === "swap"
        ? item.kind === "missed-workout"
          ? item.swapWith.map((other) => ({
              key: other.id,
              label: `${other.name} · ${targetWord(other, today)}`,
              run: () => run({ kind, id: item.id, action: "swap", withId: other.id }),
            }))
          : item.swapWith.map((other) => ({
              key: other.id,
              label: `${other.minutes} min · ${targetWord(other, today)}`,
              run: () => run({ kind, id: item.id, action: "swap", withId: other.id }),
            }))
        : []

  return (
    <View style={styles.missed}>
      <View style={styles.row}>
        <View style={styles.rowText}>
          <T v="sm" w="semibold" numberOfLines={1}>
            {what}
          </T>
          <T size={px(11)} c={mutedFg(0.7)}>
            Planned {dayWord(item.label, item.date)}
          </T>
        </View>
        {busy ? <ActivityIndicator size="small" color={colors.mutedForeground} /> : null}
      </View>
      <View style={styles.choices}>
        <Choice icon={MoveRight} label="Move" on={open === "move"} disabled={busy || item.moveTo.length === 0} onPress={() => toggle("move")} />
        <Choice icon={ArrowLeftRight} label="Swap" on={open === "swap"} disabled={busy || item.swapWith.length === 0} onPress={() => toggle("swap")} />
        <Choice icon={Trash2} label="Let it go" disabled={busy} onPress={() => run({ kind, id: item.id, action: "drop" })} />
      </View>
      {targets.length > 0 && (
        <Animated.View entering={enter.fade} style={styles.targets}>
          <T size={px(11)} c={mutedFg(0.7)}>
            {open === "move" ? "Move to" : "Trade days with"}
          </T>
          <View style={styles.choices}>
            {targets.map((target) => (
              <Press key={target.key} onPress={target.run} disabled={busy} feedback="select" style={styles.target}>
                <T size={px(12)} w="semibold" c={LIME_150} numberOfLines={1}>
                  {target.label}
                </T>
              </Press>
            ))}
          </View>
        </Animated.View>
      )}
      {actions.error?.key === item.key ? <Note kind="error">{actions.error.message}</Note> : null}
    </View>
  )
}

function Choice({
  icon: Icon,
  label,
  on = false,
  disabled,
  onPress,
}: {
  icon: typeof MoveRight
  label: string
  on?: boolean
  disabled: boolean
  onPress: () => void
}) {
  const ink = on ? LIME_150 : disabled ? mutedFg(0.4) : fg(0.85)
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      feedback="light"
      accessibilityState={{ expanded: on, disabled }}
      hitSlop={4}
      style={styles.choice}
    >
      <ColorLayer bg={on ? alpha(LIME, 0.14) : white(0.035)} border={on ? alpha(LIME_300, 0.45) : white(0.1)} style={styles.choiceFace} />
      <Icon size={sp(3.5)} color={ink} strokeWidth={2} />
      <T size={px(12)} w="semibold" c={ink}>
        {label}
      </T>
    </Press>
  )
}

/* ── How much the hub asks ──────────────────────────────────────────────── */

export function PlanModePicker({
  mode,
  busy,
  onChange,
  title = "How should the hub ask?",
}: {
  mode: PlanMode
  busy?: boolean
  onChange: (mode: PlanMode) => void
  title?: ReactNode
}) {
  return (
    <View style={styles.picker}>
      <SectionTitle>{title}</SectionTitle>
      <SectionDescription>
        {mode === "guide"
          ? "Guide me: the hub shows what to plan and what to sort out, and the bell keeps count."
          : "I’ll plan myself: prompts wait quietly in the bell."}
      </SectionDescription>
      <View style={busy ? styles.busy : null} pointerEvents={busy ? "none" : "auto"}>
        <Segmented
          value={mode}
          onChange={onChange}
          color={LIME}
          options={[
            { value: "guide", label: "Guide me" },
            { value: "self", label: "I’ll plan myself" },
          ]}
        />
      </View>
    </View>
  )
}

/** Settings' copy of the switch, under the schedule. */
export function PlanModeSettings() {
  const inbox = useInbox()
  const actions = useInboxActions()
  return (
    <View style={styles.picker}>
      <PlanModePicker
        title="Weekly planning"
        mode={inbox.planMode}
        busy={actions.busy === "plan-mode"}
        onChange={(mode) => void actions.setPlanMode(mode)}
      />
      {actions.error?.key === "plan-mode" ? <Note kind="error">{actions.error.message}</Note> : null}
      <Btn variant="outline" icon={CalendarRange} onPress={() => planWeek.open()}>
        Plan ahead
      </Btn>
    </View>
  )
}

const styles = StyleSheet.create({
  // Light, so the hub still shows through the glass.
  backdrop: { ...absoluteFill, zIndex: 45, backgroundColor: "rgba(0, 0, 0, 0.28)" },
  tray: { position: "absolute", zIndex: 60 },
  shadow: { borderRadius: RADIUS, boxShadow: "0 22px 56px rgba(0, 0, 0, 0.5), 0 2px 10px rgba(0, 0, 0, 0.28)" },
  panel: { overflow: "hidden" },
  content: { padding: sp(3.5), gap: sp(3.5) },
  head: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  headText: { flex: 1 },
  status: { alignItems: "center", gap: sp(2), paddingVertical: sp(5) },
  clear: { alignItems: "center", gap: sp(2), paddingVertical: sp(3) },
  clearMark: {
    width: sp(9),
    height: sp(9),
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: alpha(LIME, 0.12),
    borderWidth: 1,
    borderColor: alpha(LIME_300, 0.3),
  },
  clearText: { textAlign: "center" },
  group: { gap: sp(2) },
  groupNote: { marginTop: sp(0.5), lineHeight: px(11) * 1.4 },
  weekCard: { gap: sp(3), borderRadius: radius.xl, padding: sp(3) },
  weekFace: { borderRadius: radius.xl, borderWidth: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: sp(2.5) },
  rowText: { flex: 1, minWidth: 0, gap: sp(0.5) },
  tile: {
    width: sp(9),
    height: sp(9),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: alpha(LIME_300, 0.3),
    backgroundColor: alpha(LIME, 0.12),
    alignItems: "center",
    justifyContent: "center",
  },
  go: {
    flex: 1,
    height: sp(9),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: alpha(LIME_300, 0.5),
    backgroundColor: alpha(LIME, 0.2),
  },
  later: { height: sp(9), justifyContent: "center", paddingHorizontal: sp(2) },
  missed: {
    gap: sp(2.5),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.03),
    padding: sp(3),
  },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: sp(1.5) },
  choice: {
    minHeight: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: radius.lg,
    paddingHorizontal: sp(2.5),
  },
  choiceFace: { borderRadius: radius.lg, borderWidth: 1 },
  targets: { gap: sp(1.5) },
  target: {
    minHeight: sp(8),
    maxWidth: "100%",
    justifyContent: "center",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: alpha(LIME_300, 0.35),
    backgroundColor: alpha(LIME, 0.1),
    paddingHorizontal: sp(3),
  },
  picker: { gap: sp(2) },
  social: {
    gap: sp(2.5),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.03),
    padding: sp(3),
  },
  socialWho: { flexDirection: "row", alignItems: "center", gap: sp(2.5) },
  socialButtons: { flexDirection: "row", gap: sp(1.5), justifyContent: "flex-end" },
  busy: { opacity: 0.6 },
})
