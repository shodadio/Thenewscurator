import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// One 573 KB file made every reader wait for the icon set and the date picker before the first
// card, and made each deploy refetch all of it. The libraries that change on their own schedule
// are split out. The split itself only exists in a build, and the suite runs before one, so this
// guard holds the configuration in place and the build output is what shows the sizes.
const config = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');

test('the app bundle splits React and the icon set into files of their own', () => {
  assert.match(config, /advancedChunks:/, 'the build declares named chunks');
  assert.match(config, /name: 'react'/, 'React travels on its own');
  assert.match(config, /name: 'icons'/, 'the icon set travels on its own');
  assert.match(config, /lucide-react/, 'and the icon chunk is the icon set');
});
