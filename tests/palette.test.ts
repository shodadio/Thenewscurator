import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

// The app's structural colours: the paper every screen sits on, the ink its words are set in, the
// rule that draws its lines, and the quieter ink that carries secondary text. Tailwind's theme
// block in src/index.css names them, and every screen asks for the name (`bg-paper`, `text-ink`,
// `border-rule`, `text-ink-muted`) rather than writing the value, so changing a colour is one
// edit. Two files cannot import a stylesheet — the page shell and the build's install manifest —
// so each keeps one copy, and these tests hold them to it.

// The quieter ink is 5.39:1 on the darkest tinted card (#e9e1cf) and 6.23:1 on the paper, so
// secondary text clears 4.5:1 wherever it sits. Naming it once is what keeps it that way: the
// value used to be written by hand, and every copy of it had to be found before one could move.
const COLOURS = { paper: '#f6f1e7', ink: '#1c1a17', rule: '#c9bc9f', 'ink-muted': '#5f584e' } as const;
const NAMES = Object.keys(COLOURS) as (keyof typeof COLOURS)[];

const root = path.resolve(new URL('..', import.meta.url).pathname);
const read = (relative: string) => readFileSync(path.join(root, relative), 'utf8');

const declared = (name: keyof typeof COLOURS) =>
  read('src/index.css').match(new RegExp(`--color-${name}:\\s*([^;]+);`))?.[1].trim();

const walk = (relative: string): string[] => {
  const absolute = path.join(root, relative);
  return readdirSync(absolute).flatMap(entry => {
    const child = path.join(relative, entry);
    return statSync(path.join(root, child)).isDirectory() ? walk(child) : [child];
  });
};

test('the stylesheet declares the structural colours the app already painted', () => {
  for (const name of NAMES) {
    assert.equal(declared(name), COLOURS[name], `--color-${name} is the colour the screens paint`);
  }
});

test('the stylesheet keeps each value once and asks for the name everywhere else', () => {
  const css = read('src/index.css');
  for (const name of NAMES) {
    const seen = css.match(new RegExp(COLOURS[name], 'gi'))?.length ?? 0;
    assert.equal(seen, 1, `${COLOURS[name]} belongs to the theme declaration alone, not a second copy`);
  }
});

test('no screen writes a raw paper, ink, rule or muted ink colour any more', () => {
  const offenders: string[] = [];
  for (const file of walk('src')) {
    if (!/\.(ts|tsx|css)$/.test(file)) continue;
    if (file === 'src/index.css') continue;
    const text = read(file).toLowerCase();
    for (const name of NAMES) {
      if (text.includes(COLOURS[name])) offenders.push(`${file} uses ${COLOURS[name]}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test('the page shell asks for the names and keeps one literal for the browser chrome', () => {
  const page = read('index.html');
  const themeColor = page.match(/<meta name="theme-color" content="([^"]+)"/)?.[1];

  assert.equal(themeColor, COLOURS.paper, 'the tab chrome still paints the paper');
  assert.match(page, /class="bg-paper text-ink/, 'the page itself asks for the names');
});

test('the install manifest paints the same paper as the stylesheet', () => {
  const config = read('vite.config.ts');
  for (const key of ['theme_color', 'background_color']) {
    assert.equal(
      config.match(new RegExp(`${key}:\\s*'([^']+)'`))?.[1],
      declared('paper'),
      `the manifest's ${key} is the paper the edition paints`
    );
  }
});
