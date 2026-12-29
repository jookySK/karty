// Karty v pamäti prehliadača. Nikam sa neposielajú.
import { KINDS } from './codes.js';

export const COLORS = {
  violet: 'Fialová', pink: 'Ružová', orange: 'Oranžová', yellow: 'Žltá', lime: 'Limetková', green: 'Zelená', sky: 'Bledomodrá', blue: 'Modrá',
};

const plain = (text) => text.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const byName = (a, b) => a.name.localeCompare(b.name, 'sk', { numeric: true, sensitivity: 'base' });
const lastTime = (card) => card.lastUsed ?? card.added;
const valid = (card) => card && typeof card.id === 'string' && typeof card.name === 'string' && typeof card.number === 'string'
  && Object.hasOwn(KINDS, card.kind) && Object.hasOwn(COLORS, card.color) && Number.isFinite(card.added);

export class CardStore {
  constructor(storage, key = 'karty') {
    this.storage = storage;
    this.key = key;
    this.problem = null;
    this.reload();
  }

  reload() {
    this.cards = [];
    let text = null;
    try { text = this.storage.getItem(this.key); } catch { this.problem = 'Prehliadač nedovolil načítať karty.'; }
    if (text === null) return;
    try {
      const cards = JSON.parse(text);
      if (!Array.isArray(cards) || !cards.every(valid)) throw new Error('neplatné dáta');
      this.cards = cards;
    } catch {
      // Poškodené dáta odložíme, aby ich ďalšie uloženie neprepísalo.
      try { this.storage.setItem(`${this.key}-poskodene-${Date.now()}`, text); } catch { /* nie je miesto */ }
      this.problem = 'Uložené karty sa nedajú prečítať. Pôvodné dáta sme odložili.';
    }
  }

  find(id) { return this.cards.find((card) => card.id === id); }
  sorted(order = 'recent') {
    return [...this.cards].sort((a, b) => (order === 'recent' && lastTime(b) - lastTime(a)) || byName(a, b));
  }
  search(text) {
    const query = plain(text);
    const rank = (card) => (plain(card.name).startsWith(query) ? 0 : 1);
    return this.sorted('name').filter((card) => plain(card.name).includes(query)).sort((a, b) => rank(a) - rank(b));
  }
  duplicate(number, except) { return this.cards.find((card) => card.number === number && card.id !== except); }
  leastUsedColor(more = []) {
    const count = (color) => [...this.cards, ...more].filter((card) => card.color === color).length;
    return Object.keys(COLORS).reduce((best, color) => (count(color) < count(best) ? color : best));
  }

  save(card) {
    return this.#write(this.find(card.id) ? this.cards.map((old) => (old.id === card.id ? card : old)) : [...this.cards, card]);
  }
  /** Pridá všetky karty naraz, alebo pri chybe žiadnu. */
  addAll(cards) { return this.#write([...this.cards, ...cards]); }
  /** Zmení sa pri každej úprave kariet, nie pri ich použití. */
  signature() { return JSON.stringify(this.cards.map(({ lastUsed, ...card }) => card).sort((a, b) => (a.id < b.id ? -1 : 1))); }
  delete(id) { return this.#write(this.cards.filter((card) => card.id !== id)); }
  markUsed(id, time = Date.now()) {
    const card = this.find(id);
    return card ? this.save({ ...card, lastUsed: time }) : false;
  }

  #write(cards) {
    try {
      this.storage.setItem(this.key, JSON.stringify(cards));
      this.cards = cards;
      return true;
    } catch {
      this.problem = 'Zmena sa neuložila. Skontroluj voľné miesto v telefóne a či nemáš súkromné okno.';
      return false;
    }
  }
}

// MARK: Záloha

export const backupText = (cards, time = Date.now()) => JSON.stringify({ app: 'karty', version: 1, created: new Date(time).toISOString(), cards }, null, 1);

/** Názov skratky v appke Skratky, ktorá zálohu uloží na iCloud Drive. */
export const SHORTCUT = 'Karty';
/** Hotová skratka na pridanie. Obsahuje iba nastavenie ukladania, žiadne karty. */
export const SHORTCUT_LINK = 'https://www.icloud.com/shortcuts/71883f8b220647599888f3535be38417';
/** Adresa, ktorá skratke odovzdá celú zálohu. Ostáva v telefóne, nikam sa neposiela. */
export const shortcutURL = (cards, time = Date.now()) => `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT)}&input=text&text=${encodeURIComponent(JSON.stringify(JSON.parse(backupText(cards, time))))}`;

/** Karty zo súboru zálohy, alebo null, keď to nie je naša záloha. */
export function readBackup(text) {
  try {
    const backup = JSON.parse(text);
    return backup?.app === 'karty' && Array.isArray(backup.cards) && backup.cards.every(valid) ? backup.cards : null;
  } catch { return null; }
}

/** Čo zo zálohy chýba. Karty v telefóne sa nikdy neprepíšu. */
export function missingCards(backup, cards) {
  const have = new Set(cards.map((card) => card.number));
  const ids = new Set(cards.map((card) => card.id));
  return backup.filter((card) => {
    if (have.has(card.number) || ids.has(card.id)) return false;
    have.add(card.number); ids.add(card.id);
    return true;
  });
}

/** Medzery a pomlčky z číselného kódu neukladáme, iný text nemeníme. */
export function cleanNumber(text) {
  const compact = text.replace(/[\s-]/g, '');
  return /^\d+$/.test(compact) ? compact : text.trim();
}

export function printedNumber(number) {
  if (/^\d{13}$/.test(number)) return `${number[0]} ${number.slice(1, 7)} ${number.slice(7)}`;
  if (/^\d{8}$/.test(number)) return `${number.slice(0, 4)} ${number.slice(4)}`;
  return number;
}

/** Riadky na zobrazenie vo veľkom, bez delenia uprostred skupiny. */
export function largeRows(number) {
  if (/^\d+$/.test(number)) {
    const groups = number.match(/\d{1,3}(?=(\d{3})*$)/g);
    const rows = groups.length % 2 ? [groups.shift()] : [];
    while (groups.length) rows.push(groups.splice(0, 2).join(' '));
    return rows;
  }
  return (number.replace(/\s/g, '').match(/\p{L}+[^\p{L}\p{N}]*|\p{N}+[^\p{L}\p{N}]*|[^\p{L}\p{N}]+/gu) ?? [])
    .flatMap((run) => { const all = [...run]; return all.length <= 8 ? [run] : Array.from({ length: Math.ceil(all.length / 6) }, (_, i) => all.slice(i * 6, i * 6 + 6).join('')); });
}

/** Koľko názvov ešte chýba, napríklad „Chýbajú 2 názvy“. */
export function missingLabel(n) { return n === 1 ? 'Chýba 1 názov' : n >= 2 && n <= 4 ? `Chýbajú ${n} názvy` : `Chýba ${n} názvov`; }
export function countLabel(n) { return n === 1 ? '1 karta' : n >= 2 && n <= 4 ? `${n} karty` : `${n} kariet`; }
