import { useState, type MouseEvent } from 'react';
import { ExternalLink, Play } from 'lucide-react';
import { videoDurationLabel, videoHostLabel, videoWatchUrl, type VideoEmbed } from '../../lib/videoEmbed';

interface StoryVideoProps {
  video: VideoEmbed;
  /** The piece's headline, for the frame's accessible name. */
  title: string;
  /**
   * Where the player sits: in the reader's prose, or leading a story in the edition. The
   * difference is only paint — the reader's own type and rules against the edition's paper.
   */
  variant?: 'reader' | 'edition';
  /** The reader counts a tap on the way out; the edition leaves the link alone. */
  onExternalClick?: (event: MouseEvent<HTMLAnchorElement>, url?: string) => boolean;
}

// A video the piece carries, played inside the app rather than behind a trip to the publisher.
// A video file plays in the page's own player; a YouTube or Vimeo piece is held behind a still
// until the reader asks for it, because loading the frame contacts the video host — and a reader
// who never presses play should not be announced to Google or Vimeo before they choose to be.
export function StoryVideo({ video, title, variant = 'reader', onExternalClick }: StoryVideoProps) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const watchUrl = videoWatchUrl(video);
  const edition = variant === 'edition';
  // In the edition the entry underneath opens the piece, so a press meant for the video must not
  // do that too. In the reader there is nothing behind the player to open.
  const keepThePress = (event: MouseEvent<HTMLElement>) => {
    if (edition) event.stopPropagation();
  };
  const figureClass = edition ? '-mx-4 mb-6 sm:-mx-6' : 'reader-video font-sans mt-7';

  // A video its publisher will not hand over. There is nothing here to play, so the card says
  // what it is instead of pretending: the still, how long it runs, and where it lives. Pressing
  // anywhere on it leaves for the publisher.
  if (video.kind === 'watch') {
    const host = videoHostLabel(watchUrl);
    const duration = videoDurationLabel(video.duration);
    const caption = [host ? `Watch on ${host}` : 'Watch the video', duration].filter(Boolean).join(' · ');
    return (
      <figure
        className={figureClass}
        onClick={keepThePress}
      >
        <a
          href={watchUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={event => { onExternalClick?.(event, watchUrl); }}
          className={edition
            ? 'relative block aspect-[16/9] w-full overflow-hidden bg-[#ece4d1] text-ink'
            : 'reader-video-still'}
          title="Open the video at the publisher"
          aria-label={`${caption} — the video in ${title}`}
        >
          {video.poster && (
            <img
              src={video.poster}
              alt=""
              loading="lazy"
              decoding="async"
              width={1280}
              height={720}
              className={edition ? 'absolute inset-0 h-full w-full object-cover opacity-80' : undefined}
            />
          )}
          <span
            className={edition
              ? 'absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#8a5a24] pl-0.5 text-paper'
              : 'reader-video-play'}
            aria-hidden="true"
          >
            <Play className="h-5 w-5 fill-current" />
          </span>
          <span
            className={edition
              ? 'absolute bottom-3 left-4 bg-paper/85 px-1.5 py-0.5 text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-ink'
              : 'reader-video-caption'}
          >
            {caption}
          </span>
        </a>
      </figure>
    );
  }

  if (failed) {
    return (
      <figure
        className={figureClass}
        onClick={keepThePress}
      >
        <a
          href={watchUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={event => { onExternalClick?.(event, watchUrl); }}
          className={edition
            ? 'inline-flex min-h-11 items-center gap-2 bg-[#ece4d1] px-4 text-sm font-semibold text-ink transition hover:bg-[#e3d9c3]'
            : 'reader-video-fallback'}
          title="Open the video in a new window"
        >
          <Play className="h-4 w-4 fill-current" />
          <span>Watch the video</span>
        </a>
      </figure>
    );
  }

  if (video.kind === 'file') {
    return (
      <figure
        className={figureClass}
        onClick={keepThePress}
      >
        <video
          controls
          playsInline
          preload="metadata"
          poster={video.poster}
          onError={() => setFailed(true)}
          className={edition ? 'block aspect-[16/9] w-full bg-[#ece4d1] object-contain' : undefined}
        >
          <source src={video.url} />
        </video>
      </figure>
    );
  }

  if (!playing) {
    return (
      <figure
        className={figureClass}
        onClick={keepThePress}
      >
        <button
          type="button"
          onClick={() => setPlaying(true)}
          className={edition
            ? 'relative block aspect-[16/9] w-full overflow-hidden bg-[#ece4d1] text-ink'
            : 'reader-video-still'}
          title="Play the video"
          aria-label={`Play the video in ${title}`}
        >
          {video.poster && (
            <img
              src={video.poster}
              alt=""
              loading="lazy"
              decoding="async"
              width={1280}
              height={720}
              className={edition ? 'absolute inset-0 h-full w-full object-cover opacity-80' : undefined}
            />
          )}
          <span
            className={edition
              ? 'absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#8a5a24] pl-0.5 text-paper'
              : 'reader-video-play'}
            aria-hidden="true"
          >
            <Play className="h-5 w-5 fill-current" />
          </span>
          <span
            className={edition
              ? 'absolute bottom-3 left-4 bg-paper/85 px-1.5 py-0.5 text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-ink'
              : 'reader-video-caption'}
          >
            Play video
          </span>
        </button>
      </figure>
    );
  }

  return (
    <figure
      className={figureClass}
      onClick={keepThePress}
    >
      <div className={edition ? 'aspect-[16/9] w-full overflow-hidden bg-[#ece4d1]' : 'reader-video-frame'}>
        <iframe
          src={video.url}
          title={`Video in ${title}`}
          loading="lazy"
          allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onError={() => setFailed(true)}
          className={edition ? 'h-full w-full border-0' : undefined}
        />
      </div>
      {/* A frame that refuses to load leaves an empty box with no explanation, and the browser
          keeps its reason to itself. This line is the way out when that happens. */}
      <a
        href={watchUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={event => { onExternalClick?.(event, watchUrl); }}
        className={edition
          ? 'mt-2 inline-flex items-center gap-1.5 text-[0.72rem] text-[#6f675c] transition hover:text-ink'
          : 'reader-video-open font-sans'}
        title="Open the video in a new window"
      >
        <ExternalLink className="h-3.5 w-3.5" />
        <span>Open in a new window</span>
      </a>
    </figure>
  );
}
