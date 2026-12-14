"use client"

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { Check, ChevronDown, Crown, ImageUp, Plus, Search, Trash2, UserPlus, X } from "lucide-react"
import { AvatarCropDialog } from "@/components/AvatarCropDialog"
import { UserProfileAvatar } from "@/components/ProfileSwitcher"
import { CommunityTile } from "@/components/communities/CommunityTile"
import { useCommunities } from "@/components/communities/useCommunities"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { useUser } from "@/context/UserContext"
import { communitiesApi, notifyCommunityChanged } from "@/lib/communities/client"
import { COMMUNITY_COLORS, COMMUNITY_NAME_MAX, COMMUNITY_SEARCH_MIN } from "@/lib/communities/rules"
import type {
  CommunitiesResponse,
  CommunityDetail,
  CommunityInviteCandidate,
  CommunitySummary,
} from "@/lib/communities/types"
import { cn } from "@/lib/utils"

const members = (count: number) => `${count} ${count === 1 ? "member" : "members"}`

/** One line under a section: what the section means, in plain words. */
function Note({ children }: { children: ReactNode }) {
  return <p className="text-xs leading-relaxed text-muted-foreground">{children}</p>
}

function ErrorLine({ message }: { message: string }) {
  if (!message) return null
  return (
    <p role="alert" className="text-xs text-destructive">
      {message}
    </p>
  )
}

/** A button that asks once more before doing something that can't be undone. */
function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  disabled,
  icon,
}: {
  label: string
  confirmLabel: string
  onConfirm: () => void
  disabled?: boolean
  icon?: ReactNode
}) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => setArmed(false), 4000)
    return () => window.clearTimeout(timer)
  }, [armed])
  return (
    <Button
      type="button"
      size="xs"
      variant={armed ? "destructive" : "ghost"}
      disabled={disabled}
      onClick={() => {
        if (!armed) return setArmed(true)
        setArmed(false)
        onConfirm()
      }}
      className={cn(!armed && "text-muted-foreground hover:text-destructive")}
    >
      {icon}
      {armed ? confirmLabel : label}
    </Button>
  )
}

/**
 * Profile → Communities: invites waiting for you, the communities you're in (which one the
 * hub shows, members, and for organizers name/image/colour, invites and roles), and a way
 * to start a new one.
 */
export function CommunitiesSettings() {
  const { user } = useUser()
  const { data, error, reload, replace } = useCommunities(user?.id)
  const [open, setOpen] = useState<string | null>(null)

  if (!user) return null
  if (!data) {
    return error ? (
      <p role="alert" className="text-sm text-muted-foreground">
        Could not load your communities.{" "}
        <button type="button" className="font-medium text-primary hover:underline" onClick={reload}>
          Retry
        </button>
      </p>
    ) : (
      <div role="status" aria-label="Loading communities" className="skeleton h-24 rounded-2xl" />
    )
  }

  const changed = (next?: CommunitiesResponse) => {
    if (next) replace(next)
    notifyCommunityChanged()
  }

  return (
    <div className="space-y-5">
      {data.invites.length > 0 && (
        <section aria-label="Invites" className="space-y-2.5">
          <h3 className="type-hud-caption text-primary">Invites</h3>
          <ul className="space-y-2">
            {data.invites.map((invite) => (
              <InviteRow key={invite.id} invite={invite} onAnswered={changed} />
            ))}
          </ul>
          <Note>Joining lets that community&rsquo;s members see your activity, grades and PRs. You can leave any time.</Note>
        </section>
      )}

      <section aria-label="Your communities" className="space-y-2.5">
        <h3 className="type-hud-caption text-muted-foreground">Your communities</h3>
        {data.communities.length === 0 ? (
          <Note>You&rsquo;re not in any community, so the crew board shows only you.</Note>
        ) : (
          <ul className="space-y-2">
            {data.communities.map((community) => (
              <CommunityRow
                key={community.id}
                community={community}
                showing={community.id === data.activeCommunityId}
                canSwitch={data.communities.length > 1}
                open={open === community.id}
                onToggle={() => setOpen((current) => (current === community.id ? null : community.id))}
                onChanged={changed}
                onLeft={() => {
                  setOpen(null)
                  reload()
                  notifyCommunityChanged()
                }}
                viewerId={user.id}
              />
            ))}
          </ul>
        )}
      </section>

      <CreateCommunity
        onCreated={(community) => {
          setOpen(community.id)
          reload()
          notifyCommunityChanged()
        }}
      />
    </div>
  )
}

