# Karty

Vernostné karty na jednom mieste, vždy poruke pri pokladni. Webová aplikácia, ktorú si pridáš na plochu telefónu. Funguje aj bez internetu a nepotrebuje účet.

**[Otvoriť Karty](https://jookysk.github.io/karty/)**

<img src="ukazka.jpg" alt="Hlavná obrazovka s farebnými kartami obchodov" width="300">

## Čo vie

- **Pridať kartu** naskenovaním čiarového alebo QR kódu, z fotky alebo opísaním čísla.
- **Pridať viac kariet naraz** z viacerých screenshotov.
- **Prečítať názov obchodu z fotky**, podľa loga alebo podľa textu.
- **Ukázať kód pri pokladni** alebo číslo karty vo veľkom, keď čítačka kód nevidí.
- **Rozoznať obchod podľa názvu** a doplniť logo.
- **Zálohovať a obnoviť** karty cez súbor. Na iPhone aj jedným ťuknutím na iCloud Drive.
- **Hľadať a triediť** karty podľa názvu alebo posledného použitia.
- Tmavý režim a veľké písmo podľa nastavenia telefónu.

Zobrazí kódy EAN-13, EAN-8, Code 128 a QR.

## Ako si ju dať na plochu iPhonu

1. Otvor [jookysk.github.io/karty](https://jookysk.github.io/karty/) v Safari.
2. Otvor ponuku vedľa adresy a zvoľ **Zdieľať**.
3. Rozbaľ ďalšie možnosti a ťukni na **Pridať na plochu**.
4. Karty pridávaj až v aplikácii na ploche. Tie, ktoré pridáš v Safari, sa do nej neprenesú.

## Ako si ju dať na plochu Androidu

1. Otvor [jookysk.github.io/karty](https://jookysk.github.io/karty/) v Chrome.
2. Ťukni na ponuku **⋮** vpravo hore.
3. Zvoľ **Pridať na plochu** alebo **Inštalovať aplikáciu**. Názov sa líši podľa verzie.

Na Androide aplikácia zatiaľ nebola vyskúšaná. Ak niečo nefunguje, založ [issue](https://github.com/jookySK/karty/issues).

## Záloha na iCloud jedným ťuknutím

Na iPhone si raz vytvoríš skratku. Potom stačí v Kartách ťuknúť na **Zálohovať** a skratka uloží karty na iCloud Drive. Rovnaký návod je aj v aplikácii dole pod **Nastaviť zálohu na iCloud**.

1. V appke **Skratky** vytvor novú skratku.
2. Vyhľadaj akciu **Uložiť súbor** a ťukni na ňu.
3. Podrž prst na modrom slove **Súbor** a vyber **Vstup skratky**.
4. Ťukni na modrú šípku a vypni **Opýtať sa na miesto uloženia**.
5. Do poľa **Podcesta** napíš `Karty.txt`.
6. Zapni **Prepísať súbor, ak existuje**.
7. Hore ťukni na názov skratky, zvoľ **Premenovať** a napíš `Karty`.
8. V Kartách otvor **Nastaviť zálohu na iCloud** a ťukni na **Vyskúšať zálohu**. Keď sa Skratky opýtajú na povolenie, zvoľ **Vždy povoliť**.

Zálohu nájdeš v Súboroch na iCloud Drive, v priečinku Skratky. Obnovíš ju cez **Obnoviť**, stačí vybrať súbor Karty. Každá nová záloha prepíše predchádzajúcu, preto v novom telefóne karty najprv obnov.

## Prenos do iného telefónu

Karty sa medzi telefónmi neprenášajú samy. V starom telefóne ťukni na **Zálohovať**, súbor si pošli do nového a tam zvoľ **Obnoviť zo zálohy**. Doplnia sa iba chýbajúce karty.

Na iPhone sa záloha dá uložiť do Súborov, napríklad na iCloud Drive. Na Androide sa uloží medzi stiahnuté súbory.

## Súkromie

Karty sú uložené iba v tvojom telefóne. Aplikácia ich nikam neposiela, nemá účty, reklamy ani meranie návštevnosti. Fotky sa čítajú priamo v telefóne.

Keď aplikáciu z plochy odstrániš, zmažú sa aj karty v nej. Predtým si ulož zálohu. Súbor so zálohou nie je zašifrovaný, preto ho neposielaj nikomu inému.

## Obmedzenia

- Zálohu treba spustiť ťuknutím, webová aplikácia nesmie ukladať súbory sama. Keď sa karty zmenia, pripomenie ti ju.
- Pri zálohe na iCloud sa otvorí appka Skratky, späť sa dostaneš ťuknutím na **Karty** vľavo hore.
- Názov prečítaný z fotky môže byť nesprávny alebo chýbať, preto ho pred uložením skontroluj.
- Čítanie textu sa pri prvom použití stiahne (asi 5,5 MB). Potom funguje aj bez internetu.
- Niektoré obchody menia kód vo svojej aplikácii. Uložený screenshot takého kódu môže prestať platiť.

## Pre vývojárov

Čisté HTML, CSS a JavaScript bez zostavovania. Jediná knižnica je [Tesseract.js](https://github.com/naptha/tesseract.js) na čítanie textu, v priečinku `ocr` aj s licenciou Apache 2.0. Service worker potrebuje `localhost` alebo HTTPS:

```bash
python3 -m http.server 8000
```

Potom otvor `http://localhost:8000`.

| Súbor | Na čo je |
| --- | --- |
| `index.html`, `style.css` | stránka a vzhľad |
| `app.js` | obrazovky, skener, import fotiek |
| `codes.js` | kreslenie a čítanie kódov |
| `qr.js` | čítanie QR kódov |
| `ocr.js`, `names.js` | názov obchodu z fotky |
| `lines.js`, `shapes.js` | hľadanie písma a porovnanie s tvarmi značiek |
| `ocr/` | nezmenený Tesseract.js a slovenské dáta |
| `store.js` | ukladanie kariet |
| `logos.js`, `logos/` | logá podľa názvu obchodu |
| `sw.js` | režim bez internetu |

Pri každej zmene súborov zvýš verziu `CACHE` v `sw.js` aj `VERSION` v `app.js`, inak telefóny ostanú pri starej. Nové súbory pridaj aj do zoznamu `FILES`.

## Logá

Logá a názvy obchodov sú ochranné známky ich vlastníkov. Slúžia iba na rozoznanie karty, aplikácia s obchodmi nie je nijako spojená. Obrázky pochádzajú z [Wikimedia Commons](https://commons.wikimedia.org/), kde sú označené ako voľné diela, a sú zmenšené a orezané. Ak si vlastníkom loga a prekáža ti tu, založ [issue](https://github.com/jookySK/karty/issues) a odstránime ho.
