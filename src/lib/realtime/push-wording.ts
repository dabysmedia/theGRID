import type { ApnsMessage } from "@/lib/notifications/server/apns"
import type { LiveNote } from "@/lib/realtime/types"

/**
 * A live note (./social.ts) as an iPhone notification, for when the app is closed. The words match
 * the app's live banner. `data` tells the app where a tap goes: the bell for something to answer,
 * the person's profile for an accepted request.
 */
export function noteMessage(note: LiveNote): ApnsMessage {
  switch (note.kind) {
    case "friend-request":
      return {
        title: "Friend request",
        body: `${note.from.name} wants to be friends`,
        threadId: "friends",
        data: { kind: note.kind, fromId: note.from.id },
      }
    case "friend-accepted":
      return {
        title: "New friend",
        body: `${note.from.name} accepted your request`,
        threadId: "friends",
        data: { kind: note.kind, fromId: note.from.id },
      }
    case "community-invite":
      return {
        title: note.community.name,
        body: `${note.from.name} invited you to ${note.community.name}`,
        threadId: `community-${note.community.id}`,
        data: { kind: note.kind, fromId: note.from.id, communityId: note.community.id },
      }
    case "join-request":
      return {
        title: note.community.name,
        body: `${note.from.name} asked to join ${note.community.name}`,
        threadId: `community-${note.community.id}`,
        data: { kind: note.kind, fromId: note.from.id, communityId: note.community.id },
      }
    case "join-approved":
      return {
        title: note.community.name,
        body: `You’re in ${note.community.name}`,
        threadId: `community-${note.community.id}`,
        data: { kind: note.kind, communityId: note.community.id },
      }
  }
}
