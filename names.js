// Odhad názvu obchodu z textu na fotke karty.
import { logoFor } from './logos.js';

/** Čo hľadať na karte a ako to zapísať. Viacslovné a presnejšie názvy sú pred kratšími. */
const KNOWN = [
  ['tesco', 'Tesco'], ['clubcard', 'Tesco'], ['lidl', 'Lidl'], ['kaufland', 'Kaufland'], ['billa', 'Billa'], ['coop jednota', 'COOP Jednota'], ['jednota', 'COOP Jednota'],
  ['terno', 'Terno'], ['dm drogerie', 'dm'], ['dm', 'dm'], ['teta', 'Teta'], ['rossmann', 'Rossmann'], ['101 drogerie', '101 Drogerie'], ['sephora', 'Sephora'], ['douglas', 'Douglas'],
  ['notino', 'Notino'], ['yves rocher', 'Yves Rocher'], ['dr max', 'Dr. Max'], ['drmax', 'Dr. Max'], ['benu', 'BENU'], ['ikea', 'IKEA'], ['h&m', 'H&M'], ['c&a', 'C&A'], ['zara', 'Zara'], ['reserved', 'Reserved'],
  ['lindex', 'Lindex'], ['new yorker', 'New Yorker'], ['pepco', 'Pepco'], ['kik', 'KiK'], ['deichmann', 'Deichmann'], ['ccc', 'CCC'], ['decathlon', 'Decathlon'], ['sportisimo', 'Sportisimo'],
  ['intersport', 'Intersport'], ['alza', 'Alza'], ['nay', 'NAY'], ['datart', 'Datart'], ['planeo', 'Planeo'], ['jysk', 'JYSK'], ['hornbach', 'Hornbach'], ['obi', 'OBI'], ['bauhaus', 'Bauhaus'],
  ['mountfield', 'Mountfield'], ['merkury market', 'Merkury Market'], ['panta rhei', 'Panta Rhei'], ['martinus', 'Martinus'], ['dracik', 'Dráčik'], ['tchibo', 'Tchibo'], ['costa', 'Costa'],
  ["mcdonald's", "McDonald's"], ['mcdonalds', "McDonald's"], ['kfc', 'KFC'], ['burger king', 'Burger King'], ['faxcopy', 'FaxCOPY'], ['shell', 'Shell'], ['action', 'Action'], ['slovnaft', 'Slovnaft'], ['omv', 'OMV'], ['orlen', 'Orlen'],
  ['metro', 'Metro'], ['biedronka', 'Biedronka'], ['brendon', 'Brendon'], ['feedo', 'Feedo'], ['humanic', 'Humanic'], ['kraj', 'KRAJ'],
  ['peek', 'Peek & Cloppenburg'], ['cloppenburg', 'Peek & Cloppenburg'], ['p&c', 'Peek & Cloppenburg'],
];

/** Texty tlačidiel a všeobecné popisy, ktoré nie sú názvom obchodu. */
const IGNORED = new Set(['hotovo', 'spat', 'upravit', 'zdielat', 'zrusit', 'zavriet', 'ulozit', 'hladat', 'viac', 'menu', 'domov', 'nastavenia', 'profil', 'ucet', 'moj ucet',
  'done', 'back', 'edit', 'share', 'cancel', 'close', 'save', 'search', 'more', 'home', 'settings', 'profile', 'wallet', 'add', 'vitajte', 'ahoj', 'dobry den',
  'karty', 'karta', 'moje karty', 'moja karta', 'vsetky karty', 'nova karta', 'vernostna karta', 'vernostne karty', 'zakaznicka karta', 'digitalna karta',
  'klubova karta', 'cislo karty', 'cislo', 'ciarovy kod', 'qr kod', 'kod', 'naposledy pouzita', 'naposledy pouzite', 'pridat kartu',
  'cards', 'card', 'my cards', 'my card', 'loyalty card', 'loyalty cards', 'card number', 'member', 'barcode', 'scan',
  'body', 'kupony', 'moje kupony', 'tvoje kupony', 'zlavy', 'ponuky', 'letaky', 'obchody', 'predajne', 'poznamky', 'detail', 'detaily', 'podrobnosti', 'spravovat', 'upravit kartu', 'zmazat kartu', 'odstranit kartu', 'fotografie', 'suvisiace ponuky', 'novy', 'nove',
  'details', 'manage', 'edit card', 'delete card', 'notes', 'photos', 'related offers', 'new', 'points', 'coupons', 'offers',
  'lte', 'wifi', 'safari', 'ukazat cislo vo velkom']);

/** Názov obchodu, ktorému patrí logo. */
export const nameOfLogo = (logo) => KNOWN.find(([, name]) => logoFor(name) === logo)?.[1] ?? null;

/** Malé písmená bez diakritiky a interpunkcie, na porovnávanie. */
export const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, "'").toLowerCase().replace(/[^\p{L}\p{N}&']+/gu, ' ').trim();

/** Líšia sa slová najviac jedným písmenom? Pri dlhých názvoch tak nevadí jedna chyba čítania. */
export function almostSame(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  let j = 0;
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j += 1;
  return Math.max(a.length, b.length) - i - j <= 1;
}

function knownIn(text) {
  const words = plain(text).split(' ');
  for (const [find, name] of KNOWN) if (` ${words.join(' ')} `.includes(` ${find} `)) return name;
  for (const [find, name] of KNOWN) if (find.length >= 6 && !find.includes(' ') && words.some((word) => almostSame(word, find))) return name;
  return null;
}

/** Známy obchod v prečítaných riadkoch, väčšie písmo má prednosť. */
export function knownName(lines) {
  for (const line of [...lines].sort((a, b) => b.height - a.height)) { const name = knownIn(line.text); if (name) return name; }
  return null;
}

const isIgnored = (text) => IGNORED.has(text) || (text.length >= 8 && [...IGNORED].some((word) => word.length >= 8 && almostSame(word, text)));

/** Text upravený na názov, alebo null, keď to názov byť nemôže. */
function tidy(text) {
  const name = text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}!&]+$/gu, '').replace(/\s+/g, ' ');
  const letters = name.match(/\p{L}/gu)?.length ?? 0;
  const digits = name.match(/\p{N}/gu)?.length ?? 0;
  if (letters < 3 || digits * 2 > letters || name.length > 30 || name.split(' ').length > 4) return null;
  if (/[@|\\{}<>=_%€]|:\/\//.test(name) || isIgnored(plain(name))) return null;
  return name;
}

/**
 * Najpravdepodobnejší názov, alebo null. Radšej nič ako nezmysel.
 * @param lines riadky { text, confidence 0–100, top a height od 0 do 1 }
 * @param isScreenshot vysoký obrázok má hore hodiny a stav batérie
 */
export function guessName(lines, isScreenshot) {
  const visible = lines.filter((line) => !(isScreenshot && line.top < 0.045)).sort((a, b) => b.height - a.height);
  const known = knownName(visible);
  if (known) return known;
  let best = null;
  for (const line of visible) {
    if (line.confidence < 80 || line.top > 0.6) continue; // názov býva hore, nad kódom
    const name = tidy(line.text);
    if (name && (!best || line.height > best.height)) best = { name, height: line.height };
  }
  return best?.name ?? null;
}
