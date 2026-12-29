import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Edit3,
  ExternalLink,
  FolderPlus,
  HardDrive,
  Headphones,
  Link2,
  Trash2,
} from 'lucide-react'
import { useState } from 'react'
import { AddToBookshelfButton } from '../components/AddToBookshelfButton'
import { EditMetaModal } from '../components/EditMetaModal'
import { ReviewEditor } from '../components/ReviewEditor'
import {
  formatBadgeClass,
  formatBytes,
  formatRelativeDate,
  getStatusMeta,
  isAudioFormat,
  placeholderGradient,
} from '../lib/format'
import type {
  Collection,
  Item,
  ReviewInput,
  UpdateMetadataInput,
} from '../types/models'

interface ItemDetailViewProps {
  item: Item
  collections: Collection[]
  builtinFormats: Set<string>
  statuses: string[]
  maxReviewLength: number
  onBack: () => void
  onRead: (item: Item) => void
  onOpenExternally: (item: Item) => void
  onSaveReview: (input: ReviewInput) => Promise<void>
  onUpdateMetadata: (input: UpdateMetadataInput) => Promise<void>
  onPickCover: () => Promise<void>
  onToggleCollection: (itemId: string, collectionId: string) => Promise<void>
  onCreateCollection: (name: string) => Promise<Collection>
  onDelete: (item: Item, deleteManagedFile: boolean) => Promise<void>
}

/**
 * Steam library game-page inspired book detail view.
 * Top blurred hero + crisp cover + green Read/Resume CTA, followed by
 * your rating & short review editor, collection toggles, and file info.
 */
