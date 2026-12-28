import { KINDS, encode, problem, guessKind, ridges, runs, findBars } from './codes.js';
import { CardStore, COLORS, cleanNumber, printedNumber, largeRows, countLabel, missingLabel, backupText, readBackup, missingCards, SHORTCUT, shortcutURL } from './store.js';
import { findQR } from './qr.js';
import { logoFor } from './logos.js';
import { NameReader } from './ocr.js';

const VERSION = 15; // rovnaké číslo ako CACHE v sw.js

const app = document.getElementById('app');
const store = new CardStore(localStorage);
let photoTop; // kde na nej začína kód
let photo = null; // adresa fotky, z ktorej je draft, aby sa z nej dal opísať názov
let draft = null; // karta zo skenera alebo z fotky, kým ju človek neuloží
let chosen = null; // viac fotiek vybraných naraz
let query = '';
let cleanup = () => {};

// MARK: Pomôcky

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === false || value == null) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== 'list') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((child) => child != null && child !== false));
  return node;
}

function svg(tag, attributes, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

const PATHS = {
  close: 'M5 5l14 14M19 5L5 19', back: 'M15 4l-8 8 8 8', plus: 'M12 4v16M4 12h16', check: 'M4 13l5 5L20 7',
  edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', search: 'M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.5 15.5L21 21',
  number: 'M9 4L7 20M17 4l-2 16M4 9h17M3 15h17', copy: 'M9 9h11v12H9zM5 15H4V3h11v2',
  keyboard: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M8 14h8', photo: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5M16 9h.01',
};
const icon = (name) => svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, svg('path', { d: PATHS[name] }));
const roundButton = (name, label, onclick) => h('button', { type: 'button', className: 'glass round', 'aria-label': label, onclick }, icon(name));
const wideButton = (name, label, onclick, style = '') => h('button', { type: 'button', className: `glass wide ${style}`, onclick }, name && icon(name), h('span', {}, label));
const ambience = (color) => h('div', { className: `ambience ${color}` });

