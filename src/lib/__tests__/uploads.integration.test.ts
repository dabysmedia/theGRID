import { afterAll, expect, it } from "vitest"
import { NextRequest } from "next/server"

// Opt in with a freshly initialized scratch database (and a scratch uploads folder):
//   DATABASE_PATH=/tmp/x.db npx prisma db push &&
//   UPLOADS_INTEGRATION=1 DATABASE_PATH=/tmp/x.db UPLOADS_PATH=/tmp/up npx vitest run src/lib/__tests__/uploads.integration.test.ts
const enabled = process.env.UPLOADS_INTEGRATION === "1" && !!process.env.DATABASE_PATH && !!process.env.UPLOADS_PATH
afterAll(async () => {
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

it.skipIf(!enabled)(
  "right-sizes uploaded pictures (banner, community image, profile photo) and refuses what it can't read",
  async () => {
    const sharp = (await import("sharp")).default
    const { prisma } = await import("@/lib/prisma")
    const { createUserSession, USER_SESSION_COOKIE } = await import("@/lib/user-session")
    const communities = await import("@/app/api/communities/route")
    const cover = await import("@/app/api/users/cover/route")
    const avatar = await import("@/app/api/users/avatar/route")
    const image = await import("@/app/api/communities/[id]/image/route")
    const uploads = await import("@/app/api/uploads/[...path]/route")

    const cookies = new Map<string, string>()
    const cookieFor = async (id: string) => {
      if (!cookies.has(id)) cookies.set(id, USER_SESSION_COOKIE + "=" + (await createUserSession(id)).token)
      return cookies.get(id)!
    }
    const call = async (
      handler: (req: NextRequest, ctx: never) => Promise<Response>,
      as: string,
      path: string,
      init: { method?: string; body?: unknown; params?: Record<string, string> } = {},
    ) => {
      const req = new NextRequest(new URL(path, "http://0.0.0.0:8080"), {
        method: init.method ?? "GET",
        headers: { cookie: await cookieFor(as), "Content-Type": "application/json" },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      })
      const res = await handler(req, { params: Promise.resolve(init.params ?? {}) } as never)
      return { status: res.status, json: await res.json() }
    }
    const send = async (
      handler: (req: NextRequest, ctx: never) => Promise<Response>,
      as: string,
      path: string,
      file: File,
      params: Record<string, string> = {},
    ) => {
      const form = new FormData()
      form.set("file", file)
      const res = await handler(
        new NextRequest(new URL(path, "http://0.0.0.0:8080"), {
          method: "POST",
          headers: { cookie: await cookieFor(as) },
          body: form,
        }),
        { params: Promise.resolve(params) } as never,
      )
      return { status: res.status, json: await res.json() }
    }
    const served = async (url: string) => {
      const res = await uploads.GET(new NextRequest(new URL(url, "http://0.0.0.0:8080")), {
        params: Promise.resolve({ path: url.split("/").slice(2) }),
      })
      expect(res.status).toBe(200)
      return sharp(Buffer.from(await res.arrayBuffer())).metadata()
    }

    const ana = await prisma.user.create({ data: { name: "Ana", timeZone: "UTC", createdAt: new Date("2026-01-01T00:00:00Z") } })
    const ben = await prisma.user.create({ data: { name: "Ben", timeZone: "UTC" } })

    // Pictures straight off a phone: a big sideways (EXIF 6) JPEG banner is turned upright and shrunk.
    const photo = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: "#3366aa" } })
      .jpeg({ quality: 95 })
      .withMetadata({ orientation: 6 })
      .toBuffer()
    const banner = await send(cover.POST, ana.id, "/api/users/cover", new File([new Uint8Array(photo)], "cover.jpg", { type: "image/jpeg" }))
    expect(banner.status).toBe(201)
    const bannerMeta = await served(banner.json.coverUrl)
    expect(bannerMeta).toMatchObject({ format: "jpeg", width: 1350, height: 1800 })
    expect(bannerMeta.orientation ?? 1).toBe(1)

    // A community image is squared to the tile's size; a transparent PNG stays PNG.
    const gym = await call(communities.POST, ana.id, "/api/communities", { method: "POST", body: { name: "Gym" } })
    const logo = await sharp({ create: { width: 2000, height: 1200, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .png()
      .toBuffer()
    const tile = await send(image.POST, ana.id, "/x", new File([new Uint8Array(logo)], "c.png", { type: "image/png" }), { id: gym.json.id })
    expect(tile.status).toBe(201)
    expect(await served(tile.json.imageUrl)).toMatchObject({ format: "png", width: 512, height: 512 })
    // A non-organizer is refused before anything is written.
    expect((await send(image.POST, ben.id, "/x", new File([new Uint8Array(logo)], "c.png", { type: "image/png" }), { id: gym.json.id })).status).toBe(404)

    // A profile photo, squared.
    const face = await send(avatar.POST, ben.id, "/api/users/avatar", new File([new Uint8Array(photo)], "a.jpg", { type: "image/jpeg" }))
    expect(face.status).toBe(201)
    expect(await served(face.json.user.avatarUrl)).toMatchObject({ format: "jpeg", width: 640, height: 640 })

    // What can't be used is refused with a reason: HEIC, a file that only claims to be an image.
    const heic = await send(cover.POST, ana.id, "/api/users/cover", new File([new Uint8Array(photo)], "x.heic", { type: "image/heic" }))
    expect(heic).toMatchObject({ status: 400, json: { error: expect.stringMatching(/HEIC/) } })
    const fake = await send(cover.POST, ana.id, "/api/users/cover", new File([new TextEncoder().encode("not an image")], "x.jpg", { type: "image/jpeg" }))
    expect(fake.status).toBe(400)
  },
  60_000,
)
