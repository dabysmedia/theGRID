import { NextRequest } from "next/server"
import { resolveUserId } from "@/lib/current-user"
import { communityError, communityJson, jsonBody } from "@/lib/communities/http"
import { removeCommunityImageFile } from "@/lib/communities/images"
import { removeMember, setMemberRole } from "@/lib/communities/manage"

type Context = { params: Promise<{ id: string; userId: string }> }

/** PATCH { role: "organizer" | "member" } → organizer changes someone's role. */
export async function PATCH(req: NextRequest, context: Context) {
  try {
    const viewerId = await resolveUserId(req)
    const { id, userId } = await context.params
    const body = await jsonBody(req)
    return communityJson(await setMemberRole(viewerId, id, userId, body.role))
  } catch (err) {
    return communityError(err, "community member PATCH")
  }
}

/** DELETE → leave (your own id) or, as organizer, remove a member. */
export async function DELETE(req: NextRequest, context: Context) {
  try {
    const viewerId = await resolveUserId(req)
    const { id, userId } = await context.params
    const { deletedImageUrl } = await removeMember(viewerId, id, userId)
    removeCommunityImageFile(deletedImageUrl)
    return communityJson({ ok: true })
  } catch (err) {
    return communityError(err, "community member DELETE")
  }
}