function InviteRow({
  invite,
  onAnswered,
}: {
  invite: CommunitiesResponse["invites"][number]
  onAnswered: (next: CommunitiesResponse) => void
}) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const answer = async (action: "accept" | "decline") => {
    setBusy(true)
    setMessage("")
    try {
      onAnswered(await communitiesApi.respond(invite.id, action))
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not answer the invite.")
      setBusy(false)
    }
  }
  return (
    <li className="rounded-2xl border border-primary/25 bg-primary/[0.06] p-3">
      <div className="flex items-center gap-3">
        <CommunityTile community={invite.community} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{invite.community.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {invite.invitedBy ? `${invite.invitedBy} invited you` : "You're invited"} ·{" "}
            {members(invite.community.memberCount)}
          </p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <Button type="button" size="sm" onClick={() => answer("accept")} disabled={busy}>
          <Check aria-hidden /> Join
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => answer("decline")} disabled={busy}>
          Decline
        </Button>
      </div>
      <div className="mt-2">
        <ErrorLine message={message} />
      </div>
    </li>
  )
}

function CommunityRow({
  community,
  showing,
  canSwitch,
  open,
  onToggle,
  onChanged,
  onLeft,
  viewerId,
}: {
  community: CommunitySummary
  showing: boolean
  canSwitch: boolean
  open: boolean
  onToggle: () => void
  onChanged: (next?: CommunitiesResponse) => void
  onLeft: () => void
  viewerId: string
}) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const show = async () => {
    setBusy(true)
    setMessage("")
    try {
      onChanged(await communitiesApi.setActive(community.id))
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not switch.")
    } finally {
      setBusy(false)
    }
  }
  const panelId = "community-" + community.id
  return (
    <li
      className={cn(
        "rounded-2xl border bg-white/[0.02]",
        showing && canSwitch ? "border-teal-300/30" : "border-white/10",
      )}
    >
      <div className="flex items-center gap-3 p-3">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <CommunityTile community={community} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{community.name}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {community.role === "organizer" && (
                <>
                  <Crown aria-hidden className="mb-px mr-1 inline size-3 text-amber-300" />
                  Organizer ·{" "}
                </>
              )}
              {members(community.memberCount)}
            </span>
          </span>
          <ChevronDown
            aria-hidden
            className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
          />
        </button>
      </div>
      {canSwitch && (
        // Under the name (aligned with it), so the name and member count keep the full width.
        <div className="-mt-1 flex items-center px-3 pb-3 pl-[4.25rem]">
          {showing ? (
            <span className="rounded-full border border-teal-300/30 bg-teal-300/10 px-2.5 py-1 text-[11px] font-medium text-teal-200">
              Showing on hub
            </span>
          ) : (
            <Button type="button" size="xs" variant="outline" onClick={show} disabled={busy}>
              Show on hub
            </Button>
          )}
        </div>
      )}
      {message && (
        <div className="px-3 pb-3">
          <ErrorLine message={message} />
        </div>
      )}
      {open && (
        <div id={panelId} className="ui-view-enter border-t border-white/10 p-3">
          <CommunityManage
            communityId={community.id}
            viewerId={viewerId}
            onChanged={() => onChanged()}
            onLeft={onLeft}
          />
        </div>
      )}
    </li>
  )
}

