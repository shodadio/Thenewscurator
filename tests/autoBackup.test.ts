import test from 'node:test';
import assert from 'node:assert/strict';

import { readBackupFile } from '../lib/backup.ts';
import {
  backupPermission,
  canExportToFolder,
  exportBackupToFolder,
  saveTextFile,
  writeBackupFile,
  type AutoBackupHandle,
} from '../src/autoBackup.ts';

// A stand-in for the file handle the browser hands back, recording what was written.
const fakeHandle = () => {
  let written = '';
  let closed = false;
  const handle: AutoBackupHandle = {
    name: 'the-news-curator-backup.json',
    async createWritable() {
      return {
        async write(chunk: string) { written += chunk; },
        async close() { closed = true; },
      };
    },
  };
  return { handle, text: () => written, closed: () => closed };
};

test('an automatic backup is a file Restore from a backup can read', async () => {
  const file = fakeHandle();
  const result = await writeBackupFile(
    file.handle,
    { curator_saved_ids: '["a"]', curator_reader_theme: 'dark' },
    new Date('2026-11-28T09:00:00.000Z'),
  );

  assert.equal(result.ok, true);
  assert.equal(file.closed(), true);

  const read = readBackupFile(file.text());
  assert.equal(read.ok, true);
  assert.deepEqual(read.ok && read.data, {
    curator_saved_ids: '["a"]',
    curator_reader_theme: 'dark',
  });
  assert.equal(read.ok && read.exportedAt, Date.parse('2026-11-28T09:00:00.000Z'));
});

test('an empty library never overwrites a good backup file', async () => {
  const file = fakeHandle();
  const result = await writeBackupFile(file.handle, {});

  assert.equal(result.ok, false);
  assert.equal(file.text(), '');
});

test('a refused write is reported instead of thrown', async () => {
  const handle: AutoBackupHandle = {
    name: 'the-news-curator-backup.json',
    async createWritable() {
      throw Object.assign(new Error('denied'), { name: 'NotAllowedError' });
    },
  };

  const result = await writeBackupFile(handle, { curator_sources: '[]' });
  assert.equal(result.ok, false);
  assert.match(result.ok === false ? result.error : '', /Reconnect/);
});

test('a handle without permission methods is treated as writable', async () => {
  const { handle } = fakeHandle();
  assert.equal(await backupPermission(handle), 'granted');
});

test('manual export asks for a folder only once and reuses it', async () => {
  const browser = globalThis as unknown as {
    window?: { showSaveFilePicker?: unknown; showDirectoryPicker?: unknown };
    indexedDB?: unknown;
  };
  const originalWindow = browser.window;
  const originalIndexedDb = browser.indexedDB;
  const folder = { name: 'Backups' };
  const files = [fakeHandle(), fakeHandle()];
  let directoryPicks = 0;
  const starts: unknown[] = [];
  browser.window = {
    showDirectoryPicker: async () => {
      directoryPicks += 1;
      return folder;
    },
    showSaveFilePicker: async (options?: { startIn?: unknown }) => {
      starts.push(options?.startIn);
      // A save dialog returns a file to write; each export here is a separate file.
      return files[starts.length - 1].handle;
    },
  } as typeof browser.window;
  browser.indexedDB = undefined;

  try {
    assert.equal(canExportToFolder(), true);
    const first = await exportBackupToFolder({ curator_sources: '[]' }, new Date('2026-11-28T09:00:00.000Z'));
    const second = await exportBackupToFolder({ curator_sources: '[]' }, new Date('2026-11-29T09:00:00.000Z'));
    assert.deepEqual(first, { kind: 'saved', name: 'the-news-curator-backup.json' });
    assert.deepEqual(second, { kind: 'saved', name: 'the-news-curator-backup.json' });
    assert.equal(directoryPicks, 1);
    assert.deepEqual(starts, [folder, folder]);
    assert.equal(readBackupFile(files[0].text()).ok, true);
    assert.equal(readBackupFile(files[1].text()).ok, true);
  } finally {
    browser.window = originalWindow;
    browser.indexedDB = originalIndexedDb;
  }
});

