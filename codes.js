// Kódovanie a čítanie čiarových kódov. Bez DOM, aby sa dalo testovať v Node.

export const KINDS = { ean13: 'EAN-13', ean8: 'EAN-8', code128: 'Code 128', qr: 'QR kód' };

// MARK: EAN

const LEFT = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const invert = (bits) => bits.replace(/./g, (b) => (b === '0' ? '1' : '0'));
const right = (digit) => invert(LEFT[digit]);
const evenLeft = (digit) => [...right(digit)].reverse().join('');

export function isEAN(text) {
  if (!/^(\d{8}|\d{13})$/.test(text)) return false;
  const digits = [...text].map(Number);
  const check = digits.pop();
  const sum = digits.reverse().reduce((total, digit, i) => total + digit * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === check;
}

function eanModules(text) {
  if (!isEAN(text)) return null;
  const digits = [...text].map(Number);
  let bits = '101';
  if (digits.length === 13) {
    [...PARITY[digits[0]]].forEach((side, i) => { bits += side === 'L' ? LEFT[digits[i + 1]] : evenLeft(digits[i + 1]); });
    bits += '01010' + digits.slice(7).map(right).join('');
  } else {
    bits += digits.slice(0, 4).map((d) => LEFT[d]).join('') + '01010' + digits.slice(4).map(right).join('');
  }
  return [...bits + '101'].map((b) => b === '1');
}

// MARK: Code 128

const C128 = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 '
  + '123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 '
  + '111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 '
  + '231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 '
  + '141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 '
  + '124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 '
  + '311141 411131 211412 211214 211232').split(' ').map((p) => [...p].map(Number));
const STOP = [2, 3, 3, 1, 1, 1, 2];

function code128Modules(text) {
  if (!/^[\x20-\x7e]+$/.test(text)) return null;
  const codes = [];
  let set = null;
  let i = 0;
  while (i < text.length) {
    const digits = /^\d*/.exec(text.slice(i))[0].length;
    // Sada C kóduje dvojice číslic, oplatí sa od štyroch číslic.
    if (set !== 'C' && digits >= 4 && digits % 2 === 0) { codes.push(set ? 99 : 105); set = 'C'; }
    if (set === 'C' && digits >= 2) { codes.push(Number(text.slice(i, i + 2))); i += 2; continue; }
    if (set !== 'B') { codes.push(set ? 100 : 104); set = 'B'; }
    codes.push(text.charCodeAt(i) - 32);
    i += 1;
  }
  codes.push(codes.reduce((sum, code, n) => sum + code * Math.max(n, 1), 0) % 103);
  const widths = codes.flatMap((code) => C128[code]).concat(STOP);
  return widths.flatMap((width, n) => Array(width).fill(n % 2 === 0));
}

// MARK: QR (bajtový režim, úroveň M, verzie 1 až 10)

const QR_ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const QR_BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const QR_TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
const QR_ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

function gfMultiply(a, b) {
  let result = 0;
  for (let i = 7; i >= 0; i--) {
    result = (result << 1) ^ ((result >>> 7) * 0x11d);
    result ^= ((b >>> i) & 1) * a;
  }
  return result;
}

function reedSolomon(data, degree) {
  const divisor = Array(degree).fill(0);
  divisor[degree - 1] = 1;
  for (let i = 0, root = 1; i < degree; i++, root = gfMultiply(root, 2)) {
    for (let j = 0; j < degree; j++) divisor[j] = gfMultiply(divisor[j], root) ^ (divisor[j + 1] ?? 0);
  }
  const remainder = Array(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ remainder.shift();
    remainder.push(0);
    divisor.forEach((d, i) => { remainder[i] ^= gfMultiply(d, factor); });
  }
  return remainder;
}

