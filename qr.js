// Čítanie QR kódov z obrazu, verzie 1 až 14. Bez DOM, aby sa dalo testovať v Node.

// Úrovne v poradí bitov formátu: M, L, H, Q. Opravné bajty na blok a počet blokov.
const ECC = [
  [[10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24], [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9]],
  [[7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30], [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4]],
  [[17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24], [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16]],
  [[13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20], [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16]],
];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66]];
const MASKS = [
  (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

// MARK: Oprava chýb (Reed–Solomon)

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = (x << 1) ^ (x > 127 ? 0x11d : 0); }
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const inverse = (a) => EXP[255 - LOG[a]];
/** Hodnota polynómu, koeficienty od najnižšej mocniny. */
const value = (poly, x) => poly.reduceRight((sum, c) => mul(sum, x) ^ c, 0);

function repair(block, degree) {
  const n = block.length;
  const syndromes = (bytes) => Array.from({ length: degree }, (_, i) => bytes.reduce((sum, b) => mul(sum, EXP[i]) ^ b, 0));
  const s = syndromes(block);
  if (!s.some(Boolean)) return block;
  // Berlekamp–Massey
  let sigma = [1];
  let old = [1];
  let errors = 0;
  let gap = 1;
  let last = 1;
  for (let i = 0; i < degree; i++) {
    let delta = s[i];
    for (let j = 1; j <= errors; j++) delta ^= mul(sigma[j] ?? 0, s[i - j]);
    if (!delta) { gap++; continue; }
    const before = [...sigma];
    const factor = mul(delta, inverse(last));
    old.forEach((c, j) => { sigma[j + gap] = (sigma[j + gap] ?? 0) ^ mul(factor, c); });
    sigma = Array.from(sigma, (c) => c ?? 0);
    if (2 * errors <= i) { errors = i + 1 - errors; old = before; last = delta; gap = 1; } else gap++;
  }
  if (errors * 2 > degree) return null;
  const omega = Array.from({ length: degree }, (_, i) => { let sum = 0; for (let j = 0; j <= i; j++) sum ^= mul(sigma[j] ?? 0, s[i - j]); return sum; });
  const derivative = sigma.slice(1).map((c, i) => (i % 2 ? 0 : c));
  const fixed = [...block];
  let found = 0;
  for (let at = 0; at < n; at++) {
    const power = n - 1 - at;
    const x = EXP[(255 - power) % 255];
    if (value(sigma, x)) continue;
    const bottom = value(derivative, x);
    if (!bottom) return null;
    fixed[at] ^= mul(EXP[power], mul(value(omega, x), inverse(bottom)));
    found++;
  }
  return found === errors && !syndromes(fixed).some(Boolean) ? fixed : null;
}

// MARK: Obsah

function fixedModules(version) {
  const size = version * 4 + 17;
  const fixed = Array.from({ length: size }, () => new Uint8Array(size));
  const fill = (x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) fixed[j][i] = 1; };
  fill(0, 0, 9, 9); fill(size - 8, 0, 8, 9); fill(0, size - 8, 9, 8);
  fill(6, 0, 1, size); fill(0, 6, size, 1);
  const align = ALIGN[version - 1];
  const last = align.length - 1;
  align.forEach((x, i) => align.forEach((y, j) => { if (!((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0))) fill(x - 2, y - 2, 5, 5); }));
  if (version >= 7) { fill(size - 11, 0, 3, 6); fill(0, size - 11, 6, 3); }
  return fixed;
}

function readFormat(grid) {
  const size = grid.length;
  const first = [];
  for (let i = 0; i <= 5; i++) first.push(grid[i][8]);
  first.push(grid[7][8], grid[8][8], grid[8][7]);
  for (let i = 9; i < 15; i++) first.push(grid[8][14 - i]);
  const second = [];
  for (let i = 0; i < 8; i++) second.push(grid[8][size - 1 - i]);
  for (let i = 8; i < 15; i++) second.push(grid[size - 15 + i][8]);
  let best = null;
  let distance = 4;
  for (let data = 0; data < 32; data++) {
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const code = ((data << 10) | rem) ^ 0x5412;
    for (const bits of [first, second]) {
      const wrong = bits.reduce((sum, bit, i) => sum + (bit !== ((code >>> i) & 1)), 0);
      if (wrong < distance) { distance = wrong; best = { level: data >>> 3, mask: data & 7 }; }
    }
  }
  return best;
}

const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

