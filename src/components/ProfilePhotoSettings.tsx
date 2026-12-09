"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Camera, ImageUp, Trash2 } from "lucide-react"
import { useUser } from "@/context/UserContext"
import { apiFetch } from "@/lib/api-fetch"
import { UserProfileAvatar } from "@/components/ProfileSwitcher"
import { AvatarCropDialog } from "@/components/AvatarCropDialog"
import { SectionHeading } from "@/components/hub/SectionHeading"
import { Button } from "@/components/ui/button"
import { sectionPadClass } from "@/components/ui/styles"
import { cn, glassPanelClass } from "@/lib/utils"

const MAX_FILE_BEFORE_CROP = 12 * 1024 * 1024

export function ProfilePhotoSettings({ className }: { className?: string } = {}) {
  const { user, switchUser, refreshUsers } = useUser()
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [cropOpen, setCropOpen] = useState(false)
  const [cropSrc, setCropSrc] = useState<string | null>(null)
  const cropSrcRef = useRef<string | null>(null)

  useEffect(() => {
    cropSrcRef.current = cropSrc
  }, [cropSrc])

  useEffect(() => {
    return () => {
      const u = cropSrcRef.current
      if (u) URL.revokeObjectURL(u)
    }
  }, [])

  const closeCrop = useCallback(() => {
    setCropOpen(false)
    setCropSrc((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
  }, [])

  const onPick = useCallback(() => {
    setMessage("")
    inputRef.current?.click()
  }, [])

  const onFile = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file || !user) return

    const okType =
      file.type === "image/jpeg" ||
      file.type === "image/png" ||
      file.type === "image/webp"
    if (!okType) {
      setMessage("Use a JPEG, PNG, or WebP image.")
      return
    }
    if (file.size > MAX_FILE_BEFORE_CROP) {
      setMessage("Image is too large. Choose one under 12 MB.")
      return
    }

    setMessage("")
    const url = URL.createObjectURL(file)
    setCropSrc(url)
    setCropOpen(true)
  }, [user])

  const uploadAvatarBlob = useCallback(
    async (blob: Blob): Promise<boolean> => {
      if (!user) return false
      setBusy(true)
      setMessage("")
      try {
        const file = new File([blob], "avatar.jpg", { type: "image/jpeg" })
        const fd = new FormData()
        fd.set("file", file)
        const res = await apiFetch("/api/users/avatar", { method: "POST", body: fd })
        const data = await res.json()
        if (!res.ok) {
          setMessage(data.error || "Upload failed")
          return false
        }
        if (data.user) {
          switchUser(data.user)
          await refreshUsers()
        }
        return true
      } catch {
        setMessage("Network error")
        return false
      } finally {
        setBusy(false)
      }
    },
    [user, switchUser, refreshUsers]
  )

  const onRemove = useCallback(async () => {
    if (!user?.avatarUrl) return
    setBusy(true)
    setMessage("")
    try {
      const res = await apiFetch("/api/users/avatar", { method: "DELETE" })
      const data = await res.json()
      if (!res.ok) {
        setMessage(data.error || "Remove failed")
        return
      }
      if (data.user) {
        switchUser(data.user)
        await refreshUsers()
      }
    } catch {
      setMessage("Network error")
    } finally {
      setBusy(false)
    }
  }, [user?.avatarUrl, switchUser, refreshUsers])

  if (!user) return null

  const hasPhoto = Boolean(user.avatarUrl)

  return (
    <section
      id="profile-photo"
      aria-label="Profile photo"
      className={cn(glassPanelClass, "scroll-mt-4 space-y-5", sectionPadClass, className)}
    >
      <AvatarCropDialog
        open={cropOpen}
        imageSrc={cropSrc}
        onOpenChange={(open) => {
          if (!open) closeCrop()
        }}
        onCropped={uploadAvatarBlob}
      />
      <SectionHeading
        icon={Camera}
        title="Profile photo"
        description="Shown on your profile, the Crew Board and the leaderboard."
      />
      <div className="hud-divider" />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <UserProfileAvatar user={user} size="xl" noPhotoStyle="color" />
        <div className="min-w-[9rem] flex-1 space-y-2.5">
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={onFile}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="glass" onClick={onPick} disabled={busy}>
              <ImageUp aria-hidden />
              {busy ? "Saving…" : hasPhoto ? "Change photo" : "Upload photo"}
            </Button>
            {hasPhoto && (
              <Button type="button" size="sm" variant="destructive" onClick={onRemove} disabled={busy}>
                <Trash2 aria-hidden />
                Remove
              </Button>
            )}
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            JPEG, PNG or WebP, up to 12 MB. You can crop it to a square before saving.
          </p>
        </div>
      </div>
      {message && (
        <p role="alert" className="text-xs text-destructive">
          {message}
        </p>
      )}
    </section>
  )
}