function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const dataSize = (v) => QR_TOTAL[v - 1] - QR_ECC[v - 1] * QR_BLOCKS[v - 1];
  let version = 1;
  while (version <= 10 && 4 + (version < 10 ? 8 : 16) + bytes.length * 8 > dataSize(version) * 8) version++;
  if (version > 10 || !bytes.length) return null;

  // Dáta, doplnenie a rozdelenie do blokov s opravnými bajtmi.
  let bits = '0100' + bytes.length.toString(2).padStart(version < 10 ? 8 : 16, '0') + bytes.map((b) => b.toString(2).padStart(8, '0')).join('');
  const capacity = dataSize(version) * 8;
  bits += '0'.repeat(Math.min(4, capacity - bits.length));
  bits += '0'.repeat((8 - (bits.length % 8)) % 8);
  const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let pad = 0xec; data.length < capacity / 8; pad ^= 0xec ^ 0x11) data.push(pad);
  const count = QR_BLOCKS[version - 1];
  const short = Math.floor(data.length / count);
  const longBlocks = data.length % count;
  const blocks = [];
  for (let i = 0, at = 0; i < count; i++) {
    const size = short + (i >= count - longBlocks ? 1 : 0);
    const part = data.slice(at, at + size);
    at += size;
    blocks.push({ part, ecc: reedSolomon(part, QR_ECC[version - 1]) });
  }
  const stream = [];
  for (let i = 0; i <= short; i++) blocks.forEach((b) => { if (i < b.part.length) stream.push(b.part[i]); });
  for (let i = 0; i < QR_ECC[version - 1]; i++) blocks.forEach((b) => stream.push(b.ecc[i]));

  // Pevné vzory.
  const size = version * 4 + 17;
  const grid = Array.from({ length: size }, () => Array(size).fill(false));
  const fixed = Array.from({ length: size }, () => Array(size).fill(false));
  const set = (x, y, dark) => { if (x >= 0 && y >= 0 && x < size && y < size) { grid[y][x] = dark; fixed[y][x] = true; } };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const ring = Math.max(Math.abs(dx), Math.abs(dy));
      set(cx + dx, cy + dy, ring !== 2 && ring !== 4);
    }
  }
  const align = QR_ALIGN[version - 1];
  align.forEach((cx, i) => align.forEach((cy, j) => {
    const last = align.length - 1;
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const info = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, ((info >>> i) & 1) === 1);
      set(b, a, ((info >>> i) & 1) === 1);
    }
  }
  const format = (mask) => {
    let rem = mask; // úroveň M má bity 00
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const info = ((mask << 10) | rem) ^ 0x5412;
    const bit = (i) => ((info >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0);

  // Dáta cikcakom zdola nahor.
  let index = 0;
  for (let column = size - 1; column >= 1; column -= 2) {
    if (column === 6) column = 5;
    for (let step = 0; step < size; step++) for (let j = 0; j < 2; j++) {
      const x = column - j;
      const y = ((column + 1) & 2) === 0 ? size - 1 - step : step;
      if (fixed[y][x]) continue;
      grid[y][x] = index < stream.length * 8 && ((stream[index >>> 3] >>> (7 - (index & 7))) & 1) === 1;
      index++;
    }
  }
  const masks = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];
  const apply = (mask) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && masks[mask](x, y)) grid[y][x] = !grid[y][x]; };
  const penalty = () => {
    let score = 0;
    let dark = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      dark += grid[y][x];
      if (x && y && grid[y][x] === grid[y - 1][x] && grid[y][x] === grid[y][x - 1] && grid[y][x] === grid[y - 1][x - 1]) score += 3;
    }
    for (const line of [...grid, ...grid.map((_, x) => grid.map((row) => row[x]))]) {
      const text = line.map(Number).join('');
      for (const run of text.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2;
      score += 40 * (text.match(/(?=00001011101|10111010000)/g) ?? []).length;
    }
    return score + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  };
  let best = 0;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    apply(mask); format(mask);
    const score = penalty();
    if (score < bestScore) { best = mask; bestScore = score; }
    apply(mask);
  }
  apply(best); format(best);
  return grid;
}

// MARK: Spoločné

/** Riadky modulov, pri čiarových kódoch jediný riadok. Null, keď sa text nedá zakódovať. */
export function encode(text, kind) {
  if (kind === 'qr') return qrMatrix(text);
  if (kind === 'code128') { const bars = code128Modules(text); return bars && [bars]; }
  const bars = text.length === (kind === 'ean13' ? 13 : 8) ? eanModules(text) : null;
  return bars && [bars];
}

export function problem(text, kind) {
  if (kind === 'ean13' || kind === 'ean8') {
    const length = kind === 'ean13' ? 13 : 8;
    if (!new RegExp(`^\\d{${length}}$`).test(text)) return `${KINDS[kind]} má presne ${length} číslic.`;
    return isEAN(text) ? null : 'Posledná číslica nesedí. Skontroluj číslo na karte.';
  }
  if (encode(text, kind)) return null;
  return kind === 'code128' ? 'Code 128 nepodporuje diakritiku. Vyber QR kód.' : 'Kód je príliš dlhý.';
}

