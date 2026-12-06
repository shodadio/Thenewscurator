import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

// The app is shaped for a phone, and two sizes kept slipping below what a phone asks for: labels
// set at 10 or 11 pixels, and controls whose box was 32 or 36 pixels while everything around them
// is 44. These tests hold the floors to the app's own conventions — `text-xs` for the smallest
// label, the 44px box the dock, the settings panels and the masthead already use — so a screen
// added later cannot quietly ship smaller. Marks that are drawn rather than tapped (the wordmark,
// a source's avatar) are sized by hand and are not controls.

const repoRoot = path.resolve(import.meta.dirname, '..');

function tsxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return tsxFiles(full);
    return entry.name.endsWith('.tsx') ? [full] : [];
  });
}

const files = tsxFiles(path.join(repoRoot, 'src')).map(file => ({
  name: path.relative(repoRoot, file),
  lines: readFileSync(file, 'utf8').split('\n'),
}));

// Every one of these is a control's own box: a flex minimum a finger has to hit, or a square icon
// button. Anything smaller than the 44px box the rest of the app uses is a mis-tap waiting to
// happen on a phone.
const controlBoxes = ['min-h-8', 'min-h-9', 'min-w-8', 'min-w-9', 'size-8', 'size-9', 'w-8 h-8', 'h-8 w-8', 'h-9 w-9'];
// A hand-written size is the same fact in another notation: `min-h-[36px]` is a 36px target.
const arbitraryBox = /(?:min-h|min-w)-\[(\d+)px\]/g;

function offenders(matches: (line: string) => string[]): string[] {
  return files.flatMap(file =>
    file.lines.flatMap((line, index) => matches(line).map(found => `${file.name}:${index + 1}  ${found}`)),
  );
}

// An icon drawn at 32px is a picture, not a target: the empty state's bookmark is one. Only a box
// inside a button or a link has to be big enough for a finger, so the scan tracks those blocks.
function controlBoxOffenders(): string[] {
  const found: string[] = [];
  for (const file of files) {
    let insideControl = false;
    file.lines.forEach((line, index) => {
      if (/<button\b/.test(line) || /<a\b/.test(line) || /role="button"/.test(line)) insideControl = true;
      const inControl = insideControl;
      if (/<\/button>|<\/a>/.test(line)) insideControl = false;
      for (const box of controlBoxes) {
        if (!line.includes(box)) continue;
        // A flex minimum is always a target; a fixed square only counts inside a control.
        if (box.startsWith('min-') || inControl) found.push(`${file.name}:${index + 1}  ${box}`);
      }
      for (const match of line.matchAll(arbitraryBox)) {
        if (Number(match[1]) < 44) found.push(`${file.name}:${index + 1}  ${match[0]}`);
      }
    });
  }
  return found;
}

test('the scan finds the app\u2019s screens', () => {
  assert.ok(files.length >= 20, `only ${files.length} .tsx files found under src`);
});

test('no label on any screen is set below 12 pixels', () => {
  const tooSmall = offenders(line =>
    Array.from(line.matchAll(/text-\[(\d+)px\]/g))
      .filter(match => Number(match[1]) < 12)
      .map(match => match[0]),
  );
  assert.deepEqual(tooSmall, [], `labels below 12px:\n${tooSmall.join('\n')}`);
});

test('no control a finger has to hit is boxed below 44 pixels', () => {
  const tooSmall = controlBoxOffenders();
  assert.deepEqual(tooSmall, [], `controls below 44px:\n${tooSmall.join('\n')}`);
});

// The reader is the screen read for minutes at a time, and its sizes are set in the stylesheet
// rather than in class names, so the markup scan above cannot see them.
const stylesheet = readFileSync(path.join(repoRoot, 'src/index.css'), 'utf8').split('\n');

test('no label in the reader\u2019s stylesheet is set below 12 pixels', () => {
  const tooSmall = stylesheet.flatMap((line, index) => {
    const rem = line.match(/font-size:\s*([\d.]+)rem/);
    const px = line.match(/font-size:\s*(\d+)px/);
    const size = rem ? Number(rem[1]) * 16 : px ? Number(px[1]) : null;
    return size !== null && size < 12 ? [`src/index.css:${index + 1}  ${line.trim()}`] : [];
  });
  assert.deepEqual(tooSmall, [], `labels below 12px:\n${tooSmall.join('\n')}`);
});
