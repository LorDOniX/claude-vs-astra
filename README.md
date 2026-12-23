# Wayfarer

Prohlížečové RPG z pohledu první osoby podle hry z videa „GPT-6.3 Astra Is... Okay, HOW“.
Vite, TypeScript, Three.js. Modely, textury, hudba i zvuky vznikají v kódu, hra nestahuje žádné soubory.

## Spuštění

Nejrychleji: otevři dvojklikem `Wayfarer.html` v Chromu nebo Edgi.

Ze zdrojových souborů (potřebuje Node.js 22 nebo novější):

```
npm install
npm run dev
```

- `npm run build` vytvoří web ve složce `dist`
- `npm run build:single` vytvoří hru v jednom souboru `dist-single/index.html`

## Ovládání

| Klávesa | Akce |
| --- | --- |
| W A S D, myš | pohyb, rozhlížení |
| Shift | běh |
| Mezerník | úskok, projde čepelí i rudým prstencem |
| Levé tlačítko | úder mečem |
| Pravé tlačítko nebo E | sluneční oheň |
| Tab | průvodce |
| L (v menu) | čeština / angličtina |
| Q | kvalita grafiky |
| C | uzamknout nebo uvolnit myš |
| M | zvuk |
| Esc | pauza |

## Uzamčení myši

Po kliknutí do hry se myš uzamkne: kurzor zmizí a otáčet se dá bez omezení. Klávesa Esc ji uvolní a hru pozastaví.
Volbu najdeš v menu, ve hře ji přepíná klávesa C. Některá vložená okna a náhledy uzamčení nedovolí,
hra to pak oznámí a otáčí se najetím kurzoru k okraji obrazu. V Chromu a Edgi uzamčení funguje.

## Kde co je

- `src/world`: údolí (`vale.ts`), katedrála (`keep.ts`), domy a stromy (`props.ts`), obloha
- `src/actors`: meč a ruce (`viewmodel.ts`), postavy (`rig.ts`), chování nepřátel a bosse (`enemies.ts`)
- `src/game`: průběh hry (`game.ts`), ukazatele na obrazovce (`hud.ts`)
- `src/gfx`: textury, materiály, částice, závěrečné zpracování obrazu
- `src/core`: zvuk a hudba (`audio.ts`), texty (`i18n.ts`)

Písma Cinzel a EB Garamond mají licenci SIL OFL.