function readText(data, version) {
  let at = 0;
  const left = () => data.length * 8 - at;
  const take = (n) => { let v = 0; for (let i = 0; i < n; i++, at++) v = v * 2 + ((data[at >>> 3] >>> (7 - (at & 7))) & 1); return v; };
  const small = version < 10;
  const bytes = [];
  const push = (text) => { for (const c of text) bytes.push(c.charCodeAt(0)); };
  while (left() >= 4) {
    const mode = take(4);
    if (mode === 0) break;
    if (mode === 7) { const head = take(8); if (head >= 128) take(head >= 192 ? 16 : 8); continue; }
    if (mode === 1) {
      let count = take(small ? 10 : 12);
      if (left() < (count * 10) / 3) return null;
      for (; count >= 3; count -= 3) push(String(take(10)).padStart(3, '0'));
      if (count) push(String(take(count === 2 ? 7 : 4)).padStart(count, '0'));
    } else if (mode === 2) {
      let count = take(small ? 9 : 11);
      if (left() < count * 5.5) return null;
      for (; count >= 2; count -= 2) { const pair = take(11); push((ALNUM[Math.floor(pair / 45)] ?? '') + (ALNUM[pair % 45] ?? '')); }
      if (count) push(ALNUM[take(6)] ?? '');
    } else if (mode === 4) {
      const count = take(small ? 8 : 16);
      if (left() < count * 8) return null;
      for (let i = 0; i < count; i++) bytes.push(take(8));
    } else return null; // iné druhy obsahu by sa nedali verne zopakovať
  }
  // Iný než UTF-8 text by sa po uložení zmenil, taký kód radšej neprijmeme.
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(new Uint8Array(bytes)) || null; } catch { return null; }
}

/** Text z mriežky núl a jednotiek. */
export function readGrid(grid) {
  const size = grid.length;
  const version = (size - 17) / 4;
  const format = readFormat(grid);
  if (!format) return null;
  const fixed = fixedModules(version);
  const stream = [];
  let byte = 0;
  let count = 0;
  for (let column = size - 1; column >= 1; column -= 2) {
    if (column === 6) column = 5;
    for (let step = 0; step < size; step++) for (let j = 0; j < 2; j++) {
      const x = column - j;
      const y = ((column + 1) & 2) === 0 ? size - 1 - step : step;
      if (fixed[y][x]) continue;
      byte = (byte << 1) | (grid[y][x] ^ (MASKS[format.mask](x, y) ? 1 : 0));
      if (++count % 8 === 0) { stream.push(byte & 255); byte = 0; }
    }
  }
  const degree = ECC[format.level][0][version - 1];
  const blocks = ECC[format.level][1][version - 1];
  const short = Math.floor(stream.length / blocks) - degree;
  const firstLong = blocks - (stream.length % blocks);
  const parts = Array.from({ length: blocks }, () => []);
  let at = 0;
  for (let i = 0; i <= short; i++) for (let b = 0; b < blocks; b++) if (i < short || b >= firstLong) parts[b].push(stream[at++]);
  for (let i = 0; i < degree; i++) for (let b = 0; b < blocks; b++) parts[b].push(stream[at++]);
  const data = [];
  for (const part of parts) {
    const good = repair(part, degree);
    if (!good) return null;
    data.push(...good.slice(0, -degree));
  }
  return readText(data, version);
}

// MARK: Hľadanie v obraze

/** Čierna 1, biela 0. Raz jedným prahom pre celý obraz, raz podľa okolia. */
function* blackAndWhite({ data, width, height }) {
  const n = width * height;
  const gray = new Uint8Array(n);
  const histogram = new Uint32Array(256);
  for (let i = 0, p = 0; i < n; i++, p += 4) { gray[i] = (data[p] * 77 + data[p + 1] * 151 + data[p + 2] * 28) >> 8; histogram[gray[i]]++; }
  const local = () => {
    const sums = new Float64Array((width + 1) * (height + 1));
    for (let y = 0; y < height; y++) for (let x = 0, row = 0; x < width; x++) { row += gray[y * width + x]; sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1] + row; }
    const radius = Math.max(12, Math.round(Math.max(width, height) / 20));
    const bits = new Uint8Array(n);
    for (let y = 0; y < height; y++) {
      const top = Math.max(0, y - radius) * (width + 1);
      const bottom = Math.min(height, y + radius + 1) * (width + 1);
      const rows = (bottom - top) / (width + 1);
      for (let x = 0; x < width; x++) {
        const from = Math.max(0, x - radius);
        const to = Math.min(width, x + radius + 1);
        bits[y * width + x] = gray[y * width + x] * rows * (to - from) < (sums[bottom + to] - sums[top + to] - sums[bottom + from] + sums[top + from]) * 0.94 ? 1 : 0;
      }
    }
    return bits;
  };
  const whole = (limit) => { const bits = new Uint8Array(n); for (let i = 0; i < n; i++) bits[i] = gray[i] < limit ? 1 : 0; return bits; };
  yield whole(110);
  yield local();
  yield whole(190);
  yield whole(55);
}

