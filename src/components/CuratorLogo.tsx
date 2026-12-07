interface LogoProps {
  className?: string;
  size?: number;
}

/**
 * The News Curator's mark: the app's emblem, drawn in one image file so every screen and the
 * home screen show the same artwork.
 */
export function CuratorMark({ className = 'w-9 h-9', size }: LogoProps) {
  const style = size ? { width: size, height: size } : undefined;

  return (
    <img
      src="/curator-emblem.png"
      alt="The News Curator"
      decoding="async"
      className={`shrink-0 rounded-[22%] object-cover ${className}`}
      style={style}
    />
  );
}
