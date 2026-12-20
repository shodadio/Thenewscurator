import type { ReactNode } from 'react';
import { CalendarDays, CheckCheck, ChevronLeft, ChevronRight, LoaderCircle, RefreshCw } from 'lucide-react';

import type { DigestItem, SourceItem, TabId } from '../types';
import { useCarouselEdges } from './useCarouselEdges';
import { useFeedsScreen } from './useFeedsScreen';

interface FeedsScreenProps {
  articles: DigestItem[];
  loading: boolean;
  feedStreamFailed: boolean;
  renderKey: number;
  sources: SourceItem[];
  selectedFeedSource: string | null;
  readSourceIds: string[];
  refreshingAllFeeds: boolean;
  feedReturnToSources: boolean;
  feedArticleReturn: DigestItem | null;
  setActiveTab: (tab: TabId) => void;
  setFeedReturnToSources: (value: boolean) => void;
  returnToArticleFromFeed: () => void;
  handleOpenFeedStream: (sourceTitle: string, sourceId?: string, returnTo?: 'sources') => void;
  handleRetryFeedStream: () => void;
  handleRefreshAllFeeds: () => Promise<void>;
  markAllSourcesAsRead: () => void;
  markAllSourcesAsUnread: () => void;
  markTinyIcon: (event: React.SyntheticEvent<HTMLImageElement>) => void;
  getSourceAvatar: (feedUrl?: string) => string | undefined;
  sourceRailLabel: (title: string) => string;
  renderStoryEntry: (item: DigestItem, inSavedQueue: boolean) => ReactNode;
}

