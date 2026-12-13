import { useState, type SyntheticEvent } from 'react';
import { ExternalLink } from 'lucide-react';

interface SourceFeedLinkProps {
  /** Opens this source's feed stream in the Feeds tab. */
  onOpen: () => void;
  title: string;
  feedUrl?: string;
  /** The feed address as the reader sees it. */
  address: string;
  avatarUrl?: string;
  onAvatarLoad?: (event: SyntheticEvent<HTMLImageElement>) => void;
  /** Extra layout classes for the row that owns the link. */
  className?: string;
}

// One control for a whole source row, shared by working and failed feeds alike: the avatar,
// the name and the address all open that source's feed stream, so a reader gets one tap stop
// per feed instead of two links to the same place.
export function SourceFeedLink({
  onOpen,
  title,
  feedUrl,
  address,
  avatarUrl,
  onAvatarLoad,
  className = '',
}: SourceFeedLinkProps) {
  // A picture that fails stays failed: hiding it with a style left the browser showing a broken
  // mark on the next render, so the row remembers and shows the initials instead.
  const [brokenAvatar, setBrokenAvatar] = useState(false);
  const showPicture = Boolean(avatarUrl) && !brokenAvatar;

  return (
    <button
      type="button"
      onClick={onOpen}
      title={feedUrl ? `${feedUrl} (opens in Feeds)` : 'Opens in Feeds'}
      className={`group w-full min-w-0 cursor-pointer text-left flex items-start gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50 ${className}`}
    >
      <span className="w-9 h-9 rounded-full bg-[#ece4d1] border border-rule flex items-center justify-center overflow-hidden shrink-0 relative transition group-hover:border-ink">
        {showPicture ? (
          <img
            src={avatarUrl}
            alt=""
            width={36}
            height={36}
            loading="lazy"
            className="w-full h-full object-cover rounded-full"
            onLoad={onAvatarLoad}
            onError={() => setBrokenAvatar(true)}
          />
        ) : null}
        <span className={`src-list-initials text-xs font-bold text-ink ${showPicture ? 'hidden' : ''}`}>
          {title.slice(0, 2).toUpperCase()}
        </span>
      </span>

      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-ink truncate leading-snug">{title}</span>
        <span className="mt-0.5 flex max-w-full items-center gap-1 text-xs text-ink-muted transition group-hover:text-ink">
          {address ? <span className="truncate">{address}</span> : null}
          <ExternalLink className="w-3 h-3 shrink-0" />
        </span>
      </span>
    </button>
  );
}
