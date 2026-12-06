import { useCallback, useEffect, useRef, useState } from 'react';

import { NO_CAROUSEL_EDGES, carouselEdges, type CarouselEdges } from '../../lib/carouselEdges';

// Whether the strip of source circles has more circles past either end. A resize observer watches
// the strip and its row of circles, so a late label, a wider font or a turn to landscape
// re-measures without the reader having to scroll first.
export function useCarouselEdges(circleCount: number) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [edges, setEdges] = useState<CarouselEdges>(NO_CAROUSEL_EDGES);

  const measure = useCallback(() => {
    const strip = ref.current;
    if (!strip) return;
    const next = carouselEdges(strip);
    setEdges(previous =>
      previous.moreBefore === next.moreBefore && previous.moreAfter === next.moreAfter
        ? previous
        : next,
    );
  }, []);

  useEffect(() => {
    const strip = ref.current;
    if (!strip) return;
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    const circles = strip.firstElementChild;
    if (circles) observer.observe(circles);
    return () => observer.disconnect();
  }, [measure, circleCount]);

  return { ref, edges, measure };
}