export function ItemDetailView({
  item,
  collections,
  builtinFormats,
  statuses,
  maxReviewLength,
  onBack,
  onRead,
  onOpenExternally,
  onSaveReview,
  onUpdateMetadata,
  onPickCover,
  onToggleCollection,
  onCreateCollection,
  onDelete,
}: ItemDetailViewProps) {
  const [editingMeta, setEditingMeta] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const canReadBuiltin = builtinFormats.has(item.format.toLowerCase())
  const isAudio = isAudioFormat(item.format)
  const statusInfo = getStatusMeta(item.status)
  const isResume = item.progressPct > 0 && item.progressPct < 100

  return (
    <div className="pb-16">
      {/* Hero Banner */}
      <div className="relative border-b border-white/8 bg-[var(--steam-bg)]">
        {/* Clip only the blurred backdrop so the Add to Bookshelf popover floats freely */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {item.coverUrl ? (
            <img
              src={`${item.coverUrl}?v=${encodeURIComponent(item.updatedAt)}`}
              alt=""
              aria-hidden="true"
              className="h-full w-full scale-110 object-cover opacity-30 blur-2xl"
            />
          ) : (
            <div
              className={`h-full w-full bg-gradient-to-br opacity-45 ${placeholderGradient(
                item.title,
              )}`}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--steam-bg)] via-[var(--steam-bg)]/70 to-[var(--steam-bg)]/30" />
        </div>

        <div className="relative z-10 px-4 pt-5 pb-6 sm:px-8 sm:pt-6 sm:pb-8">
          <button
            onClick={onBack}
            className="mb-5 inline-flex items-center gap-1.5 rounded-lg bg-black/35 px-3 py-1.5 text-xs font-medium text-[#cbd6e2] backdrop-blur-sm transition hover:bg-black/55 hover:text-white sm:mb-6"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>

          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:gap-7">
            {/* Cover */}
            <div className="h-[200px] w-[134px] shrink-0 overflow-hidden rounded-xl border border-white/15 bg-[var(--steam-bg-elevated)] shadow-2xl sm:h-[250px] sm:w-[168px]">
              {item.coverUrl ? (
                <img
                  src={`${item.coverUrl}?v=${encodeURIComponent(item.updatedAt)}`}
                  alt={item.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div
                  className={`flex h-full w-full items-center justify-center bg-gradient-to-br p-4 text-center ${placeholderGradient(
                    item.title,
                  )}`}
                >
                  <span className="text-sm font-semibold text-white/90">
                    {item.title}
                  </span>
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${formatBadgeClass(
                    item.format,
                  )}`}
                >
                  {item.format}
                </span>
                <span
                  className={`rounded border px-2 py-0.5 text-[11px] font-medium ${statusInfo.className}`}
                >
                  {statusInfo.label}
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-white/10 bg-black/40 px-2 py-0.5 text-[11px] text-[#cbd6e2]">
                  {item.storageMode === 'managed' ? (
                    <HardDrive className="h-3 w-3 text-[var(--steam-accent)]" />
                  ) : (
                    <Link2 className="h-3 w-3 text-[#93a4b8]" />
                  )}
                  {item.storageMode === 'managed' ? 'Managed Copy' : 'In-Place'}
                </span>
                {item.missing && (
                  <span className="inline-flex items-center gap-1 rounded border border-rose-400/50 bg-rose-950/80 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                    <AlertTriangle className="h-3 w-3" />
                    File Missing
                  </span>
                )}
              </div>

              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl md:text-4xl">
                {item.title}
              </h1>
              <p className="text-base text-[#b8c7d9]">
                {item.author || 'Unknown author'}
              </p>

              {/* Progress bar */}
              {item.progressPct > 0 && (
                <div className="flex max-w-sm items-center gap-3 pt-1">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/15">
                    <div
                      className={`h-full rounded-full ${
                        item.status === 'finished'
                          ? 'bg-emerald-400'
                          : 'bg-[var(--steam-accent)]'
                      }`}
                      style={{ width: `${Math.min(100, item.progressPct)}%` }}
                    />
                  </div>
                  <span className="text-xs font-medium text-[#cbd6e2]">
                    {Math.round(item.progressPct)}% complete
                  </span>
                </div>
              )}

              {/* Action bar */}
              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                {canReadBuiltin && !item.missing && (
                  <button
                    onClick={() => onRead(item)}
                    className="theme-btn-action flex items-center gap-2 rounded-lg px-6 py-2.5 text-sm font-semibold shadow-lg"
                  >
                    {isAudio ? (
                      <Headphones className="h-4.5 w-4.5" />
                    ) : (
                      <BookOpen className="h-4.5 w-4.5" />
                    )}
                    {isResume
                      ? `Resume · ${Math.round(item.progressPct)}%`
                      : isAudio
                        ? 'Listen Now'
                        : 'Read Now'}
                  </button>
                )}

                <button
                  disabled={item.missing}
                  onClick={() => onOpenExternally(item)}
                  className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition disabled:opacity-40 ${
                    canReadBuiltin
                      ? 'border border-white/12 bg-[var(--steam-surface)]/90 text-[#e6edf5] hover:border-[var(--steam-accent)]'
                      : 'theme-btn-action font-semibold'
                  }`}
                >
                  <ExternalLink className="h-4 w-4" />
                  Open Externally
                </button>

                <button
                  onClick={() => setEditingMeta(true)}
                  className="flex items-center gap-2 rounded-lg border border-white/12 bg-[var(--steam-surface)]/90 px-3.5 py-2.5 text-sm text-[#e6edf5] transition hover:border-[var(--steam-accent)]"
                >
                  <Edit3 className="h-4 w-4 text-[var(--steam-accent)]" />
                  Edit Info
                </button>

                <AddToBookshelfButton
                  item={item}
                  collections={collections}
                  onToggleCollection={onToggleCollection}
                  onCreateCollection={onCreateCollection}
                />

                <button
                  onClick={() => setConfirmDelete(true)}
                  className="rounded-lg border border-white/10 bg-[var(--steam-surface)]/60 p-2.5 text-[#93a4b8] transition hover:border-rose-500/50 hover:bg-rose-950/60 hover:text-rose-200"
                  title="Remove from library"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main two-column detail body */}
      <div className="grid grid-cols-1 gap-5 px-4 pt-6 sm:gap-6 sm:px-8 sm:pt-7 lg:grid-cols-3">
        {/* Left column: Review editor + Synopsis */}
        <div className="space-y-6 lg:col-span-2">
          <ReviewEditor
            item={item}
            statuses={statuses}
            maxReviewLength={maxReviewLength}
            onSave={onSaveReview}
          />

          <div className="rounded-xl border border-white/10 bg-[var(--steam-bg-elevated)] p-5">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-[#93a4b8]">
              Description
            </h3>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#cbd6e2]">
              {item.description || 'No description available. Click Edit Info to add one.'}
            </p>
            {item.tags.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {item.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-white/10 bg-[var(--steam-surface)] px-2.5 py-0.5 text-xs text-[var(--steam-accent)]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right column: Collections + File details */}
        <div className="space-y-6">
          {/* Collections assignment */}
          <div className="rounded-xl border border-white/10 bg-[var(--steam-bg-elevated)] p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-[#93a4b8]">
              <FolderPlus className="h-4 w-4 text-[var(--steam-accent)]" />
              Collections
            </div>
            {collections.length === 0 ? (
              <p className="text-xs text-[#627386]">
                No collections created yet. Head to Collections to make one.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {collections.map((col) => {
                  const assigned = item.collectionIds.includes(col.id)
                  return (
                    <button
                      key={col.id}
                      onClick={() => onToggleCollection(item.id, col.id)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        assigned
                          ? 'border-[var(--steam-accent)] bg-[var(--steam-accent-soft)] text-white'
                          : 'border-white/10 bg-[var(--steam-bg)] text-[#93a4b8] hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {assigned ? '✓ ' : '+ '}
                      {col.name}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Technical / File Details */}
          <div className="space-y-2.5 rounded-xl border border-white/10 bg-[var(--steam-bg-elevated)] p-5 text-xs">
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#93a4b8]">
              Book Info
            </h3>
            <MetaRow label="Format" value={item.format.toUpperCase()} />
            <MetaRow label="File Size" value={formatBytes(item.fileSize)} />
            {item.pageCount > 0 && (
              <MetaRow label="Pages" value={String(item.pageCount)} />
            )}
            {item.publisher && (
              <MetaRow label="Publisher" value={item.publisher} />
            )}
            {item.publishedDate && (
              <MetaRow label="Published" value={item.publishedDate} />
            )}
            {item.language && (
              <MetaRow label="Language" value={item.language} />
            )}
            <MetaRow
              label="Added"
              value={formatRelativeDate(item.addedAt)}
            />
            <MetaRow
              label="Last Opened"
              value={formatRelativeDate(item.lastOpenedAt)}
            />
            <div className="pt-2">
              <p className="text-[#627386]">Path</p>
              <p className="mt-0.5 break-all rounded bg-[var(--steam-bg)] px-2 py-1.5 font-mono text-[11px] text-[#93a4b8]">
                {item.filePath}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Metadata Editor Modal */}
      {editingMeta && (
        <EditMetaModal
          item={item}
          onClose={() => setEditingMeta(false)}
          onSave={onUpdateMetadata}
          onPickCover={onPickCover}
        />
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setConfirmDelete(false)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl border border-white/12 bg-[var(--steam-bg-elevated)] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold text-white">
              Remove from Library?
            </h3>
            <p className="text-sm text-[#93a4b8]">
              Remove <strong>{item.title}</strong> and its rating/review from
              LibraryOS?
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg px-4 py-2 text-sm text-[#93a4b8] hover:bg-white/6 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  await onDelete(item, false)
                  setConfirmDelete(false)
                }}
                className="rounded-lg bg-rose-600/90 px-4 py-2 text-sm font-medium text-white hover:bg-rose-500"
              >
                Remove Entry
              </button>
              {item.storageMode === 'managed' && (
                <button
                  onClick={async () => {
                    await onDelete(item, true)
                    setConfirmDelete(false)
                  }}
                  className="rounded-lg bg-rose-800 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700"
                >
                  Delete Copy Too
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-white/5 pb-1.5 last:border-0">
      <span className="text-[#627386]">{label}</span>
      <span className="truncate text-right text-[#cbd6e2]">{value}</span>
    </div>
  )
}
