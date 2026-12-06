import React from 'react';
import { EyeOff, FileQuestion, Pause, RotateCcw, Rss } from 'lucide-react';
import {
  digestEmptyCopy,
  digestEmptyShowsFeeds,
  type DigestEmptyMode,
} from '../../lib/emptyState';

interface DigestEmptyStateProps {
  /**
   * "muted" when every story in the digest was given a thumbs-down. "unavailable" when the feeds
   * carried stories whose pages gave nothing to read: the edition is not quiet, it could not be
   * read. "no-feeds" and "all-paused" say why there is nothing at all, so the screen never claims
   * the feeds were quiet when there was nothing being read.
   */
  mode: DigestEmptyMode;
  mutedCount: number;
  /** How many stories the edition carried that no page could supply. */
  unreadableCount?: number;
  onRestoreMuted: () => void;
  onManageSources: () => void;
  /** Opens the Feeds tab, where stories older than the digest window live. */
  onBrowseFeeds?: () => void;
}

export function DigestEmptyState({
  mode,
  mutedCount,
  unreadableCount = 0,
  onRestoreMuted,
  onManageSources,
  onBrowseFeeds,
}: DigestEmptyStateProps) {
  const copy = digestEmptyCopy(mode, { mutedCount, unreadableCount });
  const isMuted = mode === 'muted';
  const headingId = `digest-empty-${mode}-heading`;
  // A reader with nothing to browse is not offered a link to an empty Feeds page, and is asked to
  // add a source rather than to manage ones they do not have.
  const canBrowseFeeds = Boolean(onBrowseFeeds) && digestEmptyShowsFeeds(mode);
  const manageLabel = mode === 'no-feeds' ? 'Add sources' : 'Manage sources';

  return (
    <section
      aria-labelledby={headingId}
      className="animate-fade-in paper-rule py-10 text-center"
    >
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-[#c9bc9f] bg-[#ece4d1]">
        {isMuted ? (
          <EyeOff className="h-5 w-5 text-[#6f675c]" />
        ) : mode === 'unavailable' ? (
          <FileQuestion className="h-5 w-5 text-[#6f675c]" />
        ) : mode === 'all-paused' ? (
          <Pause className="h-5 w-5 text-[#6f675c]" />
        ) : (
          <Rss className="h-5 w-5 text-[#6f675c]" />
        )}
      </div>

      <div role="status">
        <h3 id={headingId} className="font-serif text-base font-semibold tracking-tight text-[#1c1a17]">
          {copy.heading}
        </h3>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-[#6f675c]">
          {copy.body}
        </p>
      </div>

      <div className="mt-6 flex flex-col items-stretch justify-center gap-2 sm:flex-row sm:items-center">
        {isMuted && mutedCount > 0 && (
          <button
            type="button"
            onClick={onRestoreMuted}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1c1a17] px-4 text-sm font-semibold text-[#f6f1e7] border border-[#1c1a17] transition hover:bg-[#3a352d]"
          >
            <RotateCcw className="h-4 w-4" />
            <span>{copy.restoreLabel}</span>
          </button>
        )}
        {!isMuted && canBrowseFeeds && (
          <button
            type="button"
            onClick={onBrowseFeeds}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#c9bc9f] px-4 text-sm font-medium text-[#1c1a17] transition hover:border-[#1c1a17]"
          >
            <Rss className="h-4 w-4" />
            <span>Browse older stories in Feeds</span>
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={onManageSources}
        className="mt-4 min-h-11 text-xs text-[#6f675c] underline underline-offset-2 transition hover:text-[#1c1a17]"
      >
        {manageLabel}
      </button>
    </section>
  );
}
