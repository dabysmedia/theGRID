import "server-only"

import { sendAppPushToUsers } from "@/lib/notifications/server/send"
import { prisma } from "@/lib/prisma"
import { publishLive } from "@/lib/realtime/bus"
import { noteMessage } from "@/lib/realtime/push-wording"
import type { LiveEvent, LiveNote, LiveTopic } from "@/lib/realtime/types"

/**
 * What friends and communities tell open apps after a change. The person it was done to gets a
 * note (a banner); everyone else whose lists changed, the doer's other devices included, just
 * refreshes. The note also goes to that person's iPhones as a notification, for when the app is
 * closed (the app keeps it quiet while it's open: the banner shows it). An announcement never fails
 * the action that caused it, and never waits for Apple: it is logged and dropped.
 */

const personSelect = { id: true, name: true, avatarColor: true, avatarUrl: true } as const

/** Friendships also decide which communities a profile can see. */
const FRIEND_TOPICS: LiveTopic[] = ["friends", "communities"]
const COMMUNITY_TOPICS: LiveTopic[] = ["communities"]

async function safely(what: string, task: () => Promise<void>): Promise<void> {
  try {
    await task()
  } catch (err) {
    console.error(`[live] ${what}`, err)
  }
}

function person(id: string) {
  return prisma.user.findUnique({ where: { id }, select: personSelect })
}

function community(id: string) {
  return prisma.community.findUnique({ where: { id }, select: { id: true, name: true } })
}

async function organizerIds(communityId: string): Promise<string[]> {
  const rows = await prisma.communityMember.findMany({
    where: { communityId, role: "organizer" },
    select: { userId: true },
  })
  return rows.map((row) => row.userId)
}

/** The note to these profiles' iPhones, in the background. */
function pushNote(userIds: string[], note: LiveNote) {
  if (userIds.length === 0) return
  void sendAppPushToUsers(userIds, noteMessage(note)).catch((err) => console.error("[live] push", err))
}

/** `noteFor` gets the note (when there is one); everyone else in `others` only refreshes. */
function send(topics: LiveTopic[], noteFor: string | null, note: LiveNote | null, others: (string | null)[]) {
  const noted = noteFor && note ? noteFor : null
  if (noted && note) {
    publishLive([noted], { topics, note })
    pushNote([noted], note)
  }
  const plain: LiveEvent = { topics }
  publishLive(
    [noteFor, ...others].filter((id) => id !== noted),
    plain,
  )
}

/** `fromId` asked `toId` to be friends. */
export function announceFriendRequest(fromId: string, toId: string) {
  return safely("friend request", async () => {
    const from = await person(fromId)
    send(FRIEND_TOPICS, toId, from ? { kind: "friend-request", from } : null, [fromId, toId])
  })
}

/** `accepterId` accepted `requesterId`'s request (or asked back, which accepts it). */
export function announceFriendAccepted(accepterId: string, requesterId: string) {
  return safely("friend accepted", async () => {
    const from = await person(accepterId)
    send(FRIEND_TOPICS, requesterId, from ? { kind: "friend-accepted", from } : null, [accepterId, requesterId])
  })
}

/** A request declined or cancelled, or a friendship ended: both sides' lists change, quietly. */
export function announceFriendsChanged(userIds: string[]) {
  return safely("friends changed", async () => {
    send(FRIEND_TOPICS, null, null, userIds)
  })
}

/** `fromId` invited `toId` into a community. Its organizers see the invite waiting. */
export function announceCommunityInvite(fromId: string, toId: string, communityId: string) {
  return safely("community invite", async () => {
    const [from, place, organizers] = await Promise.all([person(fromId), community(communityId), organizerIds(communityId)])
    const note: LiveNote | null = from && place ? { kind: "community-invite", from, community: place } : null
    send(COMMUNITY_TOPICS, toId, note, [fromId, toId, ...organizers])
  })
}

/** `askerId` waits for an organizer's yes to join. */
export function announceJoinRequest(askerId: string, communityId: string) {
  return safely("join request", async () => {
    const [from, place, organizers] = await Promise.all([person(askerId), community(communityId), organizerIds(communityId)])
    const note: LiveNote | null = from && place ? { kind: "join-request", from, community: place } : null
    if (note) {
      const toAnswer = organizers.filter((id) => id !== askerId)
      publishLive(toAnswer, { topics: COMMUNITY_TOPICS, note })
      pushNote(toAnswer, note)
    }
    publishLive([askerId], { topics: COMMUNITY_TOPICS })
  })
}

/** `userId` was let into a community they asked to join. */
export function announceJoinApproved(userId: string, communityId: string) {
  return safely("join approved", async () => {
    const [place, organizers] = await Promise.all([community(communityId), organizerIds(communityId)])
    send(COMMUNITY_TOPICS, userId, place ? { kind: "join-approved", community: place } : null, [userId, ...organizers])
  })
}

/** Anything else about a community's invites, requests or members: `userIds` and its organizers refresh. */
export function announceCommunityChanged(communityId: string, userIds: (string | null)[]) {
  return safely("community changed", async () => {
    send(COMMUNITY_TOPICS, null, null, [...userIds, ...(await organizerIds(communityId))])
  })
}
