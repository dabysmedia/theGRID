import { NextRequest } from "next/server"
import { resolveUserId } from "@/lib/current-user"
import { communityError, communityJson } from "@/lib/communities/http"
import { cancelJoinRequest, requestToJoin } from "@/lib/communities/manage"

type Context = { params: Promise<{ id: string }> }

/**
 * POST → asks to join a community a friend is in: { status: "requested" } while an organizer
 * decides, or { status: "member" } when approval is off (or an invite was waiting).
 */
export async function POST(req: NextRequest, context: Context) {
  try {
    const viewerId = await resolveUserId(req)
    const { id } = await context.params
    return communityJson(await requestToJoin(viewerId, id), 201)
  } catch (err) {
    return communityError(err, "community join POST")
  }
}

/** DELETE → takes the request back. */
export async function DELETE(req: NextRequest, context: Context) {
  try {
    const viewerId = await resolveUserId(req)
    const { id } = await context.params
    return communityJson(await cancelJoinRequest(viewerId, id))
  } catch (err) {
    return communityError(err, "community join DELETE")
  }
}
