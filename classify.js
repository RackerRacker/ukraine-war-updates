// Keyword-based categorisation and location extraction.

const CATEGORIES = {
  frontline: {
    label: 'Frontline',
    words: ['front line', 'frontline', 'front-line', 'advance', 'advanced', 'captured', 'capture', 'liberated', 'recaptured',
      'encircle', 'assault', 'positions', 'battlefield', 'fighting', 'clashes', 'general staff', 'brigade', 'troops', 'defense lines',
      'combat', 'retreat', 'withdraw', 'foothold', 'infiltrat'],
  },
  offensive: {
    label: 'Offensives',
    words: ['offensive', 'counteroffensive', 'counter-offensive', 'push toward', 'breakthrough', 'incursion', 'operation in', 'major attack', 'mechanized'],
  },
  strikes: {
    label: 'Strikes & Attacks',
    words: ['missile', 'drone', 'drones', 'shahed', 'strike', 'struck', 'shelling', 'shelled', 'airstrike', 'air strike', 'bomb',
      'glide bomb', 'ballistic', 'attack on', 'attacked', 'explosion', 'air defense', 'air defence', 'shot down', 'intercept',
      'refinery', 'energy infrastructure', 'power grid', 'blackout', 'killed', 'injured', 'wounded', 'casualties'],
  },
  diplomacy: {
    label: 'Diplomacy',
    words: ['talks', 'negotiat', 'peace', 'ceasefire', 'cease-fire', 'truce', 'summit', 'diplomat', 'envoy', 'meeting with',
      'kremlin said', 'white house', 'state department', 'un security council', 'united nations', 'nato', 'foreign minister',
      'agreement', 'peace deal', 'peace plan', 'witkoff', 'lavrov', 'sybiha', 'istanbul', 'security guarantee', 'memorandum', 'prisoner exchange', 'prisoner swap', 'pows', 'prisoners of war'],
  },
  aid: {
    label: 'Aid & Sanctions',
    words: ['aid', 'sanction', 'package', 'weapons delivery', 'deliveries', 'patriot', 'f-16', 'himars', 'atacms', 'taurus', 'tomahawk',
      'military assistance', 'funding', 'billion', 'frozen assets', 'reparations loan', 'ramstein', 'defense industry', 'arms'],
  },
  humanitarian: {
    label: 'Humanitarian',
    words: ['civilian', 'civilians', 'evacuat', 'refugee', 'humanitarian', 'hospital', 'displaced', 'idp', 'idps',
      'heating', 'shelter', 'unhcr', 'ocha', 'unicef', 'red cross', 'icrc', 'world food', 'demining', 'landmine'],
  },
  crimes: {
    label: 'War Crimes & Justice',
    words: ['war crime', 'genocide', 'ethnic cleansing', 'crimes against humanity', 'deport', 'forcibly transferred', 'abduct',
      'filtration', 'torture', 'tortured', 'executed', 'execution of', 'summary execution', 'icc', 'international criminal court',
      'icj', 'tribunal', 'prosecutor', 'accountability', 'russification', 'passportization', 'lvova-belova', 'bring kids back',
      'children returned', 'returned children', 'commission of inquiry', 'mass grave', 'sexual violence'],
  },
  russia: {
    label: 'Inside Russia',
    words: ['moscow', 'belgorod', 'kursk', 'bryansk', 'russian economy', 'mobilization', 'mobilisation', 'kremlin critic',
      'russian region', 'inside russia', 'crimea', 'black sea fleet', 'novorossiysk'],
  },
};

const RELEVANCE = /ukrain|russia|kyiv|kremlin|zelensk|putin|donbas|donetsk|luhansk|crimea|kharkiv|zaporizh|kherson|odesa|moscow|nato/i;