// The export used to hand the file straight to the browser's download folder. A save dialog
// asks the reader where it goes, and a phone's share sheet offers Files instead.
const withBrowser = async (
  browser: { window?: unknown; share?: unknown; canShare?: unknown },
  run: () => Promise<void>,
): Promise<void> => {
  const scope = globalThis as unknown as { window?: unknown };
  const originalWindow = Object.getOwnPropertyDescriptor(scope, 'window');
  if ('window' in browser) {
    Object.defineProperty(scope, 'window', { value: browser.window, configurable: true, writable: true });
  }
  const nav = globalThis.navigator as unknown as { share?: unknown; canShare?: unknown } | undefined;
  const savedShare = nav?.share;
  const savedCanShare = nav?.canShare;
  if (nav && 'share' in browser) nav.share = browser.share;
  if (nav && 'canShare' in browser) nav.canShare = browser.canShare;
  try {
    await run();
  } finally {
    if (originalWindow) Object.defineProperty(scope, 'window', originalWindow);
    else delete scope.window;
    if (nav) {
      if (savedShare === undefined) delete nav.share;
      else nav.share = savedShare;
      if (savedCanShare === undefined) delete nav.canShare;
      else nav.canShare = savedCanShare;
    }
  }
};

test('an export asks where to save and writes the file the reader picked', async () => {
  const file = fakeHandle();
  let picked: { suggestedName?: string; types?: unknown } = {};
  await withBrowser({
    window: {
      showSaveFilePicker: async (options: { suggestedName?: string; types?: unknown }) => {
        picked = options;
        return file.handle;
      },
    },
  }, async () => {
    const outcome = await saveTextFile(
      'the-news-curator-subscriptions.opml',
      '<opml/>',
      { description: 'OPML subscriptions', mime: 'text/xml', extension: '.opml' },
    );
    assert.deepEqual(outcome, { kind: 'saved', name: 'the-news-curator-backup.json' });
    assert.equal(file.text(), '<opml/>');
    assert.equal(file.closed(), true);
    assert.equal(picked.suggestedName, 'the-news-curator-subscriptions.opml');
    assert.deepEqual(picked.types, [
      { description: 'OPML subscriptions', accept: { 'text/xml': ['.opml'] } },
    ]);
  });
});

test('cancelling the save dialog saves nothing and reports no failure', async () => {
  await withBrowser({
    window: {
      showSaveFilePicker: async () => {
        throw Object.assign(new Error('cancelled'), { name: 'AbortError' });
      },
    },
  }, async () => {
    const outcome = await saveTextFile('the-news-curator-subscriptions.opml', '<opml/>', {
      description: 'OPML subscriptions',
      mime: 'text/xml',
      extension: '.opml',
    });
    assert.deepEqual(outcome, { kind: 'cancelled' });
  });
});

test('a phone with no save dialog offers the share sheet instead of the download folder', async () => {
  const shared: Array<{ files: File[]; title?: string }> = [];
  await withBrowser({
    window: {},
    canShare: ({ files }: { files: File[] }) => files.length === 1,
    share: async (data: { files: File[]; title?: string }) => {
      shared.push(data);
    },
  }, async () => {
    const outcome = await saveTextFile(
      'the-news-curator-subscriptions.opml',
      '<opml/>',
      { description: 'OPML subscriptions', mime: 'text/xml', extension: '.opml' },
    );
    assert.deepEqual(outcome, { kind: 'shared' });
    assert.equal(shared.length, 1);
    assert.equal(shared[0].files[0].name, 'the-news-curator-subscriptions.opml');
    assert.equal(await shared[0].files[0].text(), '<opml/>');
  });
});