function ridgesView(number) {
  const bars = ridges(number);
  return svg('svg', { class: 'ridges', viewBox: `0 0 ${bars.length} 1`, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    ...runs(bars).map(([x, width]) => svg('rect', { x, y: 0, width, height: 1, fill: 'url(#ridge)' })));
}

/** Kód kreslíme na celé pixely displeja, aby ho čítačka prečítala. */
function codeView(card, height, square) {
  const rows = encode(card.number, card.kind);
  if (!rows) return h('p', {}, 'Kód sa nedá zobraziť. Ukáž číslo karty.');
  const canvas = h('canvas', { role: 'img', 'aria-label': `Kód karty ${card.name}, ${KINDS[card.kind]}` });
  const draw = () => {
    const box = canvas.parentElement;
    if (!box) return;
    const style = getComputedStyle(box);
    const space = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const scale = devicePixelRatio || 1;
    const limit = Math.min(space, rows.length > 1 ? square : card.kind === 'ean8' ? 220 : Infinity);
    const module = Math.max(1, Math.floor((limit * scale) / rows[0].length));
    canvas.width = rows[0].length * module;
    canvas.height = rows.length > 1 ? rows.length * module : Math.round(height * scale);
    canvas.style.width = `${canvas.width / scale}px`;
    canvas.style.height = `${canvas.height / scale}px`;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#000';
    const rowHeight = canvas.height / rows.length;
    rows.forEach((row, y) => runs(row).forEach(([x, width]) => context.fillRect(x * module, y * rowHeight, width * module, rowHeight)));
  };
  queueMicrotask(draw);
  addEventListener('resize', draw);
  onLeave(() => removeEventListener('resize', draw));
  return canvas;
}

function onLeave(action) { const before = cleanup; cleanup = () => { before(); action(); }; }

function ask({ title, text, action, danger, cancel = danger }) {
  return new Promise((resolve) => {
    const finish = (value) => { dialog.close(); dialog.remove(); resolve(value); };
    const dialog = h('dialog', { 'aria-labelledby': 'dialog-title', oncancel: (event) => { event.preventDefault(); finish(false); } },
      h('h2', { id: 'dialog-title' }, title), h('p', {}, text),
      h('button', { type: 'button', className: `wide ${danger ? 'danger' : ''}`, onclick: () => finish(true) }, action),
      cancel && h('button', { type: 'button', className: 'wide', onclick: () => finish(false) }, typeof cancel === 'string' ? cancel : 'Zrušiť'));
    document.body.append(dialog);
    dialog.showModal();
  });
}

function reportProblem() {
  if (!store.problem) return;
  const text = store.problem;
  store.problem = null;
  ask({ title: 'Niečo sa nepodarilo', text, action: 'OK' });
}

// MARK: Navigácia

const depth = () => history.state?.depth ?? 0;
function go(path) { history.pushState({ depth: depth() + 1 }, '', `#${path}`); render(); }
function replace(path) { history.replaceState({ depth: depth() }, '', `#${path}`); render(); }
/** O krok späť, alebo na nadradenú obrazovku, keď sa stránka otvorila priamo. */
function up(parent) { if (depth() > 0) history.back(); else replace(parent); }
function home() { if (depth() > 0) history.go(-depth()); else replace('/'); }
addEventListener('popstate', render);
// Zmena v inom okne tej istej aplikácie.
addEventListener('storage', (event) => { if (event.key === store.key) { store.reload(); if (!location.hash.match(/upravit|nova|pridat|hromadne/)) render(); } });

let newVersion = false; // stiahnutá nová verzia čaká, kým sa nič neupravuje

function render() {
  cleanup();
  cleanup = () => {};
  document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());
  const [section = '', id, page] = location.hash.replace(/^#\/?/, '').split('/');
  const card = section === 'karta' && store.find(id);
  let view;
  if (card && page === 'cislo') view = numberView(card);
  else if (card && page === 'upravit') view = editorView(card, false);
  else if (card) view = detailView(card);
  else if (section === 'zaloha') view = shortcutView();
  else if (section === 'pridat') view = scannerView();
  else if (section === 'nova') view = editorView(draft ?? emptyCard(), true);
  else if (section === 'hromadne' && chosen) view = batchView(chosen);
  else { if (newVersion) { location.reload(); return; } view = homeView(); }
  if (section !== 'hromadne') chosen = null;
  if (section !== 'nova') { draft = null; if (photo) URL.revokeObjectURL(photo); photo = null; }
  app.replaceChildren(view);
  scrollTo(0, 0);
  const heading = app.querySelector('h1');
  if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  reportProblem();
}

const emptyCard = (code = { text: '', kind: 'ean13' }) => ({ id: newID(), name: '', number: code.text, kind: code.kind, color: store.leastUsedColor(), added: Date.now() });
// randomUUID existuje iba na https.
const newID = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

// MARK: Zoznam

const logoImage = (name) => { const logo = logoFor(name); return logo && h('img', { className: 'logo', src: `logos/${logo}.png`, alt: '' }); };
// Biela plocha, aby bolo logo vidno na každej farbe karty.
const logoPlate = (name) => { const image = logoImage(name); return image && h('span', { className: 'plate' }, image); };
const tile = (card) => h('li', {}, h('button', { type: 'button', className: `card tile ${card.color}`, onclick: () => go(`/karta/${card.id}`) },
  ridgesView(card.number), h('span', { className: 'name' }, card.name), logoPlate(card.name)));
const grid = (cards) => h('ul', { className: 'grid', role: 'list' }, cards.map(tile));

/** Nadpis s číslom verzie, aby bolo vidno, že sa appka aktualizovala. */
const homeTitle = () => h('div', { className: 'home-title' }, h('h1', {}, 'Karty'), h('span', { className: 'dim small' }, `Verzia ${VERSION}`));

function homeView() {
  if (!store.cards.length) return emptyView();
  const recent = store.sorted()[0];
  const content = h('div', { className: 'screen' });
  const fill = () => content.replaceChildren(...(query.trim() ? results() : overview(recent, fill)).filter(Boolean));
  const input = h('input', {
    type: 'search', placeholder: 'Hľadať kartu', 'aria-label': 'Hľadať kartu', value: query, autocomplete: 'off', enterKeyHint: 'search',
    oninput: () => { query = input.value; fill(); scrollTo(0, 0); },
    onkeydown: (event) => { if (event.key === 'Enter') input.blur(); },
  });
  fill();
  followKeyboard();
  return h('main', {}, ambience(recent.color), content,
    h('div', { className: 'dock' }, h('label', { className: 'glass search' }, icon('search'), input), roundButton('plus', 'Pridať kartu', () => go('/pridat'))));
}

function overview(recent, refresh) {
  let order = 'recent';
  try { order = localStorage.getItem('karty-poradie') ?? order; } catch { /* ostane predvolené */ }
  const select = h('select', {
    'aria-label': 'Zoradiť',
    onchange: () => { try { localStorage.setItem('karty-poradie', select.value); } catch { /* len do zatvorenia */ } refresh(); },
  }, h('option', { value: 'recent' }, 'Naposledy použité'), h('option', { value: 'name' }, 'Podľa názvu'));
  select.value = order === 'name' ? 'name' : 'recent';
  return [
    homeTitle(),
    backupReminder(refresh),
    h('button', { type: 'button', className: `card featured ${recent.color}`, onclick: () => go(`/karta/${recent.id}`) },
      ridgesView(recent.number),
      h('span', { className: 'head' }, h('span', { className: 'name' }, recent.name), logoPlate(recent.name) || h('span', {}, recent.lastUsed ? 'Naposledy použitá' : 'Nová karta')),
      h('span', { className: 'code' }, codeView(recent, 92, 180), h('span', { className: 'number small' }, printedNumber(recent.number)))),
    h('div', { className: 'section' }, h('h2', {}, 'Všetky karty'), select),
    grid(store.sorted(select.value)),
    backupView(refresh),
  ];
}

// MARK: Záloha

const BACKUP = 'karty-zaloha';
const backupState = () => { try { return JSON.parse(localStorage.getItem(BACKUP)) ?? {}; } catch { return {}; } };
const setBackupState = (change) => { try { localStorage.setItem(BACKUP, JSON.stringify({ ...backupState(), ...change })); } catch { /* pripomenieme znova */ } };
const isBackedUp = () => backupState().signature === store.signature();
const DAY = 86400000;

/** Webová aplikácia nesmie zapisovať súbory sama, preto stačí jedno ťuknutie a zvyšok urobí systém. */
function backUp(refresh) { if (backupState().shortcut) backUpByShortcut(); else backUpToFile(refresh); }

/** Skratky nám výsledok neoznámia. Zálohu preto uznáme, až keď sa appka naozaj prepla a človek sa vrátil. */
function backUpByShortcut() {
  const time = Date.now();
  setBackupState({ sent: { signature: store.signature(), time } });
  location.href = shortcutURL(store.cards, time);
}
function leftForShortcut() {
  const { sent } = backupState();
  // Neskoršie zatvorenie appky už so zálohou nesúvisí, napríklad keď človek otvorenie Skratiek odmietol.
  if (sent && !sent.left) setBackupState({ sent: Date.now() - sent.time < 10000 ? { ...sent, left: true } : null });
}
async function backFromShortcut() {
  const { sent, shortcut } = backupState();
  if (!sent?.left || document.visibilityState !== 'visible') return;
  setBackupState({ sent: null });
  // Prvýkrát sa opýtame, potom skratke veríme. Keď zlyhá, chybu ukáže appka Skratky.
  if (!shortcut && !await ask({ title: 'Uložila sa záloha?', text: 'V Súboroch na iCloud Drive má byť v priečinku Skratky súbor Karty.', action: 'Áno, uložila sa', cancel: 'Nie' })) return;
  setBackupState({ shortcut: true, signature: sent.signature, time: sent.time });
  if (location.hash === '#/zaloha') up('/'); else if (!/upravit|nova|pridat|hromadne/.test(location.hash)) render();
}
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') leftForShortcut(); else backFromShortcut(); });

const STEPS = [
  ['Ťukni dole na ', 'Otvoriť Skratky', '. Otvorí sa nová prázdna skratka.'],
  ['Vyhľadaj akciu ', 'Uložiť súbor', ' a ťukni na ňu.'],
  ['Podrž prst na modrom slove ', 'Súbor', ' a vyber Vstup skratky.'],
  ['Ťukni na modrú šípku a vypni ', 'Opýtať sa na miesto uloženia', '.'],
  ['Do poľa Podcesta napíš ', 'Karty.txt', '.'],
  ['Zapni ', 'Prepísať súbor, ak existuje', '.'],
  ['Hore ťukni na názov skratky, zvoľ Premenovať a napíš ', SHORTCUT, '.'],
  ['Vráť sa sem a ťukni na ', 'Vyskúšať zálohu', '. Keď sa Skratky opýtajú na povolenie, zvoľ Vždy povoliť. Späť sa dostaneš ťuknutím na Karty vľavo hore.'],
];

function shortcutView() {
  const on = backupState().shortcut;
  return h('main', {}, ambience('sky'), h('div', { className: 'screen' },
    h('div', { className: 'bar' }, roundButton('back', 'Späť', () => up('/'))),
    h('h1', {}, 'Záloha na iCloud'),
    h('p', { className: 'dim' }, on ? 'Zapnutá. Po ťuknutí na Zálohovať uloží skratka karty na iCloud Drive, do súboru Karty v priečinku Skratky.'
      : 'Raz si v appke Skratky vytvoríš skratku. Potom stačí ťuknúť na Zálohovať a karty sa uložia na iCloud Drive, bez vyberania priečinka.'),
    h('div', { className: 'tip' }, h('strong', {}, 'Vždy sa uloží len posledná záloha'),
      h('span', { className: 'dim small' }, 'Nová prepíše predchádzajúcu. Ak máš v novom telefóne staršiu zálohu, najprv z nej karty obnov.')),
    h('ol', { className: 'steps' }, STEPS.map(([before, bold, after]) => h('li', {}, before, h('strong', {}, bold), after))),
    wideButton(null, 'Otvoriť Skratky', () => { location.href = 'shortcuts://create-shortcut'; }, on ? '' : 'prominent'),
    store.cards.length > 0 && wideButton(null, 'Vyskúšať zálohu', backUpByShortcut),
    wideButton(null, 'Uložiť do súboru', () => backUpToFile(() => up('/'))),
    on && wideButton(null, 'Nepoužívať skratku', () => { setBackupState({ shortcut: false }); up('/'); })));
}

async function backUpToFile(refresh) {
  const signature = store.signature();
  const time = Date.now();
  const file = new File([backupText(store.cards, time)], `karty-zaloha-${new Date(time).toLocaleDateString('sv')}.json`, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] }) && isAppleMobile()) await navigator.share({ files: [file] });
    else {
      const url = URL.createObjectURL(file);
      h('a', { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  } catch (error) {
    if (error.name !== 'AbortError') ask({ title: 'Zálohu sa nepodarilo uložiť', text: 'Skús to znova.', action: 'OK' });
    return;
  }
  setBackupState({ signature, time });
  refresh();
}

function restoreButton(label, style = '') {
  const file = h('input', {
    type: 'file', accept: '.json,.txt,application/json,text/plain', className: 'hidden restore', tabIndex: -1, 'aria-hidden': 'true',
    onchange: async () => {
      const chosenFile = file.files[0];
      file.value = '';
      if (!chosenFile) return;
      const backup = readBackup(await chosenFile.text().catch(() => ''));
      if (!backup) { ask({ title: 'Toto nie je záloha Kariet', text: 'Vyber súbor Karty alebo súbor, ktorý sa začína na karty-zaloha.', action: 'OK' }); return; }
      const cards = missingCards(backup, store.cards);
      if (!cards.length) { ask({ title: 'Nič nechýba', text: 'Všetky karty zo zálohy už v telefóne máš.', action: 'OK' }); return; }
      if (!await ask({ title: `Obnoviť ${countLabel(cards.length)}?`, text: 'Pridajú sa k tým, ktoré už máš. Žiadna sa neprepíše.', action: 'Obnoviť', cancel: true })) return;
      if (!store.addAll(cards)) { reportProblem(); return; }
      navigator.storage?.persist?.().catch(() => {});
      // Keď telefón obsahuje presne to, čo záloha, netreba ju hneď pripomínať.
      if (store.cards.length === backup.length) setBackupState({ signature: store.signature(), time: Date.now() });
      render();
    },
  });
  return [file, wideButton(null, label, () => file.click(), style)];
}

function backupReminder(refresh) {
  const { later = 0 } = backupState();
  if (isBackedUp() || Date.now() < later) return null;
  return h('div', { className: 'tip' }, h('strong', {}, backupState().time ? 'Karty sa od poslednej zálohy zmenili' : 'Karty ešte nemajú zálohu'),
    h('span', { className: 'dim small' }, backupState().shortcut ? 'Stačí jedno ťuknutie, skratka ich uloží na iCloud Drive.' : 'Sú iba v tomto telefóne. Ulož si ich do Súborov na iCloud Drive.'),
    h('div', { className: 'pair' }, wideButton(null, 'Zálohovať', () => backUp(refresh), 'prominent'),
      wideButton(null, 'Neskôr', () => { setBackupState({ later: Date.now() + 7 * DAY }); refresh(); })));
}

function backupView(refresh) {
  const { time } = backupState();
  const when = time && new Date(time).toLocaleDateString('sk-SK', { day: 'numeric', month: 'long', year: 'numeric' });
  const text = !time ? 'Zatiaľ bez zálohy.' : `Posledná záloha: ${when}.${isBackedUp() ? '' : ' Odvtedy sa karty zmenili.'}`;
  return h('section', {}, h('h2', {}, 'Záloha'), h('p', { className: 'dim small' }, text),
    h('div', { className: 'pair' }, wideButton(null, 'Zálohovať', () => backUp(refresh)), ...restoreButton('Obnoviť')),
    isAppleMobile() && wideButton(null, backupState().shortcut ? 'Záloha na iCloud je zapnutá' : 'Nastaviť zálohu na iCloud', () => go('/zaloha')));
}

function results() {
  const found = store.search(query);
  if (found.length) return [h('h1', { role: 'status' }, countLabel(found.length)), grid(found)];
  return [h('h1', { role: 'status' }, 'Nič sme nenašli'), h('p', { className: 'dim' }, 'Skús iný názov alebo si túto kartu pridaj.'),
    h('div', {}, wideButton('plus', 'Pridať kartu', () => go('/pridat'), 'prominent'))];
}

/** iOS klávesnica prekrýva prvky pripnuté dole, preto ich posunieme nad ňu. */
function followKeyboard() {
  const view = window.visualViewport;
  if (!view) return;
  const move = () => {
    const hidden = innerHeight - view.height - view.offsetTop;
    document.documentElement.style.setProperty('--keyboard', `${hidden > 80 && view.scale === 1 ? hidden : 0}px`);
  };
  move();
  view.addEventListener('resize', move);
  view.addEventListener('scroll', move);
  onLeave(() => { view.removeEventListener('resize', move); view.removeEventListener('scroll', move); document.documentElement.style.removeProperty('--keyboard'); });
}

const isInstalled = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isAppleMobile = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function emptyView() {
  const sample = (color, number) => h('div', { className: `card ${color}` }, ridgesView(number));
  return h('main', {}, ambience('green'), h('div', { className: 'screen empty' },
    homeTitle(),
    h('div', { className: 'fan', 'aria-hidden': 'true' }, sample('yellow', '2907681432053'), sample('pink', '2944108263173'), sample('green', '2910473055828')),
    h('div', { className: 'center' }, h('h2', {}, 'Pridaj si prvú kartu'), h('p', { className: 'dim' }, 'Naskenuj kód z plastovej karty. Pri pokladni ho potom ukážeš z telefónu.')),
    isAppleMobile() && !isInstalled() && h('div', { className: 'tip' }, h('strong', {}, 'Najprv si daj Karty na plochu'),
      h('span', { className: 'dim small' }, 'V Safari otvor ponuku vedľa adresy, zvoľ Zdieľať, rozbaľ ďalšie možnosti a ťukni na Pridať na plochu. Karty pridané tu v prehliadači sa do aplikácie na ploche neprenesú.')),
    restoreButton('Obnoviť zo zálohy')),
  h('div', { className: 'dock stack' }, wideButton(null, 'Naskenovať kartu', () => go('/pridat'), 'prominent'), wideButton(null, 'Zadať číslo ručne', () => go('/nova'))));
}

// MARK: Karta pri pokladni

let lastShown = null;
function detailView(card) {
  // Návrat z čísla alebo úpravy nie je nové použitie.
  if (lastShown !== card.id) { store.markUsed(card.id); lastShown = card.id; }
  keepAwake();
  return h('main', {}, ambience(card.color), h('div', { className: 'screen' },
    h('div', { className: 'bar' }, roundButton('close', 'Zavrieť', () => { lastShown = null; up('/'); }), roundButton('edit', 'Upraviť kartu', () => go(`/karta/${card.id}/upravit`))),
    h('h1', {}, card.name),
    h('div', { className: 'code panel' }, logoImage(card.name), codeView(card, 170, 260), h('p', { className: 'number' }, printedNumber(card.number))),
    h('p', { className: 'dim small' }, 'Ak čítačka kód nevidí, zvýš jas displeja.')),
  h('div', { className: 'dock' }, wideButton('number', 'Ukázať číslo vo veľkom', () => go(`/karta/${card.id}/cislo`))));
}

function numberView(card) {
  keepAwake();
  const label = h('span', { role: 'status' }, 'Kopírovať číslo');
  const button = h('button', {
    type: 'button', className: 'glass wide',
    onclick: async () => {
      try { await navigator.clipboard.writeText(card.number); label.textContent = 'Skopírované'; button.firstChild.replaceWith(icon('check')); } catch { label.textContent = 'Nepodarilo sa skopírovať'; }
    },
  }, icon('copy'), label);
  return h('main', {}, ambience(card.color), h('div', { className: 'screen' },
    h('div', { className: 'bar' }, roundButton('back', 'Späť', () => up(`/karta/${card.id}`))),
    h('h1', {}, card.name),
    h('div', { className: 'code panel rows', role: 'img', 'aria-label': `Číslo karty ${largeRows(card.number).join(', ')}` }, largeRows(card.number).map((row) => h('span', {}, row))),
    h('p', { className: 'dim' }, 'Ukáž displej pri pokladni alebo číslo nadiktuj.')),
  h('div', { className: 'dock' }, button));
}

/** Kým je karta otvorená, displej nezhasne. */
function keepAwake() {
  let lock = null;
  let active = true;
  const request = async () => {
    if (document.visibilityState !== 'visible') return;
    try { lock = await navigator.wakeLock?.request('screen'); if (!active) lock?.release(); } catch { /* šetrenie batérie to môže odmietnuť */ }
  };
  request();
  document.addEventListener('visibilitychange', request);
  onLeave(() => { active = false; document.removeEventListener('visibilitychange', request); lock?.release(); });
}

// MARK: Formulár

function editorView(original, isNew) {
  let kindChosen = original.number !== '';
  let color = original.color;
  const name = h('input', { value: original.name, placeholder: 'Názov', autocomplete: 'off', enterKeyHint: 'done', maxLength: 60, oninput: update });
  const number = h('input', { value: original.number, placeholder: 'Pod kódom na karte', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, enterKeyHint: 'done', oninput: () => { if (!kindChosen) kind.value = guessKind(cleanNumber(number.value)); update(); } });
  const kind = h('select', { onchange: () => { kindChosen = true; update(); } }, Object.entries(KINDS).map(([value, title]) => h('option', { value }, title)));
  kind.value = original.kind;
  const previewName = h('span', { className: 'name' });
  const preview = h('div', { 'aria-hidden': 'true' });
  const hint = h('p', { className: 'hint', role: 'status' });
  const save = h('button', { type: 'submit', className: 'glass text' }, 'Uložiť');
  const reading = h('p', { className: 'hint', role: 'status' });
  if (isNew && photo && !original.name) {
    const reader = new NameReader();
    let active = true;
    let touched = false;
    name.addEventListener('input', () => { touched = true; });
    onLeave(() => { active = false; reader.close(); });
    reading.textContent = 'Čítam názov z obrázka…';
    reader.read(photo, photoTop).catch(() => undefined).then((found) => {
      reader.close();
      if (!active) return;
      if (touched) { reading.textContent = 'Obrázok, z ktorého je kód:'; return; }
      reading.textContent = found ? 'Názov sme prečítali z obrázka. Skontroluj ho.' : found === undefined ? 'Čítanie názvov sa nepodarilo spustiť. Skontroluj pripojenie, alebo názov opíš.' : 'Názov sme na obrázku nenašli. Opíš ho podľa neho.';
      if (found) { name.value = found; update(); }
    });
  }
  const glow = ambience(color);
  const close = () => up(isNew ? '/' : `/karta/${original.id}`);

  const result = () => ({ ...original, name: name.value.trim(), number: cleanNumber(number.value), kind: kind.value, color });
  function update() {
    const card = result();
    const trouble = card.number && problem(card.number, card.kind);
    const twin = card.number && store.duplicate(card.number, card.id);
    const text = trouble || (twin ? `Toto číslo už máš na karte ${twin.name}.` : '');
    if (hint.textContent !== text) hint.textContent = text;
    save.disabled = !card.name || !card.number || Boolean(trouble);
    previewName.textContent = card.name || 'Názov obchodu';
    preview.className = `card preview ${color}`;
    glow.className = `ambience ${color}`;
    preview.replaceChildren(...[ridgesView(card.number), previewName, logoPlate(card.name)].filter(Boolean));
  }

  const form = h('form', {
    className: 'screen', noValidate: true,
    onsubmit: (event) => {
      event.preventDefault();
      document.activeElement?.blur();
      if (save.disabled) return;
      if (!store.save(result())) { reportProblem(); return; }
      navigator.storage?.persist?.().catch(() => {});
      if (isNew) { query = ''; home(); } else close();
    },
  },
  h('div', { className: 'bar' }, roundButton('close', 'Zrušiť', isNew ? home : close), h('h1', { className: 'title' }, isNew ? 'Nová karta' : 'Upraviť kartu'), save),
  preview,
  h('div', {}, h('div', { className: 'fields' },
    h('label', { className: 'field' }, 'Obchod', name), h('label', { className: 'field' }, 'Číslo', number), h('label', { className: 'field' }, 'Typ kódu', kind)), hint),
  isNew && photo && h('div', { className: 'source' }, reading,
    h('div', { className: 'shot', tabIndex: 0, role: 'group', 'aria-label': 'Vybraná fotka' }, h('img', { src: photo, alt: 'Vybraná fotka karty' }))),
  h('fieldset', {}, h('legend', {}, 'Farba'), h('div', { className: 'fields swatches' }, Object.entries(COLORS).map(([value, title]) =>
    h('label', { className: `swatch ${value}` }, h('input', { type: 'radio', name: 'farba', value, checked: value === color, 'aria-label': title, onchange: () => { color = value; update(); } }), h('span', {}, icon('check')))))),
  !isNew && h('button', {
    type: 'button', className: 'wide delete danger',
    onclick: async () => {
      const sure = await ask({ title: 'Odstrániť túto kartu?', text: 'Číslo sa z telefónu vymaže. Kartu môžeš neskôr znova pridať.', action: 'Odstrániť', danger: true });
      if (sure && store.delete(original.id)) home(); else reportProblem();
    },
  }, 'Odstrániť kartu'));
  update();
  return h('main', {}, glow, form);
}

// MARK: Skener

const FORMATS = { ean_13: 'ean13', ean_8: 'ean8', code_128: 'code128', qr_code: 'qr', upc_a: 'ean13' };

/** Čítač prehliadača, ak existuje (Android). Safari ho nemá, tam číta náš. */
async function nativeDetector() {
  try {
    const formats = (await window.BarcodeDetector?.getSupportedFormats() ?? []).filter((format) => format in FORMATS);
    return formats.length ? new window.BarcodeDetector({ formats }) : null;
  } catch { return null; }
}

async function findCode(canvas, detector, lines) {
  if (detector) {
    try {
      for (const { rawValue, format, boundingBox } of await detector.detect(canvas)) {
        const code = { text: format === 'upc_a' ? `0${rawValue}` : rawValue, kind: FORMATS[format], top: boundingBox && Math.max(0, boundingBox.y / canvas.height) };
        if (rawValue && !problem(code.text, code.kind)) return code;
      }
    } catch { /* skúsime vlastný čítač */ }
  }
  const image = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  const bars = findBars(image, lines);
  if (bars) return bars;
  const qr = findQR(image);
  return qr && !problem(qr.text, 'qr') ? { ...qr, kind: 'qr' } : null;
}

function scannerView() {
  const video = h('video', { muted: true, playsInline: true, autoplay: true, 'aria-hidden': 'true' });
  const middle = h('div', { className: 'notice', role: 'status' });
  const aim = h('div', { className: 'aim', hidden: true });
  let active = true;
  let stream = null;
  const stop = () => stream?.getTracks().forEach((track) => track.stop());
  onLeave(() => { active = false; stop(); });

  const accept = (code) => { if (!active) return; navigator.vibrate?.(40); draft = emptyCard(code); go('/nova'); };
  const show = (title, text) => middle.replaceChildren(h('h2', {}, title), h('p', { className: 'dim' }, text));

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia) { show('Kamera tu nefunguje', 'Zadaj číslo ručne alebo vyber fotku.'); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
    } catch (error) {
      if (error.name === 'NotAllowedError') show('Kamera nie je povolená', 'Povoľ ju v nastaveniach prehliadača, alebo zadaj číslo ručne.');
      else show('Kameru sa nepodarilo spustiť', 'Zadaj číslo ručne alebo vyber fotku.');
      return;
    }
    if (!active) { stop(); return; }
    video.srcObject = stream;
    await video.play().catch(() => {});
    aim.hidden = false;
    const detector = await nativeDetector();
    const canvas = h('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    while (active) {
      if (video.videoWidth) {
        // Stred obrazu, ktorý je naozaj vidieť, s malým okrajom okolo rámika.
        const zoom = Math.max(video.clientWidth / video.videoWidth, video.clientHeight / video.videoHeight);
        const frame = aim.getBoundingClientRect();
        const box = video.getBoundingClientRect();
        const width = Math.min(video.videoWidth, (frame.width * 1.15) / zoom);
        const height = Math.min(video.videoHeight, (frame.height * 1.15) / zoom);
        const x = video.videoWidth / 2 + (frame.left + frame.width / 2 - box.left - box.width / 2) / zoom - width / 2;
        const y = video.videoHeight / 2 + (frame.top + frame.height / 2 - box.top - box.height / 2) / zoom - height / 2;
        canvas.width = Math.round(width);
        canvas.height = Math.round(height);
        context.drawImage(video, Math.max(0, x), Math.max(0, y), width, height, 0, 0, canvas.width, canvas.height);
        const code = await findCode(canvas, detector, 18);
        if (code) { accept(code); return; }
      }
      await new Promise((resolve) => { setTimeout(resolve, 90); });
    }
  };
  start();

  const file = h('input', {
    type: 'file', accept: 'image/*', multiple: true, className: 'hidden', tabIndex: -1, 'aria-hidden': 'true',
    onchange: async () => {
      const images = [...file.files];
      const image = images[0];
      file.value = '';
      if (!image) return;
      if (images.length > 1) { chosen = images; go('/hromadne'); return; }
      try {
        const code = await codeFromPhoto(image);
        if (code && active) { photo = URL.createObjectURL(image); photoTop = code.top; accept(code); }
        else if (code) return;
        else if (active) ask({ title: 'Kód sme nenašli', text: 'Vyber ostrejšiu fotku, na ktorej je celý čiarový kód, alebo zadaj číslo ručne.', action: 'OK' });
      } catch { if (active) ask({ title: 'Fotka sa nedá otvoriť', text: 'Vyber inú fotku alebo zadaj číslo ručne.', action: 'OK' }); }
    },
  });
  return h('main', { className: 'scanner' }, video, aim, h('div', { className: 'screen' },
    h('div', { className: 'bar' }, roundButton('close', 'Zavrieť', () => up('/')), h('h1', { className: 'title' }, 'Namier na čiarový kód'), h('span', { className: 'round' })), middle),
  file, h('div', { className: 'dock' }, wideButton('keyboard', 'Zadať číslo', () => go('/nova')), wideButton('photo', 'Vybrať fotky', () => file.click())));
}

