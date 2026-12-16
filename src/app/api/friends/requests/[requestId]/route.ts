import { NextRequest } from "next/server"
import { resolveUserId } from "@/lib/current-user"
import { communityError, communityJson, jsonBody } from "@/lib/communities/http"
import { answerFriendRequest, cancelFriendRequest } from "@/lib/friends"

type Context = { params: Promise<{ requestId: string }> }

/** POST { action: "accept" | "decline" } → the asked profile answers. */
export async function POST(req: NextRequest, context: Context) {
  try {
    const viewerId = await resolveUserId(req)
    const { requestId } = await context.params
    const body = await jsonBody(req)
    return communityJson(await answerFriendRequest(viewerId, requestId, body.action))
  } catch (err) {
    return communityError(err, "friend request answer")
  }
}

/** DELETE → the sender takes back a request that hasn't been answered. */
export async function DELETE(req: NextRequest, context: Context) {
  try {
    const viewerId = await resolveUserId(req)
    const { requestId } = await context.params
    return communityJson(await cancelFriendRequest(viewerId, requestId))
  } catch (err) {
    return communityError(err, "friend request cancel")
  }
}
