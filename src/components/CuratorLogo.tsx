import React from 'react';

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

/**
 * The mark with the publication's name and tagline, for a card that introduces the app.
 */
export function CuratorFullLogo({ className = 'w-full max-w-sm', showTagline = true }: { className?: string; showTagline?: boolean }) {
  return (
    <div className={`flex flex-col items-center justify-center p-6 rounded-3xl bg-[#efe8d6] border border-rule shadow-2xl relative overflow-hidden ${className}`}>

      {/* Emblem */}
      <CuratorMark className="w-24 h-24 mb-4" />

      {/* Typography: The News Curator */}
      <div className="flex items-baseline gap-2.5 text-center">
        <span className="font-serif text-xl sm:text-2xl font-semibold text-[#8a5a24] tracking-[0.1em]">THE</span>
        <span className="font-serif text-xl sm:text-2xl font-semibold text-ink tracking-[0.1em]">NEWS CURATOR</span>
      </div>

      {showTagline && (
        <p className="text-xs text-[#6f675c] font-sans tracking-wide mt-2">
          Your Daily Curated Reading Digest
        </p>
      )}
    </div>
  );
}
