export interface StripMetrics {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
}

export interface CarouselEdges {
  moreBefore: boolean;
  moreAfter: boolean;
}

export const NO_CAROUSEL_EDGES: CarouselEdges = { moreBefore: false, moreAfter: false };

// A sideways strip hides its scrollbar, so the only sign that circles continue past an edge is a
// hint drawn there. A hint waits until a visible amount is hidden: a sliver under the fade would
// point at circles the reader can already see. A phone can pull past either end while scrolling,
// so being past an edge still counts as being at it.
const HIDDEN_SLIVER = 8;

export function carouselEdges({ scrollLeft, clientWidth, scrollWidth }: StripMetrics): CarouselEdges {
  if (!(clientWidth > 0) || !(scrollWidth > clientWidth)) {
    return NO_CAROUSEL_EDGES;
  }
  const travelled = Math.max(0, scrollLeft);
  return {
    moreBefore: travelled > HIDDEN_SLIVER,
    moreAfter: scrollWidth - clientWidth - travelled > HIDDEN_SLIVER,
  };
}