// MARK: Viac fotiek naraz

/** Zmenšený obrázok, aby aj veľa fotiek zabralo málo pamäte. */
async function smallCopy(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 1100 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = h('canvas', { width: Math.round(image.naturalWidth * scale), height: Math.round(image.naturalHeight * scale) });
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', 0.85); });
    return blob && URL.createObjectURL(blob);
  } finally { URL.revokeObjectURL(url); }
}

function showPhoto(url) {
  const close = () => { dialog.close(); dialog.remove(); };
  const dialog = h('dialog', { className: 'photo', 'aria-label': 'Vybraná fotka', oncancel: (event) => { event.preventDefault(); close(); } },
    h('div', { className: 'shot' }, h('img', { src: url, alt: 'Vybraná fotka karty' })),
    h('button', { type: 'button', className: 'wide', onclick: close }, 'Zavrieť'));
  document.body.append(dialog);
  dialog.showModal();
}

function batchView(files) {
  let active = true;
  let reading = true;
  const cards = [];
  const urls = [];
  const reader = new NameReader();
  const unnamed = []; // karty, ktorým ešte skúsime prečítať názov: { file, card, fill }
  let guessed = false;
  let broken = false; // čítačka sa nespustila
  onLeave(() => { active = false; reader.close(); urls.forEach((url) => URL.revokeObjectURL(url)); });

  const status = h('p', { className: 'hint', role: 'status' });
  const list = h('ul', { className: 'batch', role: 'list' });
  const skipped = h('ul', { className: 'batch', role: 'list' });
  const rest = h('section', { hidden: true }, h('h2', {}, 'Nepridané'), skipped);
  const save = h('button', { type: 'submit', className: 'glass text' }, 'Uložiť');

  const update = () => {
    const missing = cards.filter((card) => !card.name).length;
    const wrong = cards.filter(trouble).length;
    save.disabled = reading || !cards.length || missing > 0 || wrong > 0;
    if (reading) return;
    const waiting = unnamed.filter((item) => !item.card.name && cards.includes(item.card)).length;
    if (waiting) { status.textContent = `Čítam názvy obchodov. ${missingLabel(waiting)}…`; return; }
    const text = !cards.length ? 'Niet čo uložiť. Vyber iné fotky alebo zadaj číslo ručne.'
      : missing ? `${missingLabel(missing)}. ${broken ? 'Čítanie názvov sa nepodarilo spustiť, skontroluj pripojenie. ' : ''}Pomôže ti obrázok, ťuknutím sa zväčší.` : wrong ? 'Skontroluj čísla kariet.' : `Na uloženie: ${countLabel(cards.length)}.${guessed ? ' Skontroluj názvy, prečítali sme ich z fotiek.' : ''}`;
    if (status.textContent !== text) status.textContent = text;
  };
  const thumbnail = (url) => (url ? h('button', { type: 'button', className: 'thumb', 'aria-label': 'Zväčšiť fotku', onclick: () => showPhoto(url) }, h('img', { src: url, alt: '' })) : h('span', { className: 'thumb' }));
  const skip = (url, text, detail, file) => {
    rest.hidden = false;
    const row = h('li', {}, thumbnail(url), h('div', {}, h('strong', {}, text), h('span', { className: 'hint' }, detail),
      file && h('button', { type: 'button', className: 'glass small-button', onclick: () => { row.remove(); rest.hidden = !skipped.children.length; add(null, url, file).focus(); if (!reading) readNames(); } }, 'Zadať číslo')));
    skipped.append(row);
  };
  /** Prečo sa karta ešte nedá uložiť, alebo prázdny text. */
  const trouble = (card) => {
    if (!card.number) return 'Doplň číslo.';
    const old = store.duplicate(card.number);
    if (old) return `Toto číslo už máš na karte ${old.name}.`;
    if (cards.some((other) => other !== card && other.number === card.number)) return 'Toto číslo má aj iná karta v zozname.';
    return problem(card.number, card.kind) ?? '';
  };

  const add = (code, url, file) => {
    const old = code && store.duplicate(code.text);
    if (old) { skip(url, 'Túto kartu už máš', `Je uložená ako ${old.name}.`); return; }
    if (code && cards.some((card) => card.number === code.text)) { skip(url, 'Rovnaká karta je na inej fotke', printedNumber(code.text)); return; }
    const card = { ...emptyCard(code ?? undefined), color: store.leastUsedColor(cards), added: Date.now() - cards.length };
    cards.push(card);
    let touched = false;
    const logo = h('span', { className: 'spot' });
    const show = () => { card.name = name.value.trim(); logo.replaceChildren(...[logoPlate(card.name)].filter(Boolean)); update(); };
    unnamed.push({ file, top: code?.top, card, fill: (found) => { if (!found || touched || name.value) return; name.value = found; guessed = true; show(); } });
    const name = h('input', {
      placeholder: 'Názov obchodu', 'aria-label': code ? `Názov obchodu pre kartu ${printedNumber(card.number)}` : 'Názov obchodu', autocomplete: 'off', enterKeyHint: 'next', maxLength: 60,
      oninput: () => { touched = true; show(); },
      onkeydown: (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault(); // Enter ide na ďalšiu kartu, neukladá
        const all = [...list.querySelectorAll('input')];
        (all[all.indexOf(name) + 1] ?? name)[all.indexOf(name) + 1 < all.length ? 'focus' : 'blur']();
      },
    });
    const issue = h('span', { className: 'hint', role: 'status' });
    const number = code ? h('span', { className: 'number small' }, code.kind === 'qr' ? 'QR kód' : printedNumber(card.number)) : h('input', {
      placeholder: 'Číslo karty', 'aria-label': 'Číslo karty', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, enterKeyHint: 'next',
      oninput: () => { card.number = cleanNumber(number.value); card.kind = guessKind(card.number); issue.textContent = card.number ? trouble(card) : ''; update(); },
      onkeydown: (event) => { if (event.key === 'Enter') { event.preventDefault(); name.focus(); } },
    });
    const row = h('li', { className: card.color }, thumbnail(url),
      h('div', {}, ...(code ? [name, number] : [number, issue, name]), logo),
      roundButton('close', code ? `Nepridať kartu ${printedNumber(card.number)}` : 'Nepridať túto kartu', () => { cards.splice(cards.indexOf(card), 1); row.remove(); update(); heading.focus({ preventScroll: true }); }));
    list.append(row);
    update();
    return number;
  };

  const read = async () => {
    for (const [index, file] of files.entries()) {
      status.textContent = `Čítam fotku ${index + 1} z ${files.length}…`;
      await new Promise((resolve) => { setTimeout(resolve, 30); }); // nech sa stihne prekresliť
      if (!active) return;
      let url = null;
      try {
        url = await smallCopy(file);
        if (url) urls.push(url);
        const code = await codeFromPhoto(file);
        if (!active) { if (url) URL.revokeObjectURL(url); return; }
        if (code) add(code, url, file); else skip(url, 'Kód sme nenašli', 'Opíš číslo z obrázka alebo skús ostrejšiu fotku.', file);
      } catch { if (active) skip(url, 'Fotka sa nedá otvoriť', file.name); }
      update();
    }
    reading = false;
    update();
    readNames();
  };

  /** Názvy až po kódoch, aby bol zoznam hneď použiteľný. */
  let naming = false;
  const readNames = async () => {
    if (naming) return;
    naming = true;
    while (active && unnamed.length) {
      const [item] = unnamed;
      const found = item.card.name || !cards.includes(item.card) ? null : await reader.read(item.file, item.top).catch(() => { broken = true; return null; });
      if (!active) return;
      unnamed.shift();
      item.fill(found);
      update();
    }
    naming = false;
  };

  const leave = async () => {
    if (!cards.length || await ask({ title: 'Zahodiť načítané karty?', text: 'Zatiaľ nie sú uložené.', action: 'Zahodiť', danger: true })) home();
  };
  const heading = h('h1', { className: 'title' }, 'Karty z fotiek');
  update();
  read();
  return h('main', {}, ambience(store.leastUsedColor()), h('form', {
    className: 'screen', noValidate: true,
    onsubmit: (event) => {
      event.preventDefault();
      if (save.disabled) return;
      if (!store.addAll(cards)) { reportProblem(); return; }
      navigator.storage?.persist?.().catch(() => {});
      query = '';
      home();
    },
  }, h('div', { className: 'bar' }, roundButton('close', 'Zrušiť', leave), heading, save), status, list, rest));
}

