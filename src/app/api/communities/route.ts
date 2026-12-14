import { NextRequest } from "next/server"
import { resolveUserId } from "@/lib/current-user"
import { communityError, communityJson, jsonBody } from "@/lib/communities/http"
import { createCommunity, listCommunities } from "@/lib/communities/manage"

/** GET → { activeCommunityId, communities, invites }: the viewer's communities and invites. */
export async function GET(req: NextRequest) {
  try {
    return communityJson(await listCommunities(await resolveUserId(req)))
  } catch (err) {
    return communityError(err, "communities GET")
  }
}

/** POST { name } → the new community; the creator is its organizer. */
export async function POST(req: NextRequest) {
  try {
    const viewerId = await resolveUserId(req)
    const body = await jsonBody(req)
    return communityJson(await createCommunity(viewerId, body.name), 201)
  } catch (err) {
    return communityError(err, "communities POST")
  }
}
