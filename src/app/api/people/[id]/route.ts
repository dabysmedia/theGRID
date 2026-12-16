import { NextRequest } from "next/server"
import { resolveUserId } from "@/lib/current-user"
import { communityError, communityJson } from "@/lib/communities/http"
import { personProfile } from "@/lib/people"

/** GET → another profile's page: friends, people in your communities, or anyone with a request pending either way. */
export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const viewerId = await resolveUserId(req)
    const { id } = await context.params
    return communityJson(await personProfile(viewerId, id))
  } catch (err) {
    return communityError(err, "people GET")
  }
}