export function guessKind(text) {
  if (isEAN(text)) return text.length === 13 ? 'ean13' : 'ean8';
  if (/^\d{13}$/.test(text)) return 'ean13'; // skôr preklep než iný kód, chybu ukáže problem()
  return /^[\x20-\x7e]*$/.test(text) ? 'code128' : 'qr';
}

/** Ozdobné ryhy na karte. Pri EAN sú to skutočné moduly, inak vzor z čísla. */
export function ridges(text, count = 42) {
  const real = eanModules(text);
  if (real) return real.slice(3, 3 + count);
  const source = [...new TextEncoder().encode(text || '0')];
  let bits = '';
  while (bits.length < count) for (const byte of source) bits += LEFT[byte % 10];
  return [...bits.slice(0, count)].map((b) => b === '1');
}

/** Súvislé čierne úseky ako [začiatok, dĺžka]. */
export function runs(bars) {
  const result = [];
  bars.forEach((bar, i) => {
    if (!bar) return;
    if (i && bars[i - 1]) result.at(-1)[1]++; else result.push([i, 1]);
  });
  return result;
}

// MARK: Čítanie čiarových kódov z obrazu

const widthsOf = (bits) => bits.match(/0+|1+/g).map((run) => run.length);
const EAN_LEFT = LEFT.flatMap((bits, digit) => [{ widths: widthsOf(bits), digit, side: 'L' }, { widths: widthsOf(evenLeft(digit)), digit, side: 'G' }]);
const EAN_RIGHT = LEFT.map((bits, digit) => ({ widths: widthsOf(bits), digit, side: 'R' }));
const SYMBOLS128 = C128.map((widths, code) => ({ widths, code }));

/** Najbližší vzor, alebo null, keď žiadny nesedí dosť presne. */
function match(line, at, patterns, modules) {
  const length = patterns[0].widths.length;
  if (at + length > line.length) return null;
  let total = 0;
  for (let i = 0; i < length; i++) total += line[at + i];
  let best = null;
  let bestError = Infinity;
  let second = Infinity;
  for (const pattern of patterns) {
    let error = 0;
    for (let i = 0; i < length; i++) error += Math.abs((line[at + i] / total) * modules - pattern.widths[i]);
    if (error < bestError) { second = bestError; bestError = error; best = pattern; } else if (error < second) second = error;
  }
  return bestError < 1.7 && second - bestError > 0.15 ? { ...best, total } : null;
}

const similar = (line, at, count) => {
  let sum = 0;
  for (let i = 0; i < count; i++) sum += line[at + i];
  const mean = sum / count;
  for (let i = 0; i < count; i++) if (Math.abs(line[at + i] - mean) > mean * 0.6) return 0;
  return mean;
};

function readEAN(line, at, half) {
  if (at + 11 + half * 8 > line.length) return null;
  const module = similar(line, at, 3);
  const margin = half === 6 ? 2.5 : 4; // v aplikáciách býva okolo kódu málo miesta, krátky EAN-8 by sa však ľahko pomýlil
  if (!module || line[at - 1] < module * margin) return null;
  const near = (part) => part && Math.abs(part.total / 7 - module) < module * 0.35;
  let digits = '';
  let sides = '';
  let i = at + 3;
  for (let n = 0; n < half; n++, i += 4) {
    const part = match(line, i, EAN_LEFT, 7);
    if (!near(part)) return null;
    digits += part.digit; sides += part.side;
  }
  if (!similar(line, i, 5)) return null;
  i += 5;
  for (let n = 0; n < half; n++, i += 4) {
    const part = match(line, i, EAN_RIGHT, 7);
    if (!near(part)) return null;
    digits += part.digit;
  }
  if (!similar(line, i, 3) || (line[i + 3] ?? 0) < module * margin) return null;
  const first = half === 6 ? PARITY.indexOf(sides) : sides === 'LLLL' ? '' : -1;
  if (first === -1 || !isEAN(first + digits)) return null;
  return { text: first + digits, kind: half === 6 ? 'ean13' : 'ean8' };
}