/** One community opened: organizer edits, invites, members, and leaving. */
function CommunityManage({
  communityId,
  viewerId,
  onChanged,
  onLeft,
}: {
  communityId: string
  viewerId: string
  onChanged: () => void
  onLeft: () => void
}) {
  const [detail, setDetail] = useState<CommunityDetail | null>(null)
  const [loadError, setLoadError] = useState("")
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    communitiesApi
      .detail(communityId)
      .then((next) => live && setDetail(next))
      .catch((err) => live && setLoadError(err instanceof Error ? err.message : "Could not load."))
    return () => {
      live = false
    }
  }, [communityId])

  /** Runs an action; a returned detail replaces the page, and the hub refetches. */
  const act = useCallback(
    async (run: () => Promise<CommunityDetail | void>) => {
      setBusy(true)
      setMessage("")
      try {
        const next = await run()
        if (next) setDetail(next)
        onChanged()
        return true
      } catch (err) {
        setMessage(err instanceof Error ? err.message : "Something went wrong. Try again.")
        return false
      } finally {
        setBusy(false)
      }
    },
    [onChanged],
  )

  if (!detail) {
    return loadError ? (
      <ErrorLine message={loadError} />
    ) : (
      <div role="status" aria-label="Loading community" className="skeleton h-20 rounded-xl" />
    )
  }
  const organizer = detail.role === "organizer"

  const leave = async () => {
    setBusy(true)
    setMessage("")
    try {
      await communitiesApi.removeMember(communityId, viewerId)
      onLeft()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not leave.")
      setBusy(false)
    }
  }
  const remove = async () => {
    setBusy(true)
    setMessage("")
    try {
      await communitiesApi.remove(communityId)
      onLeft()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not delete.")
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      {organizer && <OrganizerEdit detail={detail} busy={busy} act={act} />}
      {organizer && <InvitePeople detail={detail} busy={busy} act={act} />}

      <section aria-label="Members" className="space-y-2">
        <h4 className="type-hud-caption text-muted-foreground">{members(detail.members.length)}</h4>
        <ul className="divide-y divide-white/[0.06]">
          {detail.members.map((member) => {
            const you = member.id === viewerId
            return (
              <li key={member.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <UserProfileAvatar user={member} size="sm" noPhotoStyle="color" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">
                    {member.name}
                    {you && <span className="ml-1.5 text-[11px] font-medium text-teal-200">You</span>}
                  </span>
                  {member.role === "organizer" && (
                    <span className="block text-[11px] text-amber-200/90">Organizer</span>
                  )}
                </span>
                {organizer && !you && (
                  <span className="flex shrink-0 gap-1">
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      disabled={busy}
                      onClick={() =>
                        act(() =>
                          communitiesApi.setRole(
                            communityId,
                            member.id,
                            member.role === "organizer" ? "member" : "organizer",
                          ),
                        )
                      }
                    >
                      {member.role === "organizer" ? "Make member" : "Make organizer"}
                    </Button>
                    <ConfirmButton
                      label="Remove"
                      confirmLabel="Remove?"
                      disabled={busy}
                      onConfirm={() =>
                        act(async () => {
                          await communitiesApi.removeMember(communityId, member.id)
                          return communitiesApi.detail(communityId)
                        })
                      }
                    />
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      <ErrorLine message={message} />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
        <Note>Leaving hides you from its members and them from you.</Note>
        <span className="flex gap-1">
          <ConfirmButton label="Leave" confirmLabel="Leave community?" disabled={busy} onConfirm={leave} />
          {organizer && !detail.isDefault && (
            <ConfirmButton
              label="Delete"
              confirmLabel="Delete for everyone?"
              disabled={busy}
              onConfirm={remove}
              icon={<Trash2 aria-hidden />}
            />
          )}
        </span>
      </div>
    </div>
  )
}

type Act = (run: () => Promise<CommunityDetail | void>) => Promise<boolean>

function OrganizerEdit({ detail, busy, act }: { detail: CommunityDetail; busy: boolean; act: Act }) {
  const [name, setName] = useState(detail.name)
  const [cropSrc, setCropSrc] = useState<string | null>(null)
  const [pickError, setPickError] = useState("")
  const fileRef = useRef<HTMLInputElement>(null)
  const dirty = name.trim() && name.trim() !== detail.name

  useEffect(() => {
    return () => {
      if (cropSrc) URL.revokeObjectURL(cropSrc)
    }
  }, [cropSrc])

  const save = (event: FormEvent) => {
    event.preventDefault()
    if (dirty) void act(() => communitiesApi.update(detail.id, { name: name.trim() }))
  }

  return (
    <section aria-label="Edit community" className="space-y-3">
      <AvatarCropDialog
        open={cropSrc != null}
        imageSrc={cropSrc}
        onOpenChange={(next) => {
          if (!next) setCropSrc(null)
        }}
        onCropped={(blob) => act(() => communitiesApi.uploadImage(detail.id, blob))}
        cropShape="rect"
      />
      <div className="flex items-center gap-3">
        <CommunityTile community={detail} size="lg" />
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ""
              if (!file) return
              if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
                setPickError("Use a JPEG, PNG, or WebP image.")
                return
              }
              setPickError("")
              setCropSrc(URL.createObjectURL(file))
            }}
          />
          <Button type="button" size="xs" variant="glass" disabled={busy} onClick={() => fileRef.current?.click()}>
            <ImageUp aria-hidden /> {detail.imageUrl ? "Change image" : "Add image"}
          </Button>
          {detail.imageUrl && (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={busy}
              onClick={() => act(() => communitiesApi.removeImage(detail.id))}
            >
              Remove image
            </Button>
          )}
        </div>
      </div>
      <ErrorLine message={pickError} />
      {!detail.imageUrl && (
        <div role="radiogroup" aria-label="Tile colour" className="flex flex-wrap gap-2">
          {COMMUNITY_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              role="radio"
              aria-checked={detail.color === color}
              aria-label={"Colour " + color}
              disabled={busy}
              onClick={() => act(() => communitiesApi.update(detail.id, { color }))}
              className={cn(
                "size-7 rounded-full border-2 transition-transform active:scale-95",
                detail.color === color ? "border-white" : "border-transparent",
              )}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
      )}
      <form onSubmit={save} className="flex gap-2">
        <label className="sr-only" htmlFor={"community-name-" + detail.id}>
          Community name
        </label>
        <Input
          id={"community-name-" + detail.id}
          value={name}
          maxLength={COMMUNITY_NAME_MAX}
          onChange={(event) => setName(event.target.value)}
          className="flex-1"
        />
        <Button type="submit" size="sm" variant="outline" disabled={busy || !dirty}>
          Save name
        </Button>
      </form>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm">New profiles join automatically</p>
          <Note>Anyone who creates a profile on theGRID starts in this community.</Note>
        </div>
        <Switch
          checked={detail.autoJoin}
          disabled={busy}
          aria-label="New profiles join automatically"
          onCheckedChange={(autoJoin) => act(() => communitiesApi.update(detail.id, { autoJoin }))}
        />
      </div>
    </section>
  )
}

function InvitePeople({ detail, busy, act }: { detail: CommunityDetail; busy: boolean; act: Act }) {
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<CommunityInviteCandidate[] | null>(null)
  const trimmed = query.trim()

  useEffect(() => {
    if (trimmed.length < COMMUNITY_SEARCH_MIN) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      communitiesApi
        .search(detail.id, trimmed, controller.signal)
        .then((data) => setResults(data.candidates))
        .catch(() => {
          if (!controller.signal.aborted) setResults([])
        })
    }, 250)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
    // pendingInvites: refresh the "Invited" marks after inviting someone.
  }, [detail.id, trimmed, detail.pendingInvites])

  const searching = trimmed.length >= COMMUNITY_SEARCH_MIN
  return (
    <section aria-label="Invite people" className="space-y-2.5">
      <h4 className="type-hud-caption text-muted-foreground">Invite people</h4>
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <label className="sr-only" htmlFor={"community-search-" + detail.id}>
          Search profiles by name
        </label>
        <Input
          id={"community-search-" + detail.id}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by name"
          autoComplete="off"
          className="pl-9"
        />
      </div>
      {searching && results && (
        <ul aria-label="Matching profiles" className="space-y-1">
          {results.length === 0 && <Note>No one by that name who isn&rsquo;t already a member.</Note>}
          {results.map((person) => (
            <li key={person.id} className="flex items-center gap-3 py-1">
              <UserProfileAvatar user={person} size="sm" noPhotoStyle="color" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{person.name}</span>
                <span className="block text-[11px] text-muted-foreground">On theGRID since {sinceLabel(person.since)}</span>
              </span>
              {person.invited ? (
                <span className="text-xs text-muted-foreground">Invited</span>
              ) : (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={busy}
                  onClick={() => act(() => communitiesApi.invite(detail.id, person.id))}
                >
                  <UserPlus aria-hidden /> Invite
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {detail.pendingInvites.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Waiting for an answer</p>
          <ul className="space-y-1">
            {detail.pendingInvites.map((invite) => (
              <li key={invite.id} className="flex items-center gap-3 py-1">
                <UserProfileAvatar user={invite.user} size="sm" noPhotoStyle="color" />
                <span className="min-w-0 flex-1 truncate text-sm">{invite.user.name}</span>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => act(() => communitiesApi.withdraw(detail.id, invite.id))}
                >
                  <X aria-hidden /> Withdraw
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Note>They join only if they accept.</Note>
    </section>
  )
}

function sinceLabel(month: string) {
  const [year, m] = month.split("-").map(Number)
  if (!year || !m) return month
  return new Date(Date.UTC(year, m - 1, 15)).toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })
}

function CreateCommunity({ onCreated }: { onCreated: (community: CommunitySummary) => void }) {
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    setMessage("")
    try {
      const created = await communitiesApi.create(name.trim())
      setName("")
      onCreated(created)
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not create it.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <section aria-label="New community" className="space-y-2.5 border-t border-white/10 pt-4">
      <h3 className="type-hud-caption text-muted-foreground">Start a community</h3>
      <form onSubmit={submit} className="flex gap-2">
        <label className="sr-only" htmlFor="new-community-name">
          New community name
        </label>
        <Input
          id="new-community-name"
          value={name}
          maxLength={COMMUNITY_NAME_MAX}
          onChange={(event) => setName(event.target.value)}
          placeholder="Gym, family, work…"
          className="flex-1"
        />
        <Button type="submit" size="sm" disabled={busy || !name.trim()}>
          <Plus aria-hidden /> Create
        </Button>
      </form>
      <ErrorLine message={message} />
      <Note>You&rsquo;ll be its organizer: you can name it, add an image and invite people.</Note>
    </section>
  )
}
