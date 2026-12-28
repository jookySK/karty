// Vyhľadanie riadkov písma v obrázku. Čítačka si nevie poradiť s logom vo farebnom rámčeku, preto jej písmená pripravíme.

/** Body výrazne tmavšie (alebo svetlejšie) než ich okolie. */
function contrast(gray, width, height, lighter, reach) {
  const limit = 30;
  const sums = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let row = 0;
    for (let x = 0; x < width; x += 1) { row += gray[y * width + x]; sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1] + row; }
  }
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const top = Math.max(0, y - reach) * (width + 1);
    const bottom = Math.min(height, y + reach);
    for (let x = 0; x < width; x += 1) {
      const left = Math.max(0, x - reach);
      const right = Math.min(width, x + reach);
      const base = bottom * (width + 1);
      const mean = (sums[base + right] - sums[top + right] - sums[base + left] + sums[top + left]) / ((right - left) * (bottom - top / (width + 1)));
      const value = gray[y * width + x];
      if (lighter ? value > mean + limit : value < mean - limit) mask[y * width + x] = 1;
    }
  }
  return mask;
}

/** Súvislé plochy masky: label pre každý bod a rám každej plochy. */
export function regions(mask, width, height) {
  const labels = new Int32Array(mask.length).fill(-1);
  const stack = new Int32Array(mask.length);
  const found = [];
  for (let start = 0; start < mask.length; start += 1) {
    if (labels[start] !== -1) continue;
    const id = found.length;
    const color = mask[start];
    const area = { id, color, x0: width, y0: height, x1: 0, y1: 0, size: 0, around: start % width ? labels[start - 1] : -1 };
    let count = 1;
    stack[0] = start;
    labels[start] = id;
    while (count) {
      const at = stack[count -= 1];
      const x = at % width;
      const y = (at - x) / width;
      area.size += 1;
      if (x < area.x0) area.x0 = x;
      if (x >= area.x1) area.x1 = x + 1;
      if (y < area.y0) area.y0 = y;
      if (y >= area.y1) area.y1 = y + 1;
      if (x > 0 && labels[at - 1] === -1 && mask[at - 1] === color) { labels[at - 1] = id; stack[count] = at - 1; count += 1; }
      if (x < width - 1 && labels[at + 1] === -1 && mask[at + 1] === color) { labels[at + 1] = id; stack[count] = at + 1; count += 1; }
      if (y > 0 && labels[at - width] === -1 && mask[at - width] === color) { labels[at - width] = id; stack[count] = at - width; count += 1; }
      if (y < height - 1 && labels[at + width] === -1 && mask[at + width] === color) { labels[at + width] = id; stack[count] = at + width; count += 1; }
    }
    found.push(area);
  }
  return { labels, areas: found };
}

const tall = (box) => box.y1 - box.y0;
const wide = (box) => box.x1 - box.x0;

/** Zoskupí písmená vedľa seba do riadkov. */
export function group(letters) {
  const rows = [];
  for (const letter of [...letters].sort((a, b) => a.x0 - b.x0)) {
    const row = rows.find((one) => {
      const last = one.items.at(-1);
      const small = Math.min(tall(last), tall(letter));
      const large = Math.max(tall(last), tall(letter));
      return Math.min(last.y1, letter.y1) - Math.max(last.y0, letter.y0) > small * 0.6 && large < small * 2.2 && letter.x0 - last.x1 < large * 0.9;
    });
    if (row) row.items.push(letter); else rows.push({ items: [letter] });
  }
  return rows.map(({ items }) => ({
    items, x0: Math.min(...items.map((i) => i.x0)), x1: Math.max(...items.map((i) => i.x1)), y0: Math.min(...items.map((i) => i.y0)), y1: Math.max(...items.map((i) => i.y1)),
  }));
}

/** Riadky písma od najväčšieho, každý ako { x0, y0, x1, y1, letters, ink(x, y) }. */
export function textLines({ data, width, height }) {
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i += 1) gray[i] = 0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2];
  const all = [];
  // Široké okolie zvládne veľké logá, úzke malé logá pri okraji farebnej plochy.
  for (const [lighter, reach] of [[false, 0.09], [true, 0.09], [false, 0.035], [true, 0.035]]) {
    const { labels, areas } = regions(contrast(gray, width, height, lighter, Math.round(width * reach)), width, height);
    const isLetter = (area) => tall(area) >= width * 0.012 && tall(area) <= width * 0.24 && wide(area) <= width * 0.34 && wide(area) >= width * 0.004
      && tall(area) < wide(area) * 9 && area.size > 20;
    for (const color of lighter ? [1] : [1, 0]) {
      // Diera v písmene (O, A) nie je písmeno.
      const letters = areas.filter((area) => area.color === color && isLetter(area) && !(color === 0 && area.around >= 0 && isLetter(areas[area.around])));
      for (const row of group(letters)) {
        if (row.items.length > 40) continue;
        // Bodky, mäkčene a drobné znaky patria k riadku, v ktorom ležia.
        const lift = tall(row) * 0.35;
        const ids = new Set(areas.filter((area) => area.color === color && area.x0 >= row.x0 - 2 && area.x1 <= row.x1 + 2 && area.y0 >= row.y0 - lift && area.y1 <= row.y1 + lift
          && !(color === 0 && area.around >= 0 && isLetter(areas[area.around]))).map((area) => area.id));
        const y0 = Math.max(0, Math.round(row.y0 - lift));
        const y1 = Math.min(height, Math.round(row.y1 + lift));
        all.push({ x0: row.x0, x1: row.x1, y0, y1, tall: tall(row), letters: row.items.length, body: [row.y0, row.y1], ink: (x, y) => ids.has(labels[y * width + x]) });
      }
    }
  }
  return all.sort((a, b) => b.tall - a.tall);
}

const COLUMNS = 32;
const ROWS = 12;

/** Tvar riadka v malej mriežke: pomer strán a zaplnenie políčok 0–15. */
export function shapeOf(line) {
  const [top, bottom] = line.body;
  const width = line.x1 - line.x0;
  const height = bottom - top;
  const sums = new Float32Array(COLUMNS * ROWS);
  const counts = new Float32Array(COLUMNS * ROWS);
  for (let y = 0; y < height; y += 1) {
    const row = Math.floor((y * ROWS) / height) * COLUMNS;
    for (let x = 0; x < width; x += 1) {
      const cell = row + Math.floor((x * COLUMNS) / width);
      counts[cell] += 1;
      if (line.ink(line.x0 + x, top + y)) sums[cell] += 1;
    }
  }
  return { aspect: width / height, cells: Array.from(sums, (sum, i) => Math.round((15 * sum) / (counts[i] || 1))) };
}

/** Podobnosť dvoch tvarov od 0 do 1. */
export function likeness(a, b) {
  if (Math.abs(Math.log(a.aspect / b.aspect)) > 0.15) return 0;
  let apart = 0;
  let total = 0;
  for (let i = 0; i < a.cells.length; i += 1) { apart += Math.abs(a.cells[i] - b.cells[i]); total += Math.max(a.cells[i], b.cells[i]); }
  return total ? 1 - apart / total : 0;
}
