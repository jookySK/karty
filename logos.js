// Logo obchodu podľa názvu karty.
export const LOGOS = {
  "tesco": ["tesco", "clubcard"],
  "lidl": ["lidl"],
  "kaufland": ["kaufland"],
  "billa": ["billa"],
  "terno": ["terno"],
  "dm": ["dm"],
  "teta": ["teta"],
  "rossmann": ["rossmann"],
  "sephora": ["sephora"],
  "douglas": ["douglas"],
  "yves-rocher": ["yves rocher"],
  "dr-max": ["dr max", "drmax"],
  "benu": ["benu"],
  "hm": ["h&m", "h & m", "hm"],
  "ca": ["c&a", "c & a"],
  "zara": ["zara"],
  "reserved": ["reserved"],
  "lindex": ["lindex"],
  "new-yorker": ["new yorker"],
  "pepco": ["pepco"],
  "kik": ["kik"],
  "deichmann": ["deichmann"],
  "decathlon": ["decathlon"],
  "intersport": ["intersport"],
  "alza": ["alza"],
  "nay": ["nay"],
  "datart": ["datart"],
  "ikea": ["ikea"],
  "jysk": ["jysk"],
  "hornbach": ["hornbach"],
  "obi": ["obi"],
  "bauhaus": ["bauhaus"],
  "mountfield": ["mountfield"],
  "merkury-market": ["merkury market", "merkury"],
  "action": ["action"],
  "slovnaft": ["slovnaft"],
  "omv": ["omv"],
  "orlen": ["orlen"],
  "panta-rhei": ["panta rhei"],
  "dracik": ["dracik"],
  "tchibo": ["tchibo"],
  "costa": ["costa"],
  "mcdonalds": ["mcdonald's", "mcdonalds", "mcdonald"],
  "kfc": ["kfc"],
  "burger-king": ["burger king"],
};

const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('’', "'").replace(/[^\p{L}\p{N}&']+/gu, ' ').trim();

/** Názov obrázka s logom, alebo null, keď obchod nepoznáme. Hľadajú sa iba celé slová. */
export function logoFor(name) {
  const words = ` ${plain(name)} `;
  return Object.keys(LOGOS).find((logo) => LOGOS[logo].some((find) => words.includes(` ${find} `))) ?? null;
}
