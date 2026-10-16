// News sources.
//   filter: true   keep only items that mention war-related terms (for general world feeds)
//   gnews: true    Google News search feed; titles end in " - Publisher"
//   category: x    always tag items from this feed with category x
//   label          name shown in the source-health list (defaults to name)
const gn = q => `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`;

module.exports = [
  // Ukrainian outlets
  { id: 'kyivindependent', name: 'Kyiv Independent', url: 'https://kyivindependent.com/news-archive/rss/' },
  { id: 'pravda', name: 'Ukrainska Pravda', url: 'https://www.pravda.com.ua/eng/rss/' },
  { id: 'ukrinform', name: 'Ukrinform', url: 'https://www.ukrinform.net/rss/block-lastnews' },
  { id: 'euromaidan', name: 'Euromaidan Press', url: 'https://euromaidanpress.com/feed/' },
  { id: 'kyivpost', name: 'Kyiv Post', url: 'https://www.kyivpost.com/feed', filter: true },

  // International outlets
  { id: 'guardian', name: 'The Guardian', url: 'https://www.theguardian.com/world/ukraine/rss' },
  { id: 'bbc', name: 'BBC', url: 'https://feeds.bbci.co.uk/news/world/europe/rss.xml', filter: true },
  { id: 'rferl', name: 'RFE/RL', url: gn('site:rferl.org Ukraine when:3d'), gnews: true, label: 'RFE/RL (via Google News)' },
  { id: 'dw', name: 'DW', url: 'https://rss.dw.com/rdf/rss-en-world', filter: true },
  { id: 'aljazeera', name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml', filter: true },
  { id: 'meduza', name: 'Meduza', url: 'https://meduza.io/rss/en/all', filter: true },

  // Analysis and official
  { id: 'isw', name: 'ISW', url: gn('site:understandingwar.org Russian offensive campaign assessment'), gnews: true, category: 'analysis', label: 'ISW assessments (via Google News)' },
  { id: 'ukmod', name: 'UK Ministry of Defence', url: 'https://www.gov.uk/search/news-and-communications.atom?keywords=ukraine&organisations%5B%5D=ministry-of-defence', category: 'aid' },
  { id: 'unnews', name: 'UN News', url: 'https://news.un.org/feed/subscribe/en/news/region/europe/feed/rss.xml', filter: true },

  // Topic searches
  { id: 'gnews', name: 'Google News', url: gn('Ukraine war when:2d'), gnews: true, label: 'Google News: war' },
  { id: 'gnews-front', name: 'Google News', url: gn('Ukraine front line OR offensive OR Pokrovsk OR Zaporizhzhia when:2d'), gnews: true, label: 'Google News: front' },
  { id: 'gnews-diplo', name: 'Google News', url: gn('Ukraine peace talks OR ceasefire OR negotiations when:3d'), gnews: true, label: 'Google News: diplomacy' },
  { id: 'gnews-crimes', name: 'Google News', url: gn('Ukraine "war crimes" OR genocide OR "deported children" OR "special tribunal" OR ICC when:7d'), gnews: true, category: 'crimes', label: 'Google News: war crimes' },
  { id: 'gnews-humanitarian', name: 'Google News', url: gn('Ukraine humanitarian OR evacuation OR displaced OR UNHCR OR OCHA when:5d'), gnews: true, label: 'Google News: humanitarian' },
];
