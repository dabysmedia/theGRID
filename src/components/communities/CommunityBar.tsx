"use client"

import { useId, useState } from "react"
import { Check } from "lucide-react"
import { CommunityTile } from "@/components/communities/CommunityTile"
import { useCommunities } from "@/components/communities/useCommunities"
import { HubCollapse } from "@/components/hub/HubMotion"
import { Button } from "@/components/ui/button"
import { NativeSelect } from "@/components/ui/native-select"
import { useUser } from "@/context/UserContext"
import { communitiesApi, notifyCommunityChanged } from "@/lib/communities/client"
import { cn } from "@/lib/utils"

/**
 * Above a crew surface (the hub's activity list, the Community board): invites waiting for
 * you, and which community the surface shows when you're in more than one. Folded away,
 * but kept mounted, for anyone in a single community with no invites, so the crew looks
 * exactly as it always has.
 */
export function CommunityBar({ className }: { className?: string }) {
  const { user } = useUser()
  const { data, replace } = useCommunities(user?.id)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const selectId = useId()

  const communities = data?.communities ?? []
  const invites = data?.invites ?? []
  const switching = communities.length > 1
  const open = switching || invites.length > 0
  const active = communities.find((community) => community.id === data?.activeCommunityId)

  const run = async (task: () => ReturnType<typeof communitiesApi.list>) => {
    setBusy(true)
    setMessage("")
    try {
      replace(await task())
      notifyCommunityChanged()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Something went wrong. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <HubCollapse open={open}>
      <div inert={!open} className={cn("space-y-2", className)}>
        {invites.map((invite) => (
          <div
            key={invite.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-primary/25 bg-primary/[0.06] p-2.5"
          >
            <CommunityTile community={invite.community} size="sm" />
            <p className="min-w-0 flex-1 text-sm leading-snug">
              <span className="text-muted-foreground">
                {invite.invitedBy ? `${invite.invitedBy} invited you to ` : "You're invited to "}
              </span>
              <span className="font-medium">{invite.community.name}</span>
            </p>
            <span className="flex gap-1.5">
              <Button
                type="button"
                size="xs"
                disabled={busy}
                onClick={() => run(() => communitiesApi.respond(invite.id, "accept"))}
              >
                <Check aria-hidden /> Join
              </Button>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={busy}
                onClick={() => run(() => communitiesApi.respond(invite.id, "decline"))}
              >
                Decline
              </Button>
            </span>
          </div>
        ))}
        {switching && (
          <div className="flex items-center gap-2">
            {active && <CommunityTile community={active} size="sm" />}
            <label htmlFor={selectId} className="sr-only">
              Community shown
            </label>
            <NativeSelect
              id={selectId}
              size="sm"
              value={data?.activeCommunityId ?? ""}
              disabled={busy}
              onChange={(event) => {
                const communityId = event.target.value
                if (communityId && communityId !== data?.activeCommunityId)
                  void run(() => communitiesApi.setActive(communityId))
              }}
              className="min-w-0 max-w-[16rem] flex-1 sm:flex-none"
            >
              {communities.map((community) => (
                <option key={community.id} value={community.id}>
                  {community.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
        {message && (
          <p role="alert" className="text-xs text-destructive">
            {message}
          </p>
        )}
      </div>
    </HubCollapse>
  )
}
