// Prints the commit a checkout is on, for a build that has .git but no git binary.
import { readGitCommit } from '../lib/gitCommit.ts';

console.log(readGitCommit(process.argv[2] || process.cwd()));
