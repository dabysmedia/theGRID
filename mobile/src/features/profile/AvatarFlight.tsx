/**
 * The avatar's flight between the hub header's circle and the profile card's
 * photo (see features/hub/Flight): while the profile comes in, a stand-in
 * leaves the header's circle, grows on a gentle arc to the card's photo and
 * turns from the header's look into the card's on the way; as the profile
 * goes, it flies back and shrinks. Both real avatars are hidden while it is in
 * the air (HubHeader, and LandedPhoto in ProfileScreen), so there is only ever
 * one.
 */
import { StyleSheet, View } from "react-native"
import type { SharedValue } from "react-native-reanimated"

import type { SessionUser } from "~/api/session"
import { Avatar } from "~/components/Avatar"
import { Flight, type Spot } from "~/features/hub/Flight"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { alpha, colors, rem } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/ui/Text"

export function AvatarFlight({
  user,
  reveal,
  from,
  to,
  scrollY,
  drag,
  away,
}: {
  user: SessionUser
  /** The profile's timeline: 0 the feed, 1 the profile. */
  reveal: SharedValue<number>
  /** The header's circle, on screen. */
  from: Spot
  /** The card's photo, on screen with the profile at the top of its scroll. */
  to: Spot
  /** The profile's scroll: the card moves up by it. */
  scrollY: SharedValue<number>
  /** The profile's sideways drag during a swipe back. */
  drag: SharedValue<number>
  /** Settings' timeline: the profile, and with it the avatar, gives way to Settings. */
  away: SharedValue<number>
}) {
  const base = to.size
  const k0 = from.size / base
  return (
    <Flight
      reveal={reveal}
      from={from}
      to={to}
      scrollY={scrollY}
      drag={drag}
      away={away}
      card={<ProfileAvatar user={user} size="lg" noPhotoStyle="color" />}
      header={
        // The header circle's look (HubHeader's avatar), at the card's size.
        <View style={[styles.header, { borderWidth: 1.5 / k0, boxShadow: `0 0 ${10 / k0}px ${alpha(colors.primary, 0.22)}` }]}>
          {user.avatarUrl ? (
            <Avatar profile={user} size={base * 0.8} />
          ) : (
            <View style={styles.initial}>
              <T size={rem(0.875) / k0} w="bold" style={{ lineHeight: rem(1.25) / k0 }}>
                {user.name.charAt(0).toUpperCase()}
              </T>
            </View>
          )}
        </View>
      }
    />
  )
}

const styles = StyleSheet.create({
  header: {
    ...absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 9999,
    borderColor: alpha(colors.primary, 0.7),
    backgroundColor: "#12161b",
  },
  initial: { alignItems: "center", justifyContent: "center" },
})