async function codeFromPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const detector = await nativeDetector();
    // Malý kód na veľkej fotke potrebuje detail, rozostrený zasa zmenšenie.
    for (const limit of [1600, 3200, 800]) {
      const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = h('canvas', { width: Math.round(image.naturalWidth * scale), height: Math.round(image.naturalHeight * scale) });
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const code = await findCode(canvas, detector, Math.min(400, Math.ceil(Math.max(canvas.width, canvas.height) / 4)));
      if (code) return code;
    }
    return null;
  } finally { URL.revokeObjectURL(url); }
}

render();
backFromShortcut(); // systém mohol appku medzitým zavrieť

// Nová verzia sa prevezme sama: hneď na hlavnej obrazovke, inak po návrate na ňu.
const worker = navigator.serviceWorker;
if (worker) {
  let checked = Date.now();
  let hadVersion = Boolean(worker.controller);
  worker.addEventListener('controllerchange', () => {
    if (!hadVersion) { hadVersion = true; return; } // prvé otvorenie, nie je čo meniť
    newVersion = true;
    if (/^#?\/?$/.test(location.hash) && !query && !document.querySelector('dialog')) location.reload();
  });
  worker.register('sw.js', { updateViaCache: 'none' }).then((registration) => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || Date.now() - checked < 60000) return;
      checked = Date.now();
      registration.update().catch(() => {});
    });
  }).catch(() => {});
}
