import { NextRequest } from "next/server"
import { resolveUserId } from "@/lib/current-user"
import { communityError, communityJson, jsonBody } from "@/lib/communities/http"
import { sendFriendRequest } from "@/lib/friends"

/** POST { userId } → asks them to be friends (or accepts their request, if they asked first). */
export async function POST(req: NextRequest) {
  try {
    const viewerId = await resolveUserId(req)
    const body = await jsonBody(req)
    return communityJson(await sendFriendRequest(viewerId, body.userId), 201)
  } catch (err) {
    return communityError(err, "friend request POST")
  }
}
