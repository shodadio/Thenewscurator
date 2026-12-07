interface LogoProps {
  className?: string;
}

/**
 * The News Curator's mark: the app's emblem, drawn in one image file so every screen and the
 * home screen show the same artwork.
 */
export function CuratorMark({ className = 'w-9 h-9' }: LogoProps) {
  return (
    <img
      src="/curator-emblem.png"
      // The name is written beside the mark wherever it is used, so the picture repeats
      // nothing a screen reader needs to hear twice.
      alt=""
      width={36}
      height={36}
      decoding="async"
      className={`shrink-0 rounded-[22%] object-cover ${className}`}
    />
  );
}