function read128(line, at) {
  const start = match(line, at, SYMBOLS128, 11);
  if (!start || start.code < 103 || line[at - 1] < (start.total / 11) * 2.5) return null;
  const codes = [start.code];
  for (let i = at + 6; ; i += 6) {
    const stop = i + 7 <= line.length ? match(line, i, [{ widths: STOP }, { widths: [9, 9, 9, 9, 9, 9, 9] }], 13) : null;
    const part = match(line, i, SYMBOLS128, 11);
    if (stop && !part) break;
    if (!part || part.code > 102 || Math.abs(part.total - start.total) > start.total * 0.25) return null;
    codes.push(part.code);
  }
  const check = codes.pop();
  if (codes.length < 2 || codes.reduce((sum, code, n) => sum + code * Math.max(n, 1), 0) % 103 !== check) return null;
  let set = 'ABC'[codes[0] - 103];
  let shift = null;
  let text = '';
  for (const code of codes.slice(1)) {
    const now = shift ?? set;
    shift = null;
    if (now === 'C') {
      if (code < 100) text += String(code).padStart(2, '0'); else if (code === 100) set = 'B'; else if (code === 101) set = 'A';
    } else if (code < 96) text += String.fromCharCode(now === 'A' && code >= 64 ? code - 64 : code + 32);
    else if (code === 98) shift = now === 'A' ? 'B' : 'A';
    else if (code === 99) set = 'C';
    else if (code === 100 && now === 'A') set = 'B';
    else if (code === 101 && now === 'B') set = 'A';
  }
  return text ? { text, kind: 'code128' } : null;
}

/** Šírky striedavo bielych a čiernych úsekov, hrany s presnosťou na zlomok pixela. */
export function widths(row) {
  const n = row.length;
  const radius = Math.max(8, Math.round(n / 24));
  const step = Math.max(4, radius >> 1);
  const levels = [];
  for (let from = 0; from < n + step; from += step) {
    let low = 255;
    let high = 0;
    for (let i = Math.max(0, from - radius); i < Math.min(n, from + radius + 1); i++) { if (row[i] < low) low = row[i]; if (row[i] > high) high = row[i]; }
    // V takmer jednoliatej ploche by prah chytal šum, preto ho dáme pod ňu.
    levels.push(high - low < 28 ? low - 1 : (low + high) / 2);
  }
  const threshold = (i) => { const at = i / step; const k = Math.floor(at); return levels[k] + ((levels[k + 1] ?? levels[k]) - levels[k]) * (at - k); };
  const result = [];
  let edge = 0;
  let dark = false;
  let before = 1;
  for (let i = 0; i < n; i++) {
    const now = row[i] - threshold(i);
    if (now < 0 !== dark) {
      const crossing = i === 0 ? 0 : i - 1 + Math.abs(before) / (Math.abs(before) + Math.abs(now) || 1);
      result.push(crossing - edge);
      edge = crossing;
      dark = !dark;
    }
    before = now;
  }
  result.push(n - edge);
  return result; // párne indexy sú biele
}

export function decodeRow(row) {
  const forward = widths(row);
  const backward = forward.length % 2 ? [...forward].reverse() : [...forward, 0].reverse();
  for (const line of [forward, backward]) {
    for (let at = 1; at + 20 < line.length; at += 2) {
      const found = readEAN(line, at, 6) ?? readEAN(line, at, 4) ?? read128(line, at);
      if (found) return found;
    }
  }
  return null;
}

/** Hľadá kód v obraze RGBA vodorovne aj zvislo. Výsledok musí potvrdiť viac riadkov. */
export function decodeImage(image, lines = 24) {
  const found = findBars(image, lines);
  return found && { text: found.text, kind: found.kind };
}

/** Ako decodeImage, navyše top: kde na výšku kód začína, od 0 do 1. Pri kóde na boku chýba. */
export function findBars({ data, width, height }, lines = 24) {
  const votes = new Map();
  const scan = (length, across, offset, stride) => {
    for (let n = 0; n < lines; n++) {
      const center = Math.round(((n + 0.5) / lines) * across);
      const row = new Float32Array(length);
      for (let side = -1; side <= 1; side++) {
        const at = Math.min(across - 1, Math.max(0, center + side));
        for (let i = 0; i < length; i++) {
          const p = offset(at) + i * stride;
          row[i] += (data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114) / 3;
        }
      }
      const found = decodeRow(row);
      if (!found) continue;
      const key = `${found.kind}:${found.text}`;
      const count = (votes.get(key) ?? 0) + 1;
      votes.set(key, count);
      if (count >= 2) return { ...found, at: (n - 1) / lines };
    }
    return null;
  };
  const across = scan(width, height, (y) => y * width * 4, 4);
  if (across) return { text: across.text, kind: across.kind, top: Math.max(0, across.at) };
  const along = scan(height, width, (x) => x * 4, width * 4);
  return along && { text: along.text, kind: along.kind };
}
