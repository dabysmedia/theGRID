import { NextRequest } from "next/server"
import { resolveUserId } from "@/lib/current-user"
import { communityError, communityJson, jsonBody } from "@/lib/communities/http"
import { answerJoinRequest } from "@/lib/communities/manage"

/** POST { action: "approve" | "decline" } → an organizer answers someone waiting to join. */
export async function POST(req: NextRequest, context: { params: Promise<{ requestId: string }> }) {
  try {
    const viewerId = await resolveUserId(req)
    const { requestId } = await context.params
    const body = await jsonBody(req)
    return communityJson(await answerJoinRequest(viewerId, requestId, body.action))
  } catch (err) {
    return communityError(err, "join request answer")
  }
}
