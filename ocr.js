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

  /** Názov obchodu z fotky (súbor alebo adresa), alebo null. */
  async read(source) {
    const canvas = await draw(source);
    const isScreenshot = canvas.height > canvas.width * 1.7;
    const rows = rowsAbove(canvas, isScreenshot);
    const logo = logoIn(rows);
    if (logo) return nameOfLogo(logo);
    const lines = await this.lines(canvas, SPARSE);
    return knownName(lines) ?? await this.#oneByOne(rows, canvas.width) ?? guessName(lines, isScreenshot);
  }

  /** Známy obchod v písme na farebnej ploche: riadok po riadku, bez pozadia. */
  async #oneByOne(rows, width) {
    for (const line of rows.filter((row) => row.tall > width * 0.022 && row.x1 - row.x0 > row.tall * 1.1).slice(0, 8)) {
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
    return (data.blocks ?? []).flatMap((block) => block.paragraphs).flatMap((paragraph) => paragraph.lines).map((line) => {
      const words = line.words.filter((word) => word.confidence >= 50);
      return {
        text: words.map((word) => word.text).join(' '), confidence: words.length ? Math.min(...words.map((word) => word.confidence)) : 0,
        top: line.bbox.y0 / canvas.height, height: (line.bbox.y1 - line.bbox.y0) / canvas.height,
      };
    }).filter((line) => line.text);
  }

  /** Uvoľní pamäť, čítanie jej potrebuje veľa. */
  close() { this.#closed = true; this.#worker?.then((worker) => worker.terminate()).catch(() => {}); }
}

/** Riadky písma v časti, kde býva logo: pod stavovým riadkom a nie úplne dole. */
function rowsAbove(canvas, isScreenshot) {
  const top = Math.round(canvas.height * (isScreenshot ? 0.045 : 0));
  const bottom = Math.round(canvas.height * (isScreenshot ? 0.65 : 1));
  return textLines(canvas.getContext('2d').getImageData(0, top, canvas.width, bottom - top));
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
