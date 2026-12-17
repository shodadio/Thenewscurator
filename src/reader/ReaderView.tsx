import { useEffect, useMemo, useRef, type ComponentType, type Dispatch, type MouseEvent, type SetStateAction, type SyntheticEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  ExternalLink,
  Headphones,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Square,
  X,
} from 'lucide-react';

import { addReadArticle } from '../../lib/readArticles';
import { blockMarker, decodeEntities } from '../../lib/markup';
import { leadPictureUrl, samePicture, withBiggestLeadPicture } from '../../lib/pictureUrls';
import { buildArticleParagraphs, parseImageBlock, parseTableBlock, webUrlHref } from '../../lib/readerProse';
import { READ_THROUGH_DEPTH, progressPaintDue, readingProgressPercent } from '../../lib/readerProgress';
import { sourceLabelFor, sourceLabelsFor } from '../../lib/sourceLabels';
import { readVideoEmbed } from '../../lib/videoEmbed';
import type { StorageFailure } from '../storage';
import { hasCuratorNote } from '../appText';
import { FeedbackActions } from '../components/FeedbackActions';
import { StoryVideo } from '../components/StoryVideo';
import { StoryWhyDetail } from '../components/StoryWhyDetail';
import type { DigestItem, ReadingSignals } from '../types';
import { READER_SIZES, READER_THEMES, type ReaderFaceId, type ReaderThemeId } from './appearance';
import { renderParagraphText } from './paragraphText';

// The reader: one story, long enough to sit with. It takes the whole screen, follows the
// reader's own theme, face and size, and carries read-aloud and saving in its header. App owns
// every piece of state it needs, so they arrive here as props and the markup stays in one place.

type ReadingStatMap = Record<string, { maxDepth?: number; finished?: boolean; lastRead?: number }>;

// The reader takes the article it shows, the reader's own appearance, the speech controls and the
// actions it can fire. Paragraphs, video, progress and read-through state are worked out here from
// those, so the shell passes what only it knows and nothing it could derive.
export type ReaderViewProps = {
  story: {
    selectedArticle: DigestItem | null;
    nextInReaderQueue: DigestItem | undefined;
    savedIds: string[];
    signals: ReadingSignals;
    sourceLabels: ReturnType<typeof sourceLabelsFor>;
    readerBackLabel: string;
    readerAvatar: string | undefined;
    readerSourceTitle: string;
    readerSourceDescription: string;
    readerDateline: string;
    storageFailure: StorageFailure | null;
  };
  appearance: {
    readerTheme: ReaderThemeId;
    readerFace: ReaderFaceId;
    readerSize: number;
    showReaderAppearance: boolean;
    showReaderSourceNote: boolean;
    setReaderTheme: Dispatch<SetStateAction<ReaderThemeId>>;
    setReaderFace: Dispatch<SetStateAction<ReaderFaceId>>;
    setReaderSize: Dispatch<SetStateAction<number>>;
    setShowReaderAppearance: Dispatch<SetStateAction<boolean>>;
    setShowReaderSourceNote: Dispatch<SetStateAction<boolean>>;
  };
  progress: {
    readerScrollProgress: number;
    setReaderScrollProgress: Dispatch<SetStateAction<number>>;
    readingStats: ReadingStatMap;
    setReadingStats: Dispatch<SetStateAction<ReadingStatMap>>;
    setReadArticleIds: Dispatch<SetStateAction<string[]>>;
  };
  speech: {
    speechPanelOpen: boolean;
    speechPaused: boolean;
    speechProgress: { index: number; total: number; paragraph: number };
    speechRate: number;
    speechVoiceLabel: string;
    readAloudActive: boolean;
    setSpeechPanelOpen: Dispatch<SetStateAction<boolean>>;
    startSpeech: (article: DigestItem, startIndex?: number) => void;
    stopSpeech: () => void;
    jumpSpeechToParagraph: (paragraphIndex: number) => void;
    handleToggleReadAloud: (article: DigestItem) => void;
    handleListenTap: (article: DigestItem) => void;
  };
  actions: {
    closeArticle: () => void;
    openArticle: (item: DigestItem) => void;
    openReaderSourceFeed: () => void;
    handleExternalClick: (event: MouseEvent<HTMLAnchorElement>, url?: string | null) => boolean;
    handleSave: (item: DigestItem) => void;
    handleMore: (item: DigestItem) => void;
    handleLess: (item: DigestItem) => void;
    undoHandleLess: (itemId: string) => void;
    headline: (item: { title?: string }) => string;
    markTinyIcon: (event: SyntheticEvent<HTMLImageElement>) => void;
    showToast: (
      msg: string,
      actionLabel?: string,
      onAction?: () => void,
      actionIcon?: ComponentType<{ className?: string }>,
    ) => void;
    setActiveTab: Dispatch<SetStateAction<'today' | 'saved' | 'sources' | 'settings' | 'feeds' | 'desk'>>;
    recordReaderDepth: (article: DigestItem, progress: number, force: boolean) => void;
  };
  // The one element the shell still needs, for its own back-gesture focus trap.
  readerSurfaceRef: { current: HTMLDivElement | null };
};