// The stream of what the reader follows, newest first, with the today filter and its paging.
// The filter and page size live in its hook, so changing them re-renders this screen alone.
export function FeedsScreen({
  articles,
  loading,
  feedStreamFailed,
  renderKey,
  sources,
  selectedFeedSource,
  readSourceIds,
  refreshingAllFeeds,
  feedReturnToSources,
  feedArticleReturn,
  setActiveTab,
  setFeedReturnToSources,
  returnToArticleFromFeed,
  handleOpenFeedStream,
  handleRetryFeedStream,
  handleRefreshAllFeeds,
  markAllSourcesAsRead,
  markAllSourcesAsUnread,
  markTinyIcon,
  getSourceAvatar,
  sourceRailLabel,
  renderStoryEntry,
}: FeedsScreenProps) {
  const { todayOnly, toggleTodayOnly, view, showMore } = useFeedsScreen({
    articles,
    loading,
    failed: feedStreamFailed,
    hasSources: sources.length > 0,
    renderKey,
  });
  const carousel = useCarouselEdges(sources.length);

  return (
      <div className="-mt-6 sm:-mt-8 space-y-6 animate-fade-in w-full max-w-full">
        {/* Top Circular Source Stories Carousel */}
        {/* The circle band pins itself under the header, so a feed can be picked from anywhere
            in a long list. It paints the paper behind it, so the list scrolls under it rather
            than through it, and stays below the header in the stacking order. */}
        <div className="sticky top-[var(--masthead-height,0px)] z-20 -mx-4 sm:-mx-6 bg-paper">
          <div
            ref={carousel.ref}
            onScroll={carousel.measure}
            className="overflow-x-auto no-scrollbar py-2 px-4 sm:px-6"
          >
            <div className="flex items-center gap-4 min-w-max">
              {/* "All" feeds circle */}
              <button
                type="button"
                onClick={() => handleOpenFeedStream('all')}
                className="flex flex-col items-center gap-2 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
              >
                <div className={`relative w-16 h-16 rounded-full p-0.5 transition-transform group-hover:scale-105 ${
                  !selectedFeedSource || selectedFeedSource === 'all'
                    ? 'bg-ink ring-2 ring-ink/30'
                    : 'bg-[#d8cdb4]'
                }`}>
                  <div className="w-full h-full rounded-full bg-[#ece4d1] flex items-center justify-center overflow-hidden border-2 border-paper">
                    <span className="text-xs font-bold text-[#3f3a33]">ALL</span>
                  </div>
                </div>
                <span className={`min-h-[2rem] w-[76px] text-center text-xs font-medium leading-tight line-clamp-2 break-words ${
                  !selectedFeedSource || selectedFeedSource === 'all' ? 'text-ink font-semibold' : 'text-ink-muted'
                }`}>
                  All Feeds
                </span>
              </button>
  
              {sources.map((src) => {
                const isSelected = selectedFeedSource === src.title;
                const isUnread = !readSourceIds.includes(src.id);
                const avatarUrl = getSourceAvatar(src.feedUrl);
                return (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => handleOpenFeedStream(src.title, src.id)}
                    className="flex flex-col items-center gap-2 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
                    title={isUnread ? `${src.title} (Unread)` : `${src.title} (Read)`}
                    aria-label={isUnread ? `${src.title}, unread` : `${src.title}, read`}
                  >
                    <div className={`relative w-16 h-16 rounded-full p-0.5 transition-transform group-hover:scale-105 ${
                      isSelected
                        ? 'bg-ink ring-2 ring-ink/30'
                        : isUnread
                        ? 'bg-ink'
                        : 'bg-[#d8cdb4]'
                    }`}>
                      <div className="w-full h-full rounded-full bg-[#ece4d1] flex items-center justify-center overflow-hidden border-2 border-paper relative">
                        {avatarUrl ? (
                          <img 
                            src={avatarUrl} 
                            alt={src.title} loading="lazy" 
                            width={64}
                            height={64}
                            className="w-full h-full object-cover rounded-full"
                            onLoad={markTinyIcon}
                            onError={(e) => {
                              (e.currentTarget as HTMLElement).style.display = 'none';
                              const fallback = e.currentTarget.parentElement?.querySelector('.feed-circle-initials');
                              if (fallback) fallback.classList.remove('hidden');
                            }}
                          />
                        ) : null}
                        <span className={`feed-circle-initials text-xs font-bold ${avatarUrl ? 'hidden' : ''} ${isUnread ? 'text-ink' : 'text-ink-muted'}`}>
                          {src.title.slice(0, 2).toUpperCase()}
                        </span>
                      </div>
                      {isUnread && !isSelected && (
                        <div 
                          className="absolute top-0 right-0 w-3.5 h-3.5 rounded-full bg-ink border-2 border-paper shadow-sm z-10"
                          title="Unread entries"
                        />
                      )}
                    </div>
                    <span className={`flex h-8 w-[76px] flex-col justify-center overflow-hidden text-center text-xs font-medium leading-tight break-words group-hover:text-ink transition-colors ${
                      isSelected ? 'text-ink font-semibold' : isUnread ? 'text-[#3f3a33] font-semibold' : 'text-ink-muted'
                    }`}>
                      {sourceRailLabel(src.title)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          {carousel.edges.moreBefore && (
            <div aria-hidden="true" data-carousel-cue="before" className="carousel-cue">
              <ChevronLeft className="w-4 h-4" />
            </div>
          )}
          {carousel.edges.moreAfter && (
            <div aria-hidden="true" data-carousel-cue="after" className="carousel-cue">
              <ChevronRight className="w-4 h-4" />
            </div>
          )}
        </div>

        {/* Stream Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div className="min-w-0">
            <h2 className="min-w-0 break-words font-serif text-[1.6rem] font-semibold leading-tight text-ink">
              {selectedFeedSource && selectedFeedSource !== 'all' ? selectedFeedSource : 'All feeds'}
            </h2>
            <p className="mt-1 text-[12px] text-ink-muted">
              {view.summary}
            </p>
          </div>

          {/* The rule closes the heading, and the actions follow it, as on the three
              other pages: the pair no longer falls below the button row here. */}
          <div aria-hidden="true" className="paper-rule w-full" />
          <div className="flex flex-wrap items-center gap-2">
            {feedArticleReturn ? (
              <button
                type="button"
                onClick={returnToArticleFromFeed}
                className="min-h-11 px-3 py-1.5 text-xs font-semibold rounded-xl bg-ink text-paper hover:bg-[#3a352d] transition"
              >
                Back to article
              </button>
            ) : feedReturnToSources ? (
              <button
                type="button"
                onClick={() => {
                  setFeedReturnToSources(false);
                  setActiveTab('sources');
                }}
                className="min-h-11 px-3 py-1.5 text-xs font-medium rounded-xl bg-[#ece4d1] border border-[#ddd2bc] text-[#3f3a33] hover:text-ink transition"
              >
                Back to Sources
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => handleRefreshAllFeeds()}
              disabled={refreshingAllFeeds}
              className="min-h-11 px-3 py-1.5 text-xs font-medium rounded-xl bg-[#ece4d1] border border-[#ddd2bc] text-[#3f3a33] hover:text-ink hover:border-ink transition flex items-center gap-1.5 disabled:opacity-50"
              title="Re-read every feed in your library"
              aria-label="Refresh all feeds"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingAllFeeds ? 'animate-spin' : ''}`} />
              <span>{refreshingAllFeeds ? 'Refreshing…' : 'Refresh all'}</span>
            </button>
            <button
              type="button"
              onClick={toggleTodayOnly}
              aria-pressed={todayOnly}
              className={`min-h-11 px-3 py-1.5 text-xs font-medium rounded-xl border transition flex items-center gap-1.5 ${
                todayOnly
                  ? 'bg-ink border-ink text-paper'
                  : 'bg-[#ece4d1] border-[#ddd2bc] text-[#3f3a33] hover:text-ink hover:border-ink'
              }`}
              title={todayOnly ? 'Show every entry' : 'Show only what was published today'}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Today</span>
            </button>
            {sources.some(s => !readSourceIds.includes(s.id)) ? (
              <button
                type="button"
                onClick={markAllSourcesAsRead}
                className="min-h-11 px-3 py-1.5 text-xs font-medium rounded-xl bg-[#ece4d1] border border-[#ddd2bc] text-[#3f3a33] hover:text-ink hover:border-ink transition flex items-center gap-1.5"
                title="Dismiss all unread marks"
              >
                <CheckCheck className="w-3.5 h-3.5 text-ink" />
                <span>Mark all read</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={markAllSourcesAsUnread}
                className="min-h-11 px-3 py-1.5 text-xs font-medium rounded-xl bg-[#ece4d1] border border-[#ddd2bc] text-ink-muted hover:text-[#3f3a33] transition"
                title="Reset unread dots"
              >
                Reset unread dots
              </button>
            )}

            {selectedFeedSource && selectedFeedSource !== 'all' && (
              <button
                type="button"
                onClick={() => handleOpenFeedStream('all')}
                className="min-h-11 px-3 py-1.5 text-xs font-medium rounded-xl bg-[#ece4d1] border border-[#ddd2bc] text-[#3f3a33] hover:text-ink transition"
              >
                View all feeds
              </button>
            )}
          </div>
        </div>

        {/* Article Stream */}
        {loading ? (
          <div role="status" aria-live="polite" className="py-20 text-center text-ink-muted space-y-3">
            <LoaderCircle aria-hidden="true" className="w-6 h-6 animate-spin mx-auto text-ink-muted" />
            {/* A spinner alone says nothing, so the wait is a sentence a screen reader can read. */}
            <span className="text-xs">Loading feed stream…</span>
          </div>
        ) : view.empty === 'failed' ? (
          // The read broke. Saying nothing was published here would be a false report about the
          // reader's own feeds, so this page owns up and offers the one action that helps.
          <div role="alert" className="py-20 text-center text-ink-muted space-y-2">
            <p className="text-sm">Your feeds did not answer just now.</p>
            <p className="text-xs">That is the list failing to load, not your feeds being empty.</p>
            <button
              type="button"
              onClick={handleRetryFeedStream}
              className="text-xs text-ink underline"
            >
              Try again
            </button>
          </div>
        ) : view.empty === 'no-subscriptions' || view.empty === 'no-entries' ? (
          <div className="py-20 text-center text-ink-muted space-y-2">
            <p className="text-sm">
              {view.empty === 'no-subscriptions' ? 'No subscriptions yet. Add or import sources to see stories here.' : 'No entries found for this feed.'}
            </p>
            <button
              type="button"
              onClick={() => view.empty === 'no-subscriptions' ? setActiveTab('sources') : handleOpenFeedStream('all')}
              className="text-xs text-ink underline"
            >
              {view.empty === 'no-subscriptions' ? 'Manage sources' : 'Return to all feeds stream'}
            </button>
          </div>
        ) : view.empty === 'none-today' ? (
          <div className="py-20 text-center text-ink-muted space-y-2">
            <p className="text-sm">No entries dated today.</p>
            <button
              type="button"
              onClick={toggleTodayOnly}
              className="text-xs text-ink underline"
            >
              Show every entry
            </button>
          </div>
        ) : (
          <div key={`stream-${renderKey}`} className="-mt-4 space-y-8 paper-stream">
            {view.shown.map((item) => renderStoryEntry(item, false))}
            {view.nextPageSize !== null && (
              <button
                type="button"
                onClick={showMore}
                className="w-full min-h-11 rounded-xl border border-[#ddd2bc] px-3 text-xs font-medium text-[#3f3a33] transition hover:border-ink hover:text-ink"
              >
                Show {view.nextPageSize} more entries
                <span className="text-ink-muted">, {view.remaining} left</span>
              </button>
            )}
            {view.footer && (
              <footer className="pt-2">
                <div aria-hidden="true" className="h-px w-full bg-ink/15" />
                <p className="pt-3 text-center text-xs text-ink-muted">
                  {view.footer}
                </p>
              </footer>
            )}
          </div>
        )}
      </div>
  );
}
