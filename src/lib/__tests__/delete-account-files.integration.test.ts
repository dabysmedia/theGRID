import fs from "node:fs"
import path from "node:path"
import { expect, it } from "vitest"

// Needs a scratch database and uploads folder: AUTH_INTEGRATION=1 DATABASE_PATH=… UPLOADS_PATH=…
const enabled = process.env.AUTH_INTEGRATION === "1" && !!process.env.DATABASE_PATH && !!process.env.UPLOADS_PATH

it.skipIf(!enabled)("deleting an account removes its food, recipe and coach photo folders", async () => {
  const { prisma } = await import("@/lib/prisma")
  const { hashPin } = await import("@/lib/pin-hash")
  const { deleteAccount } = await import("@/lib/auth/delete-account")
  const { getFoodUploadDirForUser } = await import("@/lib/calories/food-uploads")
  const { getCoachUploadDirForUser } = await import("@/lib/coach/uploads")

  const user = await prisma.user.create({ data: { name: `Delete files ${Date.now()}`, pinHash: hashPin("9157") } })
  const other = await prisma.user.create({ data: { name: `Keep files ${Date.now()}`, pinHash: hashPin("9157") } })
  const write = (dir: string) => {
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, "photo.jpg"), "x")
    return dir
  }
  const food = write(getFoodUploadDirForUser(user.id))
  const coach = write(getCoachUploadDirForUser(user.id))
  const otherFood = write(getFoodUploadDirForUser(other.id))

  try {
    await deleteAccount(user.id, { pin: "9157" })
    expect(fs.existsSync(food)).toBe(false)
    expect(fs.existsSync(coach)).toBe(false)
    expect(fs.existsSync(path.join(otherFood, "photo.jpg"))).toBe(true)
    expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull()
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: [user.id, other.id] } } })
    fs.rmSync(otherFood, { recursive: true, force: true })
  }
})
