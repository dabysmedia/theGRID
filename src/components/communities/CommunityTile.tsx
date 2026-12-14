"use client"

import { useState } from "react"
import { cn } from "@/lib/utils"

/** A community's image, or its initial on its colour when it has none (or the file is gone). */
export function CommunityTile({
  community,
  size = "md",
  className,
}: {
  community: { name: string; imageUrl: string | null; color: string }
  size?: "xs" | "sm" | "md" | "lg"
  className?: string
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const showImage = Boolean(community.imageUrl) && failedUrl !== community.imageUrl
  const sizeClass =
    size === "lg"
      ? "size-16 rounded-2xl text-2xl"
      : size === "md"
        ? "size-11 rounded-xl text-lg"
        : size === "sm"
          ? "size-8 rounded-lg text-sm"
          : "size-5 rounded-md text-[10px]"
  const color = /^#[0-9a-f]{6}$/i.test(community.color) ? community.color : "#14b8a6"
  return (
    <span
      aria-hidden
      className={cn(
        "relative grid shrink-0 place-items-center overflow-hidden border font-kelly-slab leading-none text-white",
        sizeClass,
        className,
      )}
      style={
        showImage
          ? { borderColor: "rgb(255 255 255 / 0.12)" }
          : {
              borderColor: color + "66",
              backgroundImage: `linear-gradient(145deg, ${color}cc, ${color}55)`,
            }
      }
    >
      {showImage ? (
        <img
          src={community.imageUrl!}
          alt=""
          className="size-full object-cover"
          onError={() => setFailedUrl(community.imageUrl)}
        />
      ) : (
        (community.name.trim()[0] ?? "?").toUpperCase()
      )}
    </span>
  )
}
