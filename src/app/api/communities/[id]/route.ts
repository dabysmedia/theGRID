import { NextRequest } from "next/server"
import { resolveUserId } from "@/lib/current-user"
import { communityError, communityJson, jsonBody } from "@/lib/communities/http"
import { removeCommunityImageFile } from "@/lib/communities/images"
import { communityDetail, deleteCommunity, updateCommunity } from "@/lib/communities/manage"

type Context = { params: Promise<{ id: string }> }

/** GET → the community's page (members only; organizers also get pending invites). */
export async function GET(req: NextRequest, context: Context) {
  try {
    const viewerId = await resolveUserId(req)
    const { id } = await context.params
    return communityJson(await communityDetail(viewerId, id))
  } catch (err) {
    return communityError(err, "community GET")
  }
}

/** PATCH { name?, color?, autoJoin? } → organizer edits. */
export async function PATCH(req: NextRequest, context: Context) {
  try {
    const viewerId = await resolveUserId(req)
    const { id } = await context.params
    return communityJson(await updateCommunity(viewerId, id, await jsonBody(req)))
  } catch (err) {
    return communityError(err, "community PATCH")
  }
}

/** DELETE → organizer deletes the community (not the original crew). */
export async function DELETE(req: NextRequest, context: Context) {
  try {
    const viewerId = await resolveUserId(req)
    const { id } = await context.params
    removeCommunityImageFile(await deleteCommunity(viewerId, id))
    return communityJson({ ok: true })
  } catch (err) {
    return communityError(err, "community DELETE")
  }
}
