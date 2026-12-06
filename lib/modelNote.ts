// A card's note is one sentence the model writes explaining a pick. Nothing bounded it: the reply
// was kept as written and stored with the edition, so one verbose answer wrote a paragraph into
// every copy of that edition. A note is read on a card, so it is bounded to something a card holds.

export const MODEL_NOTE_MAX = 240;

export function readModelNote(value: unknown): string {
  if (typeof value !== 'string') return '';
  // One line, whatever the model sent: control characters and runs of whitespace become a space.
  const collapsed = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (collapsed.length <= MODEL_NOTE_MAX) return collapsed;

  const cut = collapsed.slice(0, MODEL_NOTE_MAX);
  const boundary = cut.lastIndexOf(' ');
  // A word boundary near the end reads as a sentence cut short; a single very long word is cut
  // where it falls rather than dropped.
  const kept = boundary > MODEL_NOTE_MAX * 0.6 ? cut.slice(0, boundary) : cut;
  return `${kept.replace(/[\s.,;:!?]+$/, '')}…`;
}