const FINDER = [1, 1, 3, 1, 1];
function isFinder(r) {
  const module = (r[0] + r[1] + r[2] + r[3] + r[4]) / 7;
  return module >= 1 && FINDER.every((w, i) => Math.abs(r[i] - w * module) < module * (w === 3 ? 1.2 : 0.65));
}

function findFinders(bits, width, height) {
  const found = [];
  /** Úseky 1:1:3:1:1 okolo bodu v smere riadka alebo stĺpca, vráti ich stred. */
  const cross = (x, y, vertical) => {
    const length = vertical ? height : width;
    const start = vertical ? y : x;
    const at = vertical ? (i) => bits[i * width + x] : (i) => bits[y * width + i];
    if (!at(start)) return null;
    const r = [0, 0, 0, 0, 0];
    let i = start;
    for (const k of [2, 1, 0]) while (i >= 0 && at(i) === (k % 2 ? 0 : 1)) { r[k]++; i--; }
    const from = i + 1;
    i = start + 1;
    for (const k of [2, 3, 4]) while (i < length && at(i) === (k % 2 ? 0 : 1)) { r[k]++; i++; }
    return isFinder(r) ? { center: from + r[0] + r[1] + r[2] / 2, module: (r[0] + r[1] + r[2] + r[3] + r[4]) / 7 } : null;
  };
  const step = Math.max(1, Math.floor(height / 900));
  for (let y = 0; y < height; y += step) {
    const r = [0, 0, 0, 0, 0];
    let color = 0;
    let run = 0;
    for (let x = 0; x <= width; x++) {
      const bit = x < width ? bits[y * width + x] : 1 - color;
      if (bit === color) { run++; continue; }
      r.shift(); r.push(run);
      if (color && isFinder(r)) {
        const middle = Math.floor(x - r[4] - r[3] - r[2] / 2);
        const down = cross(middle, y, true);
        const over = down && cross(middle, Math.floor(down.center), false);
        if (over && Math.max(over.module, down.module) < Math.min(over.module, down.module) * 1.6) {
          const module = (over.module + down.module) / 2;
          const same = found.find((f) => Math.hypot(f.x - over.center, f.y - down.center) < Math.max(f.module, module) * 2);
          if (same) same.count++; else found.push({ x: over.center, y: down.center, module, count: 1 });
        }
      }
      color = bit;
      run = 1;
    }
  }
  return found.sort((a, b) => b.count - a.count).slice(0, 14);
}

/** Trojice značiek, ktoré tvoria pravouhlý roh, najvernejšie prvé. */
function corners(finders) {
  const result = [];
  finders.forEach((a) => finders.forEach((b, i) => finders.forEach((c, j) => {
    if (a === b || a === c || i >= j) return;
    const modules = [a.module, b.module, c.module];
    if (Math.max(...modules) > Math.min(...modules) * 1.6) return;
    const p = Math.hypot(b.x - a.x, b.y - a.y);
    const q = Math.hypot(c.x - a.x, c.y - a.y);
    const cosine = Math.abs(((b.x - a.x) * (c.x - a.x) + (b.y - a.y) * (c.y - a.y)) / (p * q));
    const skew = Math.max(p, q) / Math.min(p, q) - 1;
    if (cosine > 0.35 || skew > 0.4) return;
    const module = (a.module + b.module + c.module) / 3;
    if ((p + q) / 2 / module < 12) return;
    const turn = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    result.push({ a, b: turn > 0 ? b : c, c: turn > 0 ? c : b, modules: (p + q) / 2 / module, module, error: cosine + skew + Math.max(...modules) / Math.min(...modules) - 1 });
  })));
  return result.sort((x, y) => x.error - y.error).slice(0, 10);
}

