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

## Cesta

1. **Údolí**: rozezni tři zvony slunečním ohněm.
2. **Katedrála**: otoč kola, zopakuj melodii zvonů a poraz opata.
3. **Popelavá koruna**: zapal tři sluneční ohniště na hřebeni nad lávou a svrhni Požírače slunce.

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
| U | vylepšení postavy, kupuje se klávesami 1, 2 a 3 |
| O (v menu a v pauze) | nastavení |
| Q | kvalita grafiky |
| C | uzamknout nebo uvolnit myš |
| M | zvuk |
| Esc | pauza |

## Ukládání a nastavení

Postup se ukládá sám u každého zvonu, kola, ohniště a brány, po výhře i při nákupu vylepšení. Po otevření hry nabídne menu
pokračování. Nová cesta uložený postup smaže, proto se potvrzuje dvakrát. Uložená hra patří k prohlížeči a k místu,
odkud hru otevíráš: `Wayfarer.html` a `npm run dev` mají každý svou.

V nastavení je citlivost myši, celková hlasitost, hudba a obtížnost (mírná, běžná, těžká).

## Vylepšení

Poražení nepřátelé pouštějí světlo. Meč, oheň i úskok mají tři stupně za 5, 8 a 12 světel a každý stupeň přidá novou
vlastnost, například vlnu ze třetího úderu nebo výbuch ohně. Na všechno světlo za jednu cestu nestačí.

## Uzamčení myši

Po kliknutí do hry se myš uzamkne: kurzor zmizí a otáčet se dá bez omezení. Klávesa Esc ji uvolní a hru pozastaví.
Volbu najdeš v menu, ve hře ji přepíná klávesa C. Některá vložená okna a náhledy uzamčení nedovolí,
hra to pak oznámí a otáčí se najetím kurzoru k okraji obrazu. V Chromu a Edgi uzamčení funguje.

## Kde co je

- `src/world`: údolí (`vale.ts`), katedrála (`keep.ts`), hřeben nad lávou (`crown.ts`), domy a stromy (`props.ts`), obloha
- `src/actors`: meč a ruce (`viewmodel.ts`), postavy (`rig.ts`), nepřátelé a opat (`enemies.ts`), psi a Požírač slunce (`beasts.ts`)
- `src/game`: průběh hry (`game.ts`), vylepšení (`upgrades.ts`), ukazatele na obrazovce (`hud.ts`)
- `src/gfx`: textury, materiály, částice, závěrečné zpracování obrazu
- `src/core`: zvuk a hudba (`audio.ts`), texty (`i18n.ts`), uložený postup a nastavení (`store.ts`)

Písma Cinzel a EB Garamond mají licenci SIL OFL.
