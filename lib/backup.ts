// The library in this browser is the only copy of it, so a copy that cannot be put back is not
// a backup. This module holds the file format, the validation that lets it back in, and the
// plan for replacing what is stored now with what the file carried.
//
// Validation is deliberately strict: a half-understood file is refused rather than merged, so a
// restore never silently drops the parts this build does not know how to read.

export const BACKUP_APP = 'curator';
export const BACKUP_VERSION = 1;
export const BACKUP_KEY_PREFIX = 'curator_';

export interface BackupFile {
  app: string;
  version: number;
  exportedAt: string;
  data: Record<string, string>;
}

export type BackupRead =
  | { ok: true; data: Record<string, string>; exportedAt: number }
  | { ok: false; error: string };

// What a restore actually does: every stored key the file names is written, and every stored
// key the file does not name is removed, so the browser ends up holding exactly the backup.
export interface RestorePlan {
  write: Array<{ key: string; value: string }>;
  remove: string[];
}

// A backup gets copied around: mailed, dropped in a shared folder, left on a USB stick. The keys
// the reader typed to pay for their own model calls belong to this browser, so they are never
// written into that file and never read back out of it.
const SECRET_KEY_PATTERN = /^curator_(?:custom|embedding)_api_key$/;

export function isSecretKey(key: string): boolean {
  return SECRET_KEY_PATTERN.test(key);
}

export function backupFile(data: Record<string, string>, now: Date = new Date()): BackupFile {
  const shared: Record<string, string> = {};
  for (const [key, value] of Object.entries(data)) {
    if (!isSecretKey(key)) shared[key] = value;
  }
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    data: shared,
  };
}

export function readBackupFile(raw: string): BackupRead {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'That file is not valid JSON, so it is not a News Curator backup.' };
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, error: 'That file is not a News Curator backup.' };
  }

  const record = value as Record<string, unknown>;
  if (record.app !== BACKUP_APP) {
    return { ok: false, error: 'That file was not written by the News Curator.' };
  }

  const version = typeof record.version === 'number' ? record.version : NaN;
  if (!Number.isFinite(version) || version < 1) {
    return { ok: false, error: 'That backup does not say which version wrote it.' };
  }
  if (version > BACKUP_VERSION) {
    return {
      ok: false,
      error: 'That backup was written by a newer version of the News Curator. Update the app, then restore it.',
    };
  }

  const data = record.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: 'That backup carries no library to restore.' };
  }

  const restored: Record<string, string> = {};
  for (const [key, entry] of Object.entries(data as Record<string, unknown>)) {
    // Anything outside Curator's own keys is not ours to write back.
    if (!key.startsWith(BACKUP_KEY_PREFIX)) continue;
    // A file written before keys were left out can still carry one; it is dropped, so
    // restoring someone else's backup never installs their key in this browser.
    if (isSecretKey(key)) continue;
    if (typeof entry !== 'string') {
      return { ok: false, error: `The backup's ${key} entry is damaged, so the file was not restored.` };
    }
    restored[key] = entry;
  }

  if (Object.keys(restored).length === 0) {
    return { ok: false, error: 'That backup holds no saved library.' };
  }

  const exportedAt = typeof record.exportedAt === 'string' ? Date.parse(record.exportedAt) : NaN;
  return { ok: true, data: restored, exportedAt: Number.isFinite(exportedAt) ? exportedAt : 0 };
}

// Replacing rather than merging: a restored library has to look exactly like the one that was
// copied, or the reader keeps half of a profile they thought they had replaced. Credentials are
// the one exception — a key belongs to this browser, not to the library in the file, so a restore
// leaves the one the reader typed exactly where it is.
export function restorePlan(
  current: Record<string, string>,
  backup: Record<string, string>,
): RestorePlan {
  const write = Object.entries(backup)
    .filter(([key]) => key.startsWith(BACKUP_KEY_PREFIX))
    .map(([key, value]) => ({ key, value }));
  const kept = new Set(write.map(entry => entry.key));
  const remove = Object.keys(current)
    .filter(key => key.startsWith(BACKUP_KEY_PREFIX) && !kept.has(key) && !isSecretKey(key));
  return { write, remove };
}
