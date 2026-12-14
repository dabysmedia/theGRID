import { NextRequest } from "next/server"
import { resolveUserId } from "@/lib/current-user"
import { communityError, communityJson } from "@/lib/communities/http"
import { withdrawInvite } from "@/lib/communities/manage"

/** DELETE → organizer withdraws a pending invite. */
export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string; inviteId: string }> },
) {
  try {
    const viewerId = await resolveUserId(req)
    const { id, inviteId } = await context.params
    return communityJson(await withdrawInvite(viewerId, id, inviteId))
  } catch (err) {
    return communityError(err, "community invite DELETE")
  }
}