/** Zobrazenie jednotkového štvorca na štvoruholník, s perspektívou. */
function quad([p0, p1, p2, p3]) {
  const sx = p0.x - p1.x + p2.x - p3.x;
  const sy = p0.y - p1.y + p2.y - p3.y;
  const [dx1, dx2, dy1, dy2] = [p1.x - p2.x, p3.x - p2.x, p1.y - p2.y, p3.y - p2.y];
  const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / det;
  const k = (dx1 * sy - sx * dy1) / det;
  return (u, v) => {
    const w = g * u + k * v + 1;
    return { x: ((p1.x - p0.x + g * p1.x) * u + (p3.x - p0.x + k * p3.x) * v + p0.x) / w, y: ((p1.y - p0.y + g * p1.y) * u + (p3.y - p0.y + k * p3.y) * v + p0.y) / w };
  };
}

function readAt(bits, width, height, { a, b, c }, size) {
  const at = (x, y) => (x >= 0 && y >= 0 && x < width && y < height ? bits[Math.floor(y) * width + Math.floor(x)] : 0);
  const span = size - 7;
  const right = { x: (b.x - a.x) / span, y: (b.y - a.y) / span };
  const down = { x: (c.x - a.x) / span, y: (c.y - a.y) / span };
  const sample = (map) => {
    const grid = [];
    for (let y = 0; y < size; y++) {
      const row = [];
      for (let x = 0; x < size; x++) {
        let dark = 0;
        for (const [i, j] of [[0, 0], [-0.2, 0], [0.2, 0], [0, -0.2], [0, 0.2]]) { const p = map(x + 0.5 + i, y + 0.5 + j); dark += at(p.x, p.y); }
        row.push(dark > 2 ? 1 : 0);
      }
      grid.push(row);
    }
    return readGrid(grid);
  };
  const flat = (x, y) => ({ x: a.x + (x - 3.5) * right.x + (y - 3.5) * down.x, y: a.y + (x - 3.5) * right.y + (y - 3.5) * down.y });
  const text = sample(flat);
  if (text || size < 25) return text;
  // Na fotke zboku spresní štvrtý roh malá zameriavacia značka.
  const guess = flat(size - 6.5, size - 6.5);
  let best = null;
  let bestScore = 20;
  for (let j = -5; j <= 5; j += 0.34) for (let i = -5; i <= 5; i += 0.34) {
    const x = guess.x + i * right.x + j * down.x;
    const y = guess.y + i * right.y + j * down.y;
    let score = -(Math.abs(i) + Math.abs(j)) / 20;
    for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) score += at(x + u * right.x + v * down.x, y + u * right.y + v * down.y) === (Math.max(Math.abs(u), Math.abs(v)) === 1 ? 0 : 1) ? 1 : 0;
    if (score > bestScore) { bestScore = score; best = { x, y }; }
  }
  if (!best) return null;
  // Priesečníky dopočítame z rohov: a, b, best, c nie sú štvorec, preto hľadáme štvrtý roh tak, aby značka sedela.
  let corner = { x: b.x + c.x - a.x, y: b.y + c.y - a.y };
  const t = (size - 10) / span;
  for (let n = 0; n < 12; n++) {
    const p = quad([a, b, corner, c])(t, t);
    corner = { x: corner.x + (best.x - p.x), y: corner.y + (best.y - p.y) };
  }
  const map = quad([a, b, corner, c]);
  return sample((x, y) => map((x - 3.5) / span, (y - 3.5) / span));
}

/** Text prvého QR kódu v obraze RGBA, alebo null. */
export function decodeQR(image) { return findQR(image)?.text ?? null; }

/** Text QR kódu a top: kde na výšku začína, od 0 do 1. */
export function findQR(image) {
  const { width, height } = image;
  for (const bits of blackAndWhite(image)) {
    for (const inverted of [false, true]) {
      if (inverted) for (let i = 0; i < bits.length; i++) bits[i] ^= 1;
      for (const corner of corners(findFinders(bits, width, height))) {
        const guess = Math.round((corner.modules + 7 - 17) / 4);
        for (const version of [guess, guess + 1, guess - 1]) {
          if (version < 1 || version > ALIGN.length) continue;
          const text = readAt(bits, width, height, corner, version * 4 + 17);
          if (text) {
            const { a, b, c, module } = corner;
            const top = Math.min(a.y, b.y, c.y, b.y + c.y - a.y) - module * 3.5;
            return { text, top: Math.max(0, top / height) };
          }
        }
      }
    }
  }
  return null;
}
