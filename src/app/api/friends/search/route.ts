import { NextRequest } from "next/server"
import { resolveUserId } from "@/lib/current-user"
import { communityError, communityJson } from "@/lib/communities/http"
import { searchPeople } from "@/lib/friends"

/** GET ?q=name → people on theGRID to add, with where each stands with the viewer. */
export async function GET(req: NextRequest) {
  try {
    const viewerId = await resolveUserId(req)
    return communityJson({ people: await searchPeople(viewerId, req.nextUrl.searchParams.get("q")) })
  } catch (err) {
    return communityError(err, "friends search")
  }
}
