import { NextRequest } from "next/server"
import { resolveUserId } from "@/lib/current-user"
import { communityError, communityJson } from "@/lib/communities/http"
import { friendsOverview } from "@/lib/friends"

/** GET → the viewer's friends, friend requests both ways, and people from their communities to add. */
export async function GET(req: NextRequest) {
  try {
    return communityJson(await friendsOverview(await resolveUserId(req)))
  } catch (err) {
    return communityError(err, "friends GET")
  }
}