export function ReaderView({
  story: {
    selectedArticle,
    nextInReaderQueue,
    savedIds,
    signals,
    sourceLabels,
    readerBackLabel,
    readerAvatar,
    readerSourceTitle,
    readerSourceDescription,
    readerDateline,
    storageFailure,
  },
  appearance: {
    readerTheme,
    readerFace,
    readerSize,
    showReaderAppearance,
    showReaderSourceNote,
    setReaderTheme,
    setReaderFace,
    setReaderSize,
    setShowReaderAppearance,
    setShowReaderSourceNote,
  },
  progress: {
    readerScrollProgress,
    setReaderScrollProgress,
    readingStats,
    setReadingStats,
    setReadArticleIds,
  },
  speech: {
    speechPanelOpen,
    speechPaused,
    speechProgress,
    speechRate,
    speechVoiceLabel,
    readAloudActive,
    setSpeechPanelOpen,
    startSpeech,
    stopSpeech,
    jumpSpeechToParagraph,
    handleToggleReadAloud,
    handleListenTap,
  },
  actions: {
    closeArticle,
    openArticle,
    openReaderSourceFeed,
    handleExternalClick,
    handleSave,
    handleMore,
    handleLess,
    undoHandleLess,
    headline,
    markTinyIcon,
    showToast,
    setActiveTab,
    recordReaderDepth,
  },
  readerSurfaceRef,
}: ReaderViewProps) {
  const readingArticle = useMemo(
    () => (selectedArticle ? withBiggestLeadPicture(selectedArticle) : null),
    [selectedArticle],
  );
  const articleParagraphs = readingArticle ? buildArticleParagraphs(readingArticle.fullText) : [];
  // A video read back from storage is checked again before the reader plays it, so a damaged save
  // or a hand-edited backup cannot put an arbitrary page in a frame.
  const articleVideo = selectedArticle ? readVideoEmbed(selectedArticle.video) : null;
  // A piece with a video gives the video the lead slot: a picture above the player would show the
  // same frame twice, so the feed's own still becomes the player's still instead.
  const articleVideoWithPoster = articleVideo
    ? { ...articleVideo, poster: articleVideo.poster || readingArticle?.bannerImage }
    : null;
  // A page that is the video rather than an article: the pictures its prose arrives with belong
  // to the film, so they are not drawn as article pictures beside the card that stands for it.
  const articleIsWatchPage = articleVideo?.kind === 'watch';
  // The tick on the progress line marks the furthest point this piece has been read to, so
  // scrolling back up does not wipe out where the reader actually got to.
  const readerFurthestDepth = selectedArticle
    ? Math.min(100, readingStats[selectedArticle.id]?.maxDepth || 0)
    : 0;
  const readerHasFinished = Boolean(selectedArticle && (
    readingStats[selectedArticle.id]?.finished || readerFurthestDepth >= READ_THROUGH_DEPTH
  ));
  const speechPercent = speechProgress.total > 0
    ? Math.min(100, Math.round((speechProgress.index / speechProgress.total) * 100))
    : 0;

  // These controls exist only while a piece is open, so their refs and their keyboard behaviour
  // belong here rather than in the shell.
  const readerAppearanceRef = useRef<HTMLDivElement | null>(null);
  const readerAppearanceButtonRef = useRef<HTMLButtonElement | null>(null);
  const readerCloseButtonRef = useRef<HTMLButtonElement | null>(null);
  const readerHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const readerReturnFocusRef = useRef<HTMLElement | null>(null);
  const progressPaintedAtRef = useRef(0);
  const lastReaderProgressRef = useRef<{ article: DigestItem; progress: number } | null>(null);
  const readerWasOpenRef = useRef(false);

  // The Aa menu is a small popover inside the reading header: a tap anywhere else or Escape
  // closes it, and Escape must close the menu rather than the article underneath.
  useEffect(() => {
    if (!showReaderAppearance) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!readerAppearanceRef.current?.contains(event.target as Node)) setShowReaderAppearance(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setShowReaderAppearance(false);
      readerAppearanceButtonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [showReaderAppearance, setShowReaderAppearance]);

  // Focus follows the reader: it lands on the headline when a piece opens, and returns to whatever
  // opened it when the piece closes.
  useEffect(() => {
    if (selectedArticle) {
      readerReturnFocusRef.current = (document.activeElement as HTMLElement) || null;
      // Wait a frame: the reader paints in this commit, and focusing before it lands makes iOS
      // scroll the page instead of the reader.
      requestAnimationFrame(() => readerHeadingRef.current?.focus());
    } else if (readerReturnFocusRef.current) {
      readerReturnFocusRef.current.focus?.();
      readerReturnFocusRef.current = null;
    }
  }, [selectedArticle]);

  // Closing the piece keeps the point the reader reached, even when the recording gap had not
  // passed yet: the last tick before closing is the one a reader would expect to survive.
  useEffect(() => {
    if (selectedArticle) {
      readerWasOpenRef.current = true;
      return;
    }
    if (!readerWasOpenRef.current) return;
    readerWasOpenRef.current = false;
    const last = lastReaderProgressRef.current;
    lastReaderProgressRef.current = null;
    if (last) recordReaderDepth(last.article, last.progress, true);
  }, [selectedArticle, recordReaderDepth]);
  return (
    <>
        {selectedArticle && (
          <div
            ref={readerSurfaceRef}
            role="dialog"
            aria-modal="true"
            aria-label={selectedArticle.title}
            data-reader-theme={readerTheme}
            className="reader-surface fixed inset-0 z-50 overflow-y-auto flex flex-col"
            onScroll={(e) => {
              const target = e.currentTarget;
              if (!selectedArticle) return;
              const progress = readingProgressPercent(target.scrollTop, target.scrollHeight, target.clientHeight);
              // The bar follows where the reader is now; the profile keeps only the furthest point,
              // and records it when that point has moved on and the gap has passed. Both are paced,
              // so a scroll tick does not repaint the shell or write the profile.
              const nowMs = Date.now();
              if (progressPaintDue({
                previousProgress: readerScrollProgress,
                progress,
                nowMs,
                paintedAtMs: progressPaintedAtRef.current,
              })) {
                progressPaintedAtRef.current = nowMs;
                setReaderScrollProgress(progress);
              }
              lastReaderProgressRef.current = { article: selectedArticle, progress };
              recordReaderDepth(selectedArticle, progress, false);
            }}
          >
            <header className="reader-header sticky top-0 z-30 safe-reader-header px-3 pb-2 backdrop-blur-md sm:px-5 flex items-center justify-between gap-2">
              {/* How far through the piece the reader has scrolled. The line starts just below the
                  phone's safe area, because the header's top padding is where the notch sits and a
                  line drawn at the very top disappears underneath it. */}
              <div className="reader-header-progress absolute inset-x-0 top-[env(safe-area-inset-top,0px)] h-[2px] overflow-hidden">
                <div
                  className="reader-fill h-full"
                  style={{ width: `${readerScrollProgress}%` }}
                  role="progressbar"
                  aria-valuenow={readerScrollProgress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Article reading progress"
                />
                {readerFurthestDepth > readerScrollProgress && (
                  <div
                    className="reader-furthest absolute inset-y-0 w-[2px]"
                    style={{ right: `${100 - readerFurthestDepth}%` }}
                    aria-hidden="true"
                  />
                )}
              </div>

              <button
                type="button"
                ref={readerCloseButtonRef}
                onClick={closeArticle}
                className="reader-dim-button flex min-h-11 max-w-[11rem] items-center gap-1.5 rounded-full pl-1 pr-2 text-sm font-medium transition-colors"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span className="truncate">{readerBackLabel}</span>
              </button>

              <div className="flex items-center gap-1">
                {/* The voice is one tap away wherever the reader is: the byline's Listen sits at the
                    top of the page and scrolls away, so this is the copy that stays. */}
                <button
                  type="button"
                  onClick={() => handleListenTap(selectedArticle)}
                  aria-pressed={readAloudActive}
                  className={`reader-icon ${readAloudActive ? 'is-on' : ''}`}
                  title={
                    readAloudActive
                      ? (speechPaused ? 'Resume reading aloud' : 'Pause reading aloud')
                      : 'Listen — read aloud from here'
                  }
                  aria-label={
                    readAloudActive
                      ? (speechPaused ? 'Resume reading aloud' : 'Pause reading aloud')
                      : `Listen — read aloud from here with ${speechVoiceLabel}`
                  }
                >
                  <Headphones className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => handleSave(selectedArticle)}
                  aria-pressed={savedIds.includes(selectedArticle.id)}
                  className={`reader-icon ${savedIds.includes(selectedArticle.id) ? 'is-on' : ''}`}
                  title={savedIds.includes(selectedArticle.id) ? 'Remove from saved' : 'Save for later'}
                  aria-label={savedIds.includes(selectedArticle.id) ? `Remove "${selectedArticle.title}" from saved` : `Save "${selectedArticle.title}" for later`}
                >
                  <Bookmark className={`w-4 h-4 ${savedIds.includes(selectedArticle.id) ? 'fill-current' : ''}`} />
                </button>

                {/* Settings for the app itself; Aa covers how this page looks. */}
                <button
                  type="button"
                  onClick={() => {
                    closeArticle();
                    setActiveTab('settings');
                  }}
                  className="reader-icon"
                  title="Settings — edition, interests and providers"
                  aria-label="Open Settings"
                >
                  <Settings className="w-4 h-4" />
                </button>

                {/* Reading appearance: theme, face and size, one tap from the article */}
                <div className="relative" ref={readerAppearanceRef}>
                  <button
                    type="button"
                    ref={readerAppearanceButtonRef}
                    onClick={() => setShowReaderAppearance(open => !open)}
                    aria-expanded={showReaderAppearance}
                    aria-controls="reader-appearance-menu"
                    className={`reader-icon ${showReaderAppearance ? 'is-on' : ''}`}
                    title="Reading appearance — theme, typeface, text size"
                    aria-label="Reading appearance"
                  >
                    <span aria-hidden="true" className="reader-serif text-[0.95rem] font-medium leading-none">Aa</span>
                  </button>

                  {showReaderAppearance && (
                    <div
                      id="reader-appearance-menu"
                      role="group"
                      aria-label="Reading appearance"
                      className="reader-panel absolute right-0 top-full z-40 mt-2 w-[min(17.5rem,calc(100vw-3rem))] rounded-2xl border p-3 shadow-2xl animate-fade-in"
                    >
                      <p className="reader-dim text-[0.75rem] font-semibold mb-2">Theme</p>
                      <div className="grid grid-cols-3 gap-2">
                        {READER_THEMES.map(theme => (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() => setReaderTheme(theme.id)}
                            aria-pressed={readerTheme === theme.id}
                            className="reader-button flex flex-col items-center gap-1.5 rounded-xl border px-2 py-2.5 text-[0.6875rem] font-medium transition"
                          >
                            <span
                              aria-hidden="true"
                              className="h-6 w-6 rounded-full border"
                              style={{ backgroundColor: theme.swatch, borderColor: `${theme.ink}33` }}
                            />
                            <span>{theme.label}</span>
                          </button>
                        ))}
                      </div>

                      <p className="reader-dim text-[0.75rem] font-semibold mt-3 mb-2">Typeface</p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setReaderFace('serif')}
                          aria-pressed={readerFace === 'serif'}
                          className="reader-serif reader-button rounded-xl border px-2 py-2.5 text-sm transition"
                        >
                          Serif
                        </button>
                        <button
                          type="button"
                          onClick={() => setReaderFace('sans')}
                          aria-pressed={readerFace === 'sans'}
                          className="reader-sans reader-button rounded-xl border px-2 py-2.5 text-sm transition"
                        >
                          Sans-serif
                        </button>
                      </div>

                      <p className="reader-dim text-[0.75rem] font-semibold mt-3 mb-2">Text size</p>
                      <div className="grid grid-cols-4 gap-2">
                        {READER_SIZES.map(size => (
                          <button
                            key={size}
                            type="button"
                            onClick={() => setReaderSize(size)}
                            aria-pressed={readerSize === size}
                            className="reader-button rounded-xl border px-1 py-2 text-xs font-semibold tabular-nums transition"
                            aria-label={`Text size ${size} pixels`}
                          >
                            {size}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

              </div>
            </header>

            <main
              className={`reader-column mx-auto flex-1 px-5 pt-4 sm:px-6 ${speechPanelOpen ? 'pb-40' : 'pb-28'} ${readerFace === 'serif' ? 'reader-serif' : 'reader-sans'}`}
              style={{ fontSize: `${readerSize}px` }}
            >
              {/* The masthead is the page's identity: the publication's avatar, its name, the
                  headline and one line of credit — no frame around any of it. */}
              <div className="reader-masthead">
                <div className="flex items-center gap-3">
                  {/* The icon and the name are both doors to the same feed. */}
                  <button
                    type="button"
                    onClick={openReaderSourceFeed}
                    className="reader-avatar shrink-0 transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50"
                    title={`Open the ${readerSourceTitle} feed`}
                    aria-label={`Open the ${readerSourceTitle} feed`}
                  >
                    {readerAvatar && (
                      <img
                        src={readerAvatar}
                        alt=""
                        width={44}
                        height={44}
                        decoding="async"
                        onLoad={markTinyIcon}
                        onError={(event) => { (event.currentTarget as HTMLElement).style.display = 'none'; }}
                      />
                    )}
                    <span className="reader-avatar-initials font-sans" aria-hidden="true">{selectedArticle.source.slice(0, 2).toUpperCase()}</span>
                  </button>
                  <div className="min-w-0 font-sans">
                    <div className="flex max-w-full items-center gap-0.5">
                      <button
                        type="button"
                        onClick={openReaderSourceFeed}
                        title={`Open the ${readerSourceTitle} feed`}
                        aria-label={`Open the ${readerSourceTitle} feed`}
                        className="reader-strong inline-flex min-w-0 max-w-full items-center rounded-lg text-left text-[0.82rem] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50"
                      >
                        <span className="publication-title truncate">{selectedArticle.source}</span>
                      </button>
                      {readerSourceDescription && (
                        <button
                          type="button"
                          onClick={() => setShowReaderSourceNote(prev => !prev)}
                          aria-expanded={showReaderSourceNote}
                          title={showReaderSourceNote ? 'Hide the source description' : `About ${selectedArticle.source}`}
                          aria-label={showReaderSourceNote ? 'Hide the source description' : `About ${selectedArticle.source}`}
                          className="reader-dim-button -my-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors"
                        >
                          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showReaderSourceNote ? 'rotate-180' : ''}`} />
                        </button>
                      )}
                    </div>
                    <div className="reader-dim mt-1 text-[0.75rem] font-medium">
                      {sourceLabelFor(selectedArticle, sourceLabels)}
                    </div>
                  </div>
                </div>

                {showReaderSourceNote && readerSourceDescription && (
                  <p className="reader-dim mt-3 max-w-[46ch] font-sans text-xs leading-relaxed">{readerSourceDescription}</p>
                )}

                <h1
                  ref={readerHeadingRef}
                  tabIndex={-1}
                  className="reader-heading reader-ink mt-6 text-balance text-[1.95em] font-semibold leading-[1.12] tracking-[-0.024em] focus:outline-none"
                >
                  {headline(selectedArticle)}
                </h1>

                <div className="reader-dim mt-4 flex flex-wrap items-center gap-x-2 gap-y-1.5 font-sans text-[0.75rem]">
                  {selectedArticle.author && (
                    <span className="reader-ink font-medium">By {selectedArticle.author}</span>
                  )}
                  {readerDateline && (
                    <span>{decodeEntities(readerDateline)}</span>
                  )}
                  {selectedArticle.readTime && (
                    <span>{decodeEntities(selectedArticle.readTime)}</span>
                  )}
                  {/* The voice is its own mark rather than a continuation of the byline: a
                      separator before it began the second line with a stray dot on a phone. */}
                  <button
                    type="button"
                    onClick={() => handleListenTap(selectedArticle)}
                    aria-pressed={readAloudActive}
                    className="reader-listen-trigger inline-flex min-h-10 items-center gap-1.5 rounded-full px-1 text-[0.75rem] font-semibold transition-colors"
                    aria-label={
                      readAloudActive
                        ? (speechPaused ? 'Resume reading aloud' : 'Pause reading aloud')
                        : `Listen — read aloud with ${speechVoiceLabel}`
                    }
                  >
                    <Headphones className="h-3.5 w-3.5" />
                    <span>{readAloudActive ? 'Listening' : 'Listen'}</span>
                  </button>
                  <div className="ml-auto shrink-0">
                    <FeedbackActions
                      tone="reader"
                      isMore={signals.moreIds?.includes(selectedArticle.id) || false}
                      isLess={signals.lessIds?.includes(selectedArticle.id) || false}
                      onMore={() => handleMore(selectedArticle)}
                      onLess={() => handleLess(selectedArticle)}
                    />
                  </div>
                </div>
                <p className="reader-dim mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-sans text-[0.68rem]">
                  <span className="inline-flex items-center gap-1.5">
                    {storageFailure ? <AlertCircle aria-hidden="true" className="h-3 w-3" /> : <Check aria-hidden="true" className="h-3 w-3" />}
                    {storageFailure
                      ? 'Progress may not be saved on this device'
                      : readerHasFinished
                        ? 'Finished · progress saved on this device'
                        : readerFurthestDepth > 0
                          ? `${readerFurthestDepth}% read · progress saved on this device`
                          : 'Progress saves on this device as you read'}
                  </span>
                  {savedIds.includes(selectedArticle.id) && (
                    <span className="inline-flex items-center gap-1.5">
                      <Bookmark aria-hidden="true" className="h-3 w-3 fill-current" />
                      Saved for later
                    </span>
                  )}
                </p>
              </div>

              {!articleVideoWithPoster && readingArticle?.bannerImage && (
                <figure className="reader-figure font-sans mt-7">
                  <img
                    src={readingArticle.bannerImage}
                    alt=""
                    loading="eager"
                    decoding="async"
                    onError={(event) => { (event.currentTarget.parentElement as HTMLElement).style.display = 'none'; }}
                  />
                </figure>
              )}

              {articleVideoWithPoster && (
                <StoryVideo
                  video={articleVideoWithPoster}
                  title={selectedArticle.title}
                  onExternalClick={handleExternalClick}
                />
              )}

              <div className="reader-body mt-11">
                {(() => {
                  // The note moves after the first visible body paragraph, so the article starts
                  // before its evidence. The paragraph indexes stay untouched for read-aloud.
                  const hasReaderNote = hasCuratorNote(selectedArticle.why) || selectedArticle.whyDetail;
                  const readerNote = hasReaderNote ? (
                    <div key="reader-note" className="reader-note font-sans mt-8">
                      {hasCuratorNote(selectedArticle.why) && (
                        <>
                          <div className="reader-accent text-[0.75rem] font-semibold">The News Curator’s note</div>
                          <p className="reader-ink mt-2 text-[0.94rem] italic leading-relaxed opacity-85">{selectedArticle.why}</p>
                        </>
                      )}
                      {/* The evidence the note's sentence was built from, one tap away. */}
                      {selectedArticle.whyDetail && <StoryWhyDetail detail={selectedArticle.whyDetail} />}
                    </div>
                  ) : null;
                  const renderedParagraphs = articleParagraphs.map((paragraph, idx) => {
                  const isSpeakingHere = readAloudActive && speechProgress.paragraph === idx;
                  const picture = parseImageBlock(paragraph);
                  if (picture) {
                    // The video's own stills are not the piece's pictures
                    if (articleIsWatchPage) return null;
                    // The lead picture already sits above the byline; a body that repeats it would
                    // show the same image twice. The two copies usually differ only by the size in
                    // their address, so the comparison is made on the picture, not the address.
                    if (samePicture(readingArticle?.bannerImage || '', picture.url)) return null;
                    return (
                      <figure key={idx} className="reader-body-figure font-sans">
                        <img
                          // A picture the page named at a thumbnail size is asked for at the column
                          // size instead, so the piece's own photograph is drawn sharp rather than
                          // stretched from 240 pixels.
                          src={leadPictureUrl(picture.url)}
                          alt={picture.alt}
                          loading="lazy"
                          decoding="async"
                          onError={(event) => { (event.currentTarget.parentElement as HTMLElement).style.display = 'none'; }}
                        />
                      </figure>
                    );
                  }
                  const table = parseTableBlock(paragraph);
                  if (table) {
                    return (
                      <div
                        key={idx}
                        id={`reader-paragraph-${idx}`}
                        className={`reader-table-wrap font-sans${isSpeakingHere ? ' reader-speaking reader-ink' : ''}`}
                      >
                        <table className="reader-table">
                          {table.header && (
                            <thead>
                              <tr>{table.header.map((cell, column) => <th key={column} scope="col">{cell}</th>)}</tr>
                            </thead>
                          )}
                          <tbody>
                            {table.rows.map((row, rowIndex) => (
                              <tr key={rowIndex}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  }
                  // Read-aloud makes every block a place to start from, so the body's blocks share
                  // one target: the id the voice scrolls to, the tap, and the highlight on the block
                  // being spoken.
                  const speechTarget = (index: number, label: string) => ({
                    id: `reader-paragraph-${index}`,
                    onClick: readAloudActive ? () => jumpSpeechToParagraph(index) : undefined,
                    title: readAloudActive ? label : undefined,
                    className: index === speechProgress.paragraph && readAloudActive
                      ? 'reader-speaking reader-ink'
                      : readAloudActive ? 'cursor-pointer' : '',
                  });
                  const marker = blockMarker(paragraph);
                  if (marker?.role === 'heading') {
                    // The piece's title is the page's h1, so a heading from the body steps in at h2
                    // and a sub-subhead at h3.
                    const Heading = marker.level === 3 ? 'h3' : 'h2';
                    return (
                      <Heading key={idx} {...speechTarget(idx, 'Listen from this heading')}>
                        {renderParagraphText(marker.text, handleExternalClick)}
                      </Heading>
                    );
                  }
                  if (marker?.role === 'quote') {
                    return (
                      <blockquote key={idx} {...speechTarget(idx, 'Listen from this passage')}>
                        {renderParagraphText(marker.text, handleExternalClick)}
                      </blockquote>
                    );
                  }
                  if (marker?.role === 'list-item') {
                    // Consecutive items are one list, so its first item draws it and the rest join
                    // it. A numbered run keeps its order and is drawn in an <ol>.
                    const previous = idx > 0 ? blockMarker(articleParagraphs[idx - 1]) : null;
                    if (previous?.role === 'list-item' && previous.ordered === marker.ordered) return null;
                    const items: Array<{ index: number; text: string }> = [];
                    for (let cursor = idx; cursor < articleParagraphs.length; cursor += 1) {
                      const item = blockMarker(articleParagraphs[cursor]);
                      if (item?.role !== 'list-item' || item.ordered !== marker.ordered) break;
                      items.push({ index: cursor, text: item.text });
                    }
                    const listItems = items.map(item => (
                      <li key={item.index} {...speechTarget(item.index, 'Listen from this item')}>
                        {renderParagraphText(item.text, handleExternalClick)}
                      </li>
                    ));
                    return marker.ordered
                      ? <ol key={idx}>{listItems}</ol>
                      : <ul key={idx}>{listItems}</ul>;
                  }
                  return (
                    <p key={idx} {...speechTarget(idx, 'Listen from this paragraph')}>
                      {renderParagraphText(paragraph, handleExternalClick)}
                    </p>
                  );
                  });
                  const emptyBody = (
                    <p key="reader-empty-body" className="reader-dim text-base">This feed supplied no readable body text. Use “Read original” below to open the article.</p>
                  );
                  if (!readerNote) return renderedParagraphs.length > 0 ? renderedParagraphs : emptyBody;
                  const firstVisible = renderedParagraphs.findIndex(block => block != null);
                  if (firstVisible === -1) return [readerNote, emptyBody];
                  return [
                    ...renderedParagraphs.slice(0, firstVisible + 1),
                    readerNote,
                    ...renderedParagraphs.slice(firstVisible + 1),
                  ];
                })()}
              </div>

              <div className="reader-dim flex items-center justify-center pt-10 pb-8">
                <span className="select-none text-sm tracking-[0.6em] opacity-40" aria-hidden="true">· · ·</span>
              </div>

              <footer className="reader-footer font-sans">
                <a
                  href={webUrlHref(selectedArticle.url) || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(event) => {
                    handleExternalClick(event, selectedArticle.url);
                    // Only a record of when it was opened: reading the rest happens in another
                    // app, which this one cannot see, so it must not claim the article was finished.
                    setReadingStats(prev => ({
                      ...prev,
                      [selectedArticle.id]: {
                        ...prev[selectedArticle.id],
                        lastRead: Date.now()
                      }
                    }));
                    setReadArticleIds(prev => addReadArticle(prev, selectedArticle.id));
                    showToast('Opening original');
                  }}
                  className="reader-original inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors"
                  title={`Read original on ${selectedArticle.source} (opens external browser or app)`}
                  aria-label={`Read original on ${selectedArticle.source}`}
                >
                  <span>Read original</span>
                  <ExternalLink className="w-4 h-4" />
                </a>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-2 border-t border-[var(--reader-line)] pt-3">
                  <FeedbackActions
                    tone="reader"
                    isMore={signals.moreIds?.includes(selectedArticle.id) || false}
                    isLess={signals.lessIds?.includes(selectedArticle.id) || false}
                    onMore={() => handleMore(selectedArticle)}
                    onLess={() => handleLess(selectedArticle)}
                  />
                  {signals.lessIds?.includes(selectedArticle.id) && (
                    <button
                      type="button"
                      onClick={() => undoHandleLess(selectedArticle.id)}
                      className="reader-link inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors"
                      title="Undo — put this one story back in your edition"
                      aria-label="Undo — put this one story back in your edition"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Undo</span>
                    </button>
                  )}
                </div>

                {savedIds.includes(selectedArticle.id) && (
                  <p className="reader-dim mt-3 inline-flex items-center gap-1.5 text-xs">
                    <Bookmark className="w-3 h-3 fill-current" />
                    Saved to your queue
                  </p>
                )}

                {/* The page ends with somewhere to go: the next story in the list it came from, and
                    the way back to that list. Reaching the bottom used to be a dead end. */}
                <div className="mt-6 flex w-full flex-wrap items-center justify-center gap-2">
                  {nextInReaderQueue && (
                    <button
                      type="button"
                      onClick={() => openArticle(nextInReaderQueue)}
                      className="reader-button inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition"
                      title={`Next: ${nextInReaderQueue.title}`}
                    >
                      <span className="truncate">Next: {nextInReaderQueue.title}</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closeArticle}
                    className="reader-dim-button inline-flex min-h-11 items-center rounded-full border border-transparent px-4 text-xs font-medium transition"
                  >
                    {readerBackLabel}
                  </button>
                </div>
              </footer>
            </main>

            {/* The listening controls float over the page, so they are always one tap away
                without standing between the reader and the last paragraph. */}
            {speechPanelOpen && (
              <div className="reader-listen font-sans" role="region" aria-label="Read aloud">
                <div className="reader-listen-card mx-auto w-full max-w-md">
                  <div
                    className="reader-track h-[3px] overflow-hidden"
                    role="progressbar"
                    aria-valuenow={speechPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Read aloud progress"
                  >
                    <div
                      className="reader-fill h-full transition-[width] duration-500"
                      style={{ width: `${speechPercent}%` }}
                    />
                  </div>

                  <div className="flex items-center gap-2 p-2 pl-3">
                    <button
                      type="button"
                      onClick={() => {
                        if (readAloudActive) handleToggleReadAloud(selectedArticle);
                        else startSpeech(selectedArticle);
                      }}
                      className="reader-play flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition"
                      title={readAloudActive && !speechPaused ? 'Pause' : 'Play'}
                      aria-label={readAloudActive && !speechPaused ? 'Pause reading aloud' : readAloudActive ? 'Resume reading aloud' : 'Start reading aloud'}
                    >
                      {readAloudActive && !speechPaused
                        ? <Pause className="w-3.5 h-3.5 fill-current" />
                        : <Play className="ml-0.5 w-3.5 h-3.5 fill-current" />}
                    </button>

                    <div className="min-w-0 flex-1 pl-1">
                      <p className="reader-ink truncate text-[0.8rem] font-semibold">
                        {readAloudActive ? (speechPaused ? 'Paused' : 'Listening') : 'Ready to listen'}
                      </p>
                      <p className="reader-dim truncate text-[0.68rem] tabular-nums">
                        {readAloudActive
                            ? `${speechPercent}% · ${Math.min(speechProgress.index + 1, speechProgress.total || 1)} of ${speechProgress.total || 1} sentences`
                            : `${speechVoiceLabel} at ${speechRate.toFixed(2)}×`}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={stopSpeech}
                      className="reader-icon shrink-0"
                      title="Stop reading aloud"
                      aria-label="Stop reading aloud"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                    </button>
                    <button
                      type="button"
                      onClick={() => { stopSpeech(); setSpeechPanelOpen(false); }}
                      className="reader-icon shrink-0"
                      title="Close the listening bar"
                      aria-label="Close the listening bar"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
    </>
  );
}
