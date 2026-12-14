import { NextRequest } from "next/server"
import { resolveUserId } from "@/lib/current-user"
import { communityError, communityJson, jsonBody } from "@/lib/communities/http"
import { setActiveCommunity } from "@/lib/communities/manage"

/** PUT { communityId } → which community the hub's crew, leaderboards and PR boards show. */
export async function PUT(req: NextRequest) {
  try {
    const viewerId = await resolveUserId(req)
    const body = await jsonBody(req)
    return communityJson(await setActiveCommunity(viewerId, body.communityId))
  } catch (err) {
    return communityError(err, "communities active PUT")
  }
}
