import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OTHER_REPORTS_LIMIT, otherReports } from '../lib/storyAngles';

const lead = { source: 'BBC News', title: 'Storm closes the coast road' };

test('each other outlet is one row, and the card’s own outlet is not one of them', () => {
  const rows = otherReports(lead, [
    { id: 'g1', source: 'The Guardian World', title: 'Storm shuts coastal road', url: 'https://www.theguardian.com/a', publishedAtMs: 1000 },
    { id: 'own', source: 'bbc news', title: 'The same card', url: 'https://www.bbc.co.uk/a' },
    { id: 'a1', source: 'Al Jazeera', title: 'Coastal road closed by storm', url: 'https://www.aljazeera.com/a', publishedAtMs: 2000 },
  ]);

  assert.deepEqual(rows.map(row => row.source), ['The Guardian World', 'Al Jazeera']);
  assert.equal(rows[0].url, 'https://www.theguardian.com/a');
  assert.equal(rows[0].publishedAtMs, 1000);
});

test('a second report from an outlet already listed is not a second row', () => {
  const rows = otherReports(lead, [
    { source: 'NPR News', title: 'Storm closes road', url: 'https://www.npr.org/a' },
    { source: 'NPR News', title: 'Storm closes road, later', url: 'https://www.npr.org/b' },
  ]);

  assert.deepEqual(rows.map(row => row.url), ['https://www.npr.org/a']);
});

test('a report that cannot be opened is left out, because it is not a door', () => {
  const rows = otherReports(lead, [
    { source: 'The Guardian World', title: 'No address' },
    { source: 'Al Jazeera', title: 'Wrong scheme', url: 'javascript:alert(1)' },
    { title: 'No outlet named', url: 'https://www.npr.org/a' },
    { id: 'open', source: 'Reuters', title: 'Readable', url: 'http://www.reuters.com/a' },
  ]);

  assert.deepEqual(rows.map(row => row.source), ['Reuters']);
  assert.equal(rows[0].id, 'open', 'a report keeps its own identity when it has one');
});

test('a wide event is cut at the limit, and an unreadable date reads as none', () => {
  const angles = Array.from({ length: OTHER_REPORTS_LIMIT + 4 }, (_unused, index) => ({
    source: `Outlet ${index}`,
    title: `Report ${index}`,
    url: `https://example.com/${index}`,
    publishedAtMs: index === 0 ? 'yesterday' : 0,
  }));

  const rows = otherReports(lead, angles);
  assert.equal(rows.length, OTHER_REPORTS_LIMIT);
  assert.equal(rows[0].publishedAtMs, 0);
  assert.equal(rows[0].title, 'Report 0');
});

test('a card with no other reports, or damaged ones, lists nothing', () => {
  assert.deepEqual(otherReports(lead, undefined), []);
  assert.deepEqual(otherReports(lead, []), []);
  assert.deepEqual(otherReports(lead, [null as unknown as { source: string }, 'x' as unknown as { source: string }]), []);
});
