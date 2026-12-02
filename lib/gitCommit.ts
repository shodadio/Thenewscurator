// The commit a checkout is on, read straight from .git. The container build image carries no git
// binary, so `git rev-parse` is not available there: a host that builds from a checkout but passes
// no commit would otherwise stamp a source-snapshot id and leave the version endpoint unable to
// name the commit it is running.
import fs from 'node:fs';
import path from 'node:path';

const FULL_SHA = /^[0-9a-f]{40}$/;

function readText(file: string): string {
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
}

// A worktree's .git is a file naming the real git directory; a normal checkout has a directory.
function resolveGitDir(root: string): string {
  const dotGit = path.join(root, '.git');
  let stat: fs.Stats;
  try {
    stat = fs.statSync(dotGit);
  } catch {
    return '';
  }
  if (stat.isDirectory()) return dotGit;
  if (!stat.isFile()) return '';
  const match = /^gitdir:\s*(.+)$/m.exec(readText(dotGit));
  return match ? path.resolve(root, match[1].trim()) : '';
}

/** The full commit SHA the checkout points at, or an empty string when it cannot be read. */
export function readGitCommit(root: string = process.cwd()): string {
  const dir = resolveGitDir(root);
  if (!dir) return '';

  const head = readText(path.join(dir, 'HEAD'));
  if (!head) return '';
  // A detached HEAD holds the commit itself rather than a ref.
  if (FULL_SHA.test(head.toLowerCase())) return head.toLowerCase();

  const ref = /^ref:\s*(\S+)$/.exec(head)?.[1];
  if (!ref) return '';

  // A linked worktree keeps HEAD in its own Git directory, but refs and packed-refs in the
  // repository's common Git directory, named by `commondir`. Looking only beside HEAD finds
  // neither, so a worktree on a normal branch would fall back to a source snapshot id.
  const common = readText(path.join(dir, 'commondir'));
  const refsDir = common ? path.resolve(dir, common) : dir;

  const loose = readText(path.join(refsDir, ref));
  if (FULL_SHA.test(loose.toLowerCase())) return loose.toLowerCase();

  // A packed ref lives in packed-refs, one `<sha> <ref>` per line, after a comment header.
  for (const line of readText(path.join(refsDir, 'packed-refs')).split('\n')) {
    const row = line.trim();
    if (!row || row.startsWith('#') || row.startsWith('^')) continue;
    const [sha, name] = row.split(/\s+/);
    if (name === ref && FULL_SHA.test(sha.toLowerCase())) return sha.toLowerCase();
  }
  return '';
}
