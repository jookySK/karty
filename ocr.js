// Názov obchodu z fotky, všetko priamo v telefóne. Najprv podľa tvaru značky, potom podľa textu.
// Knižnica Tesseract na čítanie textu sa stiahne, až keď ju prvýkrát treba.
import { guessName, knownName, nameOfLogo } from './names.js';
import { textLines, shapeOf, likeness } from './lines.js';
import { SHAPES } from './shapes.js';

const WIDTH = 1000;
const SPARSE = '11'; // text kdekoľvek na obrázku
const LINE = '7'; // jediný riadok
const ALIKE = 0.76; // cudzie nápisy dosahovali najviac 0,64, iné značky 0,74
const at = (file) => new URL(`ocr/${file}`, import.meta.url).href;

async function start() {
  const { default: Tesseract } = await import('./ocr/tesseract.esm.min.js');
  const worker = await Tesseract.createWorker('slk', 1, {
    workerPath: at('worker.min.js'), corePath: at('tesseract-core-simd-lstm.js'), langPath: at('').replace(/\/$/, ''),
    workerBlobURL: false, cacheMethod: 'none', errorHandler: () => {},
  });
  return worker;
}

export class NameReader {
  #worker = null;
  #closed = false;
  #mode = null;

  /**
   * Názov obchodu z fotky (súbor alebo adresa), alebo null.
   * @param codeTop kde na výšku začína kód (0–1). Názov karty je nad ním, pod ním bývajú tlačidlá a letáky iných obchodov.
   */
  async read(source, codeTop) {
    const canvas = await draw(source);
    const isScreenshot = canvas.height > canvas.width * 1.7;
    const start = isScreenshot ? 0.045 : 0; // hodiny a stav batérie
    if (codeTop > start + 0.05) {
      const name = await this.#nameIn(canvas, start, codeTop - 0.01, isScreenshot);
      // Na screenshote radšej nič ako názov z letáka, na fotke kartičky môže byť názov aj pod kódom.
      if (name || isScreenshot) return name;
    } else if (isScreenshot) {
      const name = await this.#nameIn(canvas, start, 0.3, isScreenshot, true);
      if (name) return name;
    }
    return this.#nameIn(canvas, start, isScreenshot ? 0.65 : 1, isScreenshot);
  }

  /** Názov v páse obrázka od top po bottom (0–1). */
  async #nameIn(whole, top, bottom, isScreenshot, onlyKnown = false) {
    const y0 = Math.round(whole.height * top);
    const canvas = document.createElement('canvas');
    canvas.width = whole.width;
    canvas.height = Math.round(whole.height * bottom) - y0;
    canvas.getContext('2d').drawImage(whole, 0, -y0);
    const rows = textLines(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height));
    const logo = logoIn(rows);
    if (logo) return nameOfLogo(logo);
    const lines = (await this.lines(canvas, SPARSE)).map((line) => ({ ...line, top: (y0 + line.top * canvas.height) / whole.height, height: line.height * canvas.height / whole.height }));
    return knownName(lines) ?? await this.#oneByOne(rows, canvas.width) ?? (onlyKnown ? null : guessName(lines, isScreenshot));
  }

  /** Známy obchod v písme na farebnej ploche: riadok po riadku, bez pozadia. */
  async #oneByOne(rows, width) {
    for (const line of rows.filter((row) => row.tall > width * 0.012 && row.x1 - row.x0 > row.tall * 1.1).slice(0, 12)) {
      const name = knownName(await this.lines(drawLine(line), LINE));
      if (name) return name;
    }
    return null;
  }

  async lines(canvas, mode) {
    this.#worker ??= start().catch((error) => { this.#worker = null; throw error; });
    const worker = await this.#worker;
    if (this.#closed) { worker.terminate(); return []; }
    if (this.#mode !== mode) { await worker.setParameters({ tessedit_pageseg_mode: mode }); this.#mode = mode; }
    const { data } = await worker.recognize(canvas, {}, { text: false, blocks: true });
    return (data.blocks ?? []).flatMap((block) => block.paragraphs).flatMap((paragraph) => paragraph.lines).flatMap(parts).map((part) => {
      const words = part.filter((word) => word.confidence >= 50);
      const y0 = Math.min(...words.map((word) => word.bbox.y0));
      const y1 = Math.max(...words.map((word) => word.bbox.y1));
      return {
        text: words.map((word) => word.text).join(' '), confidence: words.length ? Math.min(...words.map((word) => word.confidence)) : 0,
        top: y0 / canvas.height, height: (y1 - y0) / canvas.height,
      };
    }).filter((line) => line.text);
  }

  /** Uvoľní pamäť, čítanie jej potrebuje veľa. */
  close() { this.#closed = true; this.#worker?.then((worker) => worker.terminate()).catch(() => {}); }
}

/** Rozdelí riadok tam, kde je medzi slovami veľká medzera: logo, názov a tlačidlo vedľa seba. */
function parts(line) {
  const all = [];
  for (const word of line.words) {
    const last = all.at(-1)?.at(-1);
    const height = last && Math.max(last.bbox.y1 - last.bbox.y0, word.bbox.y1 - word.bbox.y0);
    if (last && word.bbox.x0 - last.bbox.x1 < height * 0.8) all.at(-1).push(word); else all.push([word]);
  }
  return all;
}

/** Značka, ktorej sa niektorý riadok podobá najviac, alebo null. */
function logoIn(rows) {
  let best = { score: ALIKE, logo: null };
  for (const row of rows) {
    if (row.letters < 2) continue;
    const shape = shapeOf(row);
    for (const known of SHAPES) { const score = likeness(shape, known); if (score > best.score) best = { score, logo: known.logo }; }
  }
  return best.logo;
}

async function draw(source) {
  const url = typeof source === 'string' ? source : URL.createObjectURL(source);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, WIDTH / Math.min(image.naturalWidth, image.naturalHeight), 2400 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally { if (url !== source) URL.revokeObjectURL(url); }
}

/** Čierne písmená na bielom, vysoké tak, ako to čítačke vyhovuje. */
function drawLine(line) {
  const width = line.x1 - line.x0;
  const height = line.y1 - line.y0;
  const mask = document.createElement('canvas');
  mask.width = width;
  mask.height = height;
  const context = mask.getContext('2d');
  const image = context.createImageData(width, height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) image.data.fill(line.ink(line.x0 + x, line.y0 + y) ? 0 : 255, (y * width + x) * 4, (y * width + x) * 4 + 3);
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
  context.putImageData(image, 0, 0);
  const scale = 44 / line.tall;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale) + 40;
  canvas.height = Math.round(height * scale) + 40;
  const target = canvas.getContext('2d');
  target.fillStyle = '#fff';
  target.fillRect(0, 0, canvas.width, canvas.height);
  target.imageSmoothingQuality = 'high';
  target.drawImage(mask, 20, 20, canvas.width - 40, canvas.height - 40);
  return canvas;
}
