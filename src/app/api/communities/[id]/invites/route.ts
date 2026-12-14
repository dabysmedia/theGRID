import { NextRequest } from "next/server"
import { resolveUserId } from "@/lib/current-user"
import { communityError, communityJson, jsonBody } from "@/lib/communities/http"
import { inviteToCommunity, searchInviteCandidates } from "@/lib/communities/manage"
import { normalizeSearchQuery } from "@/lib/communities/rules"

type Context = { params: Promise<{ id: string }> }

/** GET ?q=name → profiles an organizer can invite (2+ letters; members left out). */
export async function GET(req: NextRequest, context: Context) {
  try {
    const viewerId = await resolveUserId(req)
    const { id } = await context.params
    const query = normalizeSearchQuery(req.nextUrl.searchParams.get("q"))
    if (!query) return communityJson({ candidates: [] })
    return communityJson({ candidates: await searchInviteCandidates(viewerId, id, query) })
  } catch (err) {
    return communityError(err, "community invite search GET")
  }
}

/** POST { userId } → organizer invites a profile; they join only if they accept. */
export async function POST(req: NextRequest, context: Context) {
  try {
    const viewerId = await resolveUserId(req)
    const { id } = await context.params
    const body = await jsonBody(req)
    return communityJson(await inviteToCommunity(viewerId, id, body.userId), 201)
  } catch (err) {
    return communityError(err, "community invite POST")
  }
}
