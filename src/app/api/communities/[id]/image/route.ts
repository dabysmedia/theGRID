import { NextRequest } from "next/server"
import { resolveUserId } from "@/lib/current-user"
import { communityError, communityJson } from "@/lib/communities/http"
import { removeCommunityImageFile, saveCommunityImage } from "@/lib/communities/images"
import { requireOrganizer, setCommunityImage } from "@/lib/communities/manage"

type Context = { params: Promise<{ id: string }> }

/** POST multipart { file } → organizer sets the community image (JPEG/PNG/WebP, 5 MB). */
export async function POST(req: NextRequest, context: Context) {
  try {
    const viewerId = await resolveUserId(req)
    const { id } = await context.params
    // Check before writing anything to disk.
    await requireOrganizer(viewerId, id)
    const url = await saveCommunityImage(id, (await req.formData()).get("file"))
    const { previous, detail } = await setCommunityImage(viewerId, id, url)
    removeCommunityImageFile(previous)
    return communityJson(detail, 201)
  } catch (err) {
    return communityError(err, "community image POST")
  }
}

/** DELETE → organizer removes the image (the colour tile shows again). */
export async function DELETE(req: NextRequest, context: Context) {
  try {
    const viewerId = await resolveUserId(req)
    const { id } = await context.params
    const { previous, detail } = await setCommunityImage(viewerId, id, null)
    removeCommunityImageFile(previous)
    return communityJson(detail)
  } catch (err) {
    return communityError(err, "community image DELETE")
  }
}
