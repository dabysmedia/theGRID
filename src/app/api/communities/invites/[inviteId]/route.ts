import { NextRequest } from "next/server"
import { resolveUserId } from "@/lib/current-user"
import { communityError, communityJson, jsonBody } from "@/lib/communities/http"
import { respondToInvite } from "@/lib/communities/manage"

/** POST { action: "accept" | "decline" } → the invited profile's answer. Accepting joins. */
export async function POST(req: NextRequest, context: { params: Promise<{ inviteId: string }> }) {
  try {
    const viewerId = await resolveUserId(req)
    const { inviteId } = await context.params
    const body = await jsonBody(req)
    return communityJson(await respondToInvite(viewerId, inviteId, body.action))
  } catch (err) {
    return communityError(err, "community invite respond POST")
  }
}
