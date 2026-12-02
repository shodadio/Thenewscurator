import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { readGitCommit } from '../lib/gitCommit.ts';

const MAIN = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
const OTHER = 'f0e1d2c3b4a5968778695a4b3c2d1e0f9a8b7c6d';

function makeCheckout(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'curator-git-'));
  for (const [name, contents] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, contents);
  }
  return dir;
}

function withCheckout(files: Record<string, string>, check: (dir: string) => void): void {
  const dir = makeCheckout(files);
  try {
    check(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('the commit is read from the ref HEAD names', () => {
  withCheckout(
    {
      '.git/HEAD': 'ref: refs/heads/main\n',
      '.git/refs/heads/main': `${MAIN}\n`,
    },
    dir => assert.equal(readGitCommit(dir), MAIN),
  );
});

test('a packed ref is read when the loose ref file is gone', () => {
  withCheckout(
    {
      '.git/HEAD': 'ref: refs/heads/main\n',
      '.git/packed-refs': `# pack-refs with: peeled fully-peeled sorted\n${MAIN} refs/heads/main\n^0000000000000000000000000000000000000000\n${OTHER} refs/heads/other\n`,
    },
    dir => assert.equal(readGitCommit(dir), MAIN),
  );
});

test('a detached HEAD is its own commit', () => {
  withCheckout({ '.git/HEAD': `${OTHER}\n` }, dir => assert.equal(readGitCommit(dir), OTHER));
});

test('a linked worktree reads the branch ref from its common Git directory', () => {
  withCheckout(
    {
      '.git': `gitdir: ../main-checkout/.git/worktrees/side\n`,
      '../main-checkout/.git/worktrees/side/HEAD': 'ref: refs/heads/side\n',
      '../main-checkout/.git/worktrees/side/commondir': '../..\n',
      '../main-checkout/.git/refs/heads/side': `${OTHER}\n`,
    },
    dir => assert.equal(readGitCommit(dir), OTHER),
  );
});

test('a tree with no Git history, or an unreadable one, reports no commit', () => {
  withCheckout({ 'src/App.tsx': 'app' }, dir => assert.equal(readGitCommit(dir), ''));
  withCheckout({ '.git/HEAD': 'ref: refs/heads/missing\n' }, dir => assert.equal(readGitCommit(dir), ''));
  withCheckout({ '.git/HEAD': 'not a ref and not a sha\n' }, dir => assert.equal(readGitCommit(dir), ''));
});
