import { safeGetItem } from '../storage';

// ---- Reader appearance ------------------------------------------------------
// The reader is the one screen that is read for minutes at a time, so it carries its own
// appearance: a low-glare theme, a serif or sans body, and a size the reader picks. The
// choice is per device and applies to the reader only — the rest of the app keeps its chrome.

export type ReaderThemeId = 'paper' | 'dark' | 'sepia';
export type ReaderFaceId = 'serif' | 'sans';

export const READER_THEME_STORAGE_KEY = 'curator_reader_theme';
export const READER_FACE_STORAGE_KEY = 'curator_reader_face';
export const READER_SIZE_STORAGE_KEY = 'curator_reader_size';

// Paper is the default: warm cream behind soft charcoal, the quietest of the three.
export const READER_THEMES: { id: ReaderThemeId; label: string; swatch: string; ink: string }[] = [
  { id: 'paper', label: 'Paper', swatch: '#f7f3ea', ink: '#242320' },
  { id: 'dark', label: 'Soft dark', swatch: '#1a1d24', ink: '#d8d6d0' },
  { id: 'sepia', label: 'Sepia', swatch: '#efe4ce', ink: '#362d24' },
];

export const READER_SIZES = [16, 18, 20, 22] as const;
export const READER_THEME_DEFAULT: ReaderThemeId = 'paper';
export const READER_FACE_DEFAULT: ReaderFaceId = 'serif';
// 18px is the size a phone reader should get without touching anything.
export const READER_SIZE_DEFAULT = 18;

export function storedReaderTheme(): ReaderThemeId {
  const saved = safeGetItem(READER_THEME_STORAGE_KEY);
  return READER_THEMES.some(theme => theme.id === saved) ? (saved as ReaderThemeId) : READER_THEME_DEFAULT;
}

export function storedReaderFace(): ReaderFaceId {
  return safeGetItem(READER_FACE_STORAGE_KEY) === 'sans' ? 'sans' : READER_FACE_DEFAULT;
}

export function storedReaderSize(): number {
  const saved = Number(safeGetItem(READER_SIZE_STORAGE_KEY));
  return (READER_SIZES as readonly number[]).includes(saved) ? saved : READER_SIZE_DEFAULT;
}
