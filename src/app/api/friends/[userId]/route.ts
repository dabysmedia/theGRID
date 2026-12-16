import { NextRequest } from "next/server"
import { resolveUserId } from "@/lib/current-user"
import { communityError, communityJson } from "@/lib/communities/http"
import { removeFriend } from "@/lib/friends"

type Context = { params: Promise<{ userId: string }> }

/** DELETE → ends the friendship with this profile (either friend may). */
export async function DELETE(req: NextRequest, context: Context) {
  try {
    const viewerId = await resolveUserId(req)
    const { userId } = await context.params
    return communityJson(await removeFriend(viewerId, userId))
  } catch (err) {
    return communityError(err, "friends DELETE")
  }
}