// Places with coordinates, used for the hotspot map. Aliases cover common spellings.
const PLACES = [
  ['Kyiv', 50.45, 30.52, ['kyiv', 'kiev']],
  ['Kharkiv', 49.99, 36.23, ['kharkiv', 'kharkov']],
  ['Odesa', 46.48, 30.72, ['odesa', 'odessa']],
  ['Dnipro', 48.46, 35.04, ['dnipro ', 'dnipro,', 'dnipro.', 'dnipropetrovsk']],
  ['Zaporizhzhia', 47.84, 35.14, ['zaporizhzhia', 'zaporizhia', 'zaporozhye']],
  ['Kherson', 46.64, 32.62, ['kherson']],
  ['Mykolaiv', 46.97, 31.99, ['mykolaiv']],
  ['Sumy', 50.91, 34.80, ['sumy']],
  ['Chernihiv', 51.49, 31.29, ['chernihiv']],
  ['Lviv', 49.84, 24.03, ['lviv']],
  ['Poltava', 49.59, 34.55, ['poltava']],
  ['Kryvyi Rih', 47.91, 33.39, ['kryvyi rih']],
  ['Pokrovsk', 48.28, 37.18, ['pokrovsk']],
  ['Myrnohrad', 48.30, 37.27, ['myrnohrad']],
  ['Kostiantynivka', 48.53, 37.71, ['kostiantynivka', 'konstantinovka']],
  ['Kramatorsk', 48.72, 37.56, ['kramatorsk']],
  ['Sloviansk', 48.85, 37.60, ['sloviansk', 'slovyansk']],
  ['Druzhkivka', 48.62, 37.53, ['druzhkivka']],
  ['Chasiv Yar', 48.59, 37.84, ['chasiv yar']],
  ['Toretsk', 48.40, 37.85, ['toretsk']],
  ['Siversk', 48.87, 38.10, ['siversk']],
  ['Lyman', 48.99, 37.81, ['lyman']],
  ['Kupiansk', 49.71, 37.62, ['kupiansk', 'kupyansk']],
  ['Vovchansk', 50.29, 36.94, ['vovchansk']],
  ['Huliaipole', 47.66, 36.26, ['huliaipole', 'hulyaipole']],
  ['Orikhiv', 47.57, 35.79, ['orikhiv']],
  ['Velyka Novosilka', 47.84, 36.83, ['velyka novosilka']],
  ['Dobropillia', 48.47, 37.08, ['dobropillia']],
  ['Kurakhove', 47.98, 37.28, ['kurakhove']],
  ['Bakhmut', 48.59, 38.00, ['bakhmut']],
  ['Donetsk', 48.02, 37.80, ['donetsk city', 'occupied donetsk']],
  ['Luhansk', 48.57, 39.31, ['luhansk']],
  ['Mariupol', 47.10, 37.55, ['mariupol']],
  ['Melitopol', 46.84, 35.37, ['melitopol']],
  ['Enerhodar / ZNPP', 47.51, 34.59, ['enerhodar', 'zaporizhzhia nuclear', 'znpp']],
  ['Crimea', 45.00, 34.10, ['crimea', 'sevastopol']],
  ['Belgorod', 50.60, 36.59, ['belgorod']],
  ['Kursk', 51.73, 36.19, ['kursk']],
  ['Bryansk', 53.24, 34.36, ['bryansk']],
  ['Moscow', 55.75, 37.62, ['moscow']],
  ['Novorossiysk', 44.72, 37.77, ['novorossiysk']],
];

// Each keyword must start at a word boundary; partial stems like "negotiat" still match their endings.
const reEsc = w => w.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
for (const cat of Object.values(CATEGORIES)) cat.res = cat.words.map(w => new RegExp('\\b' + reEsc(w), 'i'));

function classify(text) {
  const scores = {};
  for (const [key, cat] of Object.entries(CATEGORIES)) {
    let s = 0;
    for (const re of cat.res) if (re.test(text)) s++;
    if (s) scores[key] = s;
  }
  const cats = Object.entries(scores).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  return cats.length ? cats.slice(0, 3) : ['general'];
}

function places(text) {
  const t = ' ' + text.toLowerCase() + ' ';
  return PLACES.filter(([, , , aliases]) => aliases.some(a => t.includes(a))).map(([name]) => name);
}

module.exports = {
  classify, places, RELEVANCE,
  CATEGORIES: Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, v.label])),
  PLACES: PLACES.map(([name, lat, lng]) => ({ name, lat, lng })),
};
