import {
  Camera,
  Check,
  Download,
  Star,
  Trash2,
  Upload,
  User,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { StarRating } from '../components/StarRating'
import { formatBytes, formatRelativeDate } from '../lib/format'
import type { Item, Profile, ReadingStats } from '../types/models'

interface ProfileViewProps {
  profile: Profile | null
  stats: ReadingStats | null
  items: Item[]
  onUpdateProfile: (displayName: string, bio: string) => Promise<void>
  onPickAvatar: () => Promise<void>
  onClearAvatar: () => Promise<void>
  onExportBackup: () => Promise<string>
  onImportBackup: () => Promise<number>
  onOpenDetail: (item: Item) => void
}

/**
 * Single local user profile page styled like a Steam profile showcase:
 * Avatar + bio header, reading stats tiles, offline JSON backup controls,
 * and a feed of every book you've rated or reviewed.
 */
export function ProfileView({
  profile,
  stats,
  items,
  onUpdateProfile,
  onPickAvatar,
  onClearAvatar,
  onExportBackup,
  onImportBackup,
  onOpenDetail,
}: ProfileViewProps) {
  const [editing, setEditing] = useState(false)
  const [displayName, setDisplayName] = useState(profile?.displayName ?? 'Reader')
  const [bio, setBio] = useState(profile?.bio ?? '')
  const [savedMsg, setSavedMsg] = useState('')
  const [backupMsg, setBackupMsg] = useState('')

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName)
      setBio(profile.bio)
    }
  }, [profile])

  const reviewedItems = items
    .filter((it) => it.rating !== null || it.reviewText.trim() !== '')
    .sort((a, b) =>
      (b.reviewUpdated ?? b.updatedAt).localeCompare(a.reviewUpdated ?? a.updatedAt),
    )

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    await onUpdateProfile(displayName, bio)
    setEditing(false)
    setSavedMsg('Profile saved')
    window.setTimeout(() => setSavedMsg(''), 2000)
  }

  return (
    <div className="space-y-6 px-4 py-5 pb-16 sm:space-y-8 sm:px-8 sm:py-6">
      {/* Steam-style profile header card */}
      <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[var(--steam-surface)] via-[var(--steam-bg-elevated)] to-[var(--steam-bg)] p-5 sm:p-7">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          {/* Avatar + hover controls */}
          <div className="group relative h-28 w-28 shrink-0 overflow-hidden rounded-2xl border-2 border-[var(--steam-accent)] bg-[var(--steam-bg)] shadow-xl">
            {profile?.avatarUrl ? (
              <img
                src={`${profile.avatarUrl}?v=${encodeURIComponent(profile.updatedAt)}`}
                alt={profile.displayName}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <User className="h-12 w-12 text-[var(--steam-accent)]" />
              </div>
            )}
            <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/60 opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100">
              <button
                onClick={onPickAvatar}
                className="rounded-lg bg-[var(--steam-accent-strong)] p-2 text-white hover:brightness-110"
                title="Change avatar"
              >
                <Camera className="h-4 w-4" />
              </button>
              {profile?.avatarUrl && (
                <button
                  onClick={onClearAvatar}
                  className="rounded-lg bg-rose-700 p-2 text-white hover:bg-rose-600"
                  title="Remove avatar"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="min-w-0 flex-1">
            {editing ? (
              <form onSubmit={handleSaveProfile} className="max-w-lg space-y-3">
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={60}
                  className="w-full rounded-lg border border-white/15 bg-[var(--steam-bg)] px-3 py-2 text-lg font-semibold text-white focus:border-[var(--steam-accent)]"
                />
                <textarea
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  maxLength={400}
                  placeholder="Short bio..."
                  className="w-full resize-none rounded-lg border border-white/15 bg-[var(--steam-bg)] px-3 py-2 text-sm text-[#cbd6e2] focus:border-[var(--steam-accent)]"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="rounded-lg bg-[var(--steam-accent-strong)] px-4 py-1.5 text-xs font-semibold text-white hover:brightness-110"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="rounded-lg px-3 py-1.5 text-xs text-[#93a4b8] hover:bg-white/8"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-2xl font-bold text-white sm:text-3xl">
                    {profile?.displayName ?? 'Reader'}
                  </h1>
                  <button
                    onClick={() => setEditing(true)}
                    className="rounded-lg border border-white/12 bg-[var(--steam-surface)] px-3 py-1 text-xs font-medium text-[#cbd6e2] transition hover:border-[var(--steam-accent)] hover:text-white"
                  >
                    Edit Profile
                  </button>
                  {savedMsg && (
                    <span className="flex items-center gap-1 text-xs text-emerald-400">
                      <Check className="h-3.5 w-3.5" />
                      {savedMsg}
                    </span>
                  )}
                </div>
                <p className="mt-2 max-w-2xl text-sm text-[#93a4b8]">
                  {profile?.bio || 'Add a short bio to personalize your profile.'}
                </p>
              </>
            )}
          </div>

          {/* Offline JSON backup buttons */}
          <div className="flex shrink-0 flex-col gap-2">
            <button
              onClick={async () => {
                const path = await onExportBackup()
                if (path) setBackupMsg(`Exported backup to ${path}`)
              }}
              className="flex items-center justify-center gap-2 rounded-lg border border-white/12 bg-[var(--steam-surface)] px-3.5 py-2 text-xs font-medium text-white transition hover:border-[var(--steam-accent)]"
            >
              <Download className="h-3.5 w-3.5 text-[var(--steam-accent)]" />
              Export JSON Backup
            </button>
            <button
              onClick={async () => {
                const count = await onImportBackup()
                if (count >= 0) {
                  setBackupMsg(`Restored annotations for ${count} matched book(s)`)
                }
              }}
              className="flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-[var(--steam-bg)] px-3.5 py-2 text-xs font-medium text-[#cbd6e2] transition hover:border-white/25 hover:text-white"
            >
              <Upload className="h-3.5 w-3.5 text-[#93a4b8]" />
              Import JSON Backup
            </button>
          </div>
        </div>

        {backupMsg && (
          <p className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-950/35 px-3 py-2 text-xs text-emerald-200">
            {backupMsg}
          </p>
        )}
      </section>

      {/* Stats Grid */}
      {stats && (
        <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <StatCard label="Books" value={String(stats.totalItems)} />
          <StatCard label="Reading" value={String(stats.readingCount)} />
          <StatCard label="Finished" value={String(stats.finishedCount)} />
          <StatCard label="Rated" value={String(stats.ratedCount)} />
          <StatCard
            label="Avg Rating"
            value={stats.ratedCount > 0 ? stats.averageRating.toFixed(1) : '—'}
          />
          <StatCard label="Disk Used" value={formatBytes(stats.totalBytes)} />
        </section>
      )}

      {/* Ratings & Reviews Feed */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Star className="h-5 w-5 text-amber-400" />
          <h2 className="text-lg font-semibold text-white">
            Your Ratings & Reviews ({reviewedItems.length})
          </h2>
        </div>

        {reviewedItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/12 bg-[var(--steam-bg-elevated)]/60 py-12 text-center text-sm text-[#627386]">
            No reviews yet. Open any book to add a rating and short review.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {reviewedItems.map((it) => (
              <button
                key={it.id}
                onClick={() => onOpenDetail(it)}
                className="steam-card flex gap-4 rounded-xl border border-white/10 bg-[var(--steam-bg-elevated)] p-4 text-left"
              >
                <div className="h-24 w-16 shrink-0 overflow-hidden rounded-lg bg-[var(--steam-bg)]">
                  {it.coverUrl ? (
                    <img
                      src={`${it.coverUrl}?v=${encodeURIComponent(it.updatedAt)}`}
                      alt={it.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center p-1 text-center text-[10px] text-[#93a4b8]">
                      {it.format.toUpperCase()}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {it.title}
                      </p>
                      <p className="truncate text-xs text-[#93a4b8]">
                        {it.author || 'Unknown author'}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-[#627386]">
                      {formatRelativeDate(it.reviewUpdated)}
                    </span>
                  </div>

                  {it.rating !== null && (
                    <div className="flex items-center gap-1.5">
                      <StarRating value={it.rating} readOnly size="sm" />
                      <span className="text-xs font-medium text-amber-300">
                        {it.rating.toFixed(1)}
                      </span>
                    </div>
                  )}

                  {it.reviewText && (
                    <p className="line-clamp-3 text-xs leading-relaxed text-[#cbd6e2]">
                      {it.reviewText}
                    </p>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-[var(--steam-bg-elevated)] p-4">
      <p className="text-2xl font-bold text-white">{value}</p>
      <p className="mt-0.5 text-xs text-[#93a4b8]">{label}</p>
    </div>
  )
}
