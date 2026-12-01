// The starter library, shared by the client and the server so a first-run digest draws on
// exactly what the server falls back to. Ids are stable, because "mark as read" and source
// descriptions are stored against them.

export interface DefaultFeed {
  id: string;
  title: string;
  feedUrl: string;
  folder: string;
}

// Newsrooms rather than personal blogs: at least two outlets carry each big story, so the same
// event can arrive from two places and the reader can see the second angle on it.
export const DEFAULT_FEEDS: DefaultFeed[] = [
  { id: 'src_bbc_top', title: 'BBC News', feedUrl: 'https://feeds.bbci.co.uk/news/rss.xml', folder: 'World' },
  { id: 'src_bbc_world', title: 'BBC World', feedUrl: 'https://feeds.bbci.co.uk/news/world/rss.xml', folder: 'World' },
  { id: 'src_guardian_world', title: 'The Guardian World', feedUrl: 'https://www.theguardian.com/world/rss', folder: 'World' },
  { id: 'src_aljazeera', title: 'Al Jazeera', feedUrl: 'https://www.aljazeera.com/xml/rss/all.xml', folder: 'World' },
  { id: 'src_npr', title: 'NPR News', feedUrl: 'https://feeds.npr.org/1001/rss.xml', folder: 'World' },
  { id: 'src_guardian_uk', title: 'The Guardian UK', feedUrl: 'https://www.theguardian.com/uk-news/rss', folder: 'UK' },
  { id: 'src_guardian_politics', title: 'The Guardian Politics', feedUrl: 'https://www.theguardian.com/politics/rss', folder: 'Politics' },
  { id: 'src_bbc_business', title: 'BBC Business', feedUrl: 'https://feeds.bbci.co.uk/news/business/rss.xml', folder: 'Business' },
  { id: 'src_guardian_business', title: 'The Guardian Business', feedUrl: 'https://www.theguardian.com/uk/business/rss', folder: 'Business' },
  { id: 'src_bbc_science', title: 'BBC Science', feedUrl: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml', folder: 'Science' },
];
