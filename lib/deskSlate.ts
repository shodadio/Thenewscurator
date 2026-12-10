// The desk's fixed free-first slate. These are the outlets that get a paper card; the reader's
// own feeds still feed the story map, but they do not become separate paper cards. Addresses are
// the public feeds the app already reads, chosen so a dead or paywalled outlet shows as a gap
// rather than disappearing silently.

import type { DeskSlateSource } from './deskTypes';

export const DESK_SLATE: DeskSlateSource[] = [
  {
    id: 'desk-bbc-news',
    title: 'BBC News',
    feedUrl: 'https://feeds.bbci.co.uk/news/rss.xml',
    folder: 'World',
    country: 'UK',
    region: 'UK / Global',
  },
  {
    id: 'desk-bbc-world',
    title: 'BBC World',
    feedUrl: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    folder: 'World',
    country: 'UK',
    region: 'Global',
  },
  {
    id: 'desk-guardian-world',
    title: 'The Guardian World',
    feedUrl: 'https://www.theguardian.com/world/rss',
    folder: 'World',
    country: 'UK',
    region: 'UK / Global',
  },
  {
    id: 'desk-guardian-uk',
    title: 'The Guardian UK',
    feedUrl: 'https://www.theguardian.com/uk-news/rss',
    folder: 'UK',
    country: 'UK',
    region: 'UK',
  },
  {
    id: 'desk-aljazeera',
    title: 'Al Jazeera',
    feedUrl: 'https://www.aljazeera.com/xml/rss/all.xml',
    folder: 'World',
    country: 'Middle East / Global',
    region: 'Middle East / Global',
  },
  {
    id: 'desk-npr',
    title: 'NPR News',
    feedUrl: 'https://feeds.npr.org/1001/rss.xml',
    folder: 'World',
    country: 'US / Global',
    region: 'US / Global',
  },
  {
    id: 'desk-lemonde',
    title: 'Le Monde',
    feedUrl: 'https://www.lemonde.fr/en/rss/une.xml',
    folder: 'World',
    country: 'Europe / France',
    region: 'Europe / France',
  },
  {
    id: 'desk-spiegel',
    title: 'Der Spiegel',
    feedUrl: 'https://www.spiegel.de/index.rss',
    folder: 'International',
    country: 'Europe / Germany',
    region: 'Europe',
    sourceLanguage: 'de',
  },
  {
    id: 'desk-inews',
    title: 'i News',
    feedUrl: 'https://inews.co.uk/rss',
    folder: 'UK',
    country: 'UK',
    region: 'UK',
  },
  {
    id: 'desk-independent',
    title: 'The Independent',
    feedUrl: 'https://www.independent.co.uk/rss',
    folder: 'World',
    country: 'UK / Global',
    region: 'UK / Global',
  },
];