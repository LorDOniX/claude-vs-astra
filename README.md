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

Kdo nespěchá, potká po cestě lidi. Zlatý znak nad hlavou znamená, že mají co říct. Čtyři z nich dají vedlejší úkol
za světlo, srdce navíc nebo amulet. Cíl úkolu ukazuje na kompasu modrý znak.

## Ovládání

| Klávesa | Akce |
| --- | --- |
| W A S D, myš | pohyb, rozhlížení |
| Shift | běh |
| Mezerník | úskok, projde čepelí i rudým prstencem |
| Levé tlačítko | úder mečem |
| Pravé tlačítko | sluneční oheň |
| E | mluvit s člověkem, otevřít truhlu, jinak sluneční oheň |
| Tab | průvodce |
| L (v menu) | čeština / angličtina |
| U | vylepšení postavy, kupuje se klávesami 1, 2 a 3 |
| I | výbava |
| O (v menu a v pauze) | nastavení |
| Q | kvalita grafiky |
| C | uzamknout nebo uvolnit myš |
| M | zvuk |
| Esc | pauza |

### Ovladač

Stačí ho připojit a stisknout tlačítko, nápovědy se přepnou samy. Názvy jsou z ovladače Xbox.

| Ovladač | Akce |
| --- | --- |
| Levá páčka | pohyb, naplno běh |
| Pravá páčka | rozhlížení |
| RT nebo X | úder mečem |
| LT nebo LB | sluneční oheň |
| A nebo B | úskok, v menu potvrdit a zpět |
| Y | mluvit, otevřít truhlu |
| Křížek nahoru, vpravo | vylepšení, výbava |
| View, Menu | průvodce, pauza |

Vibrace se vypínají v nastavení. Fungují v Chromu a Edgi.

## Ukládání a nastavení

Postup se ukládá sám u každého zvonu, kola, ohniště a brány, po výhře i při nákupu vylepšení. Po otevření hry nabídne menu
pokračování. Nová cesta uložený postup smaže, proto se potvrzuje dvakrát. Uložená hra patří k prohlížeči a k místu,
odkud hru otevíráš: `Wayfarer.html` a `npm run dev` mají každý svou.

V nastavení je citlivost myši, celková hlasitost, hudba a obtížnost (mírná, běžná, těžká).

## Vylepšení

Poražení nepřátelé pouštějí světlo. Meč, oheň i úskok mají tři stupně za 5, 8 a 12 světel a každý stupeň přidá novou
vlastnost, například vlnu ze třetího úderu nebo výbuch ohně. Na všechno stačí světlo jen tomu, kdo hledá truhly a pomáhá lidem.

## Výbava

Truhly stojí stranou od cesty, některé hlídá trní, které spálí jen sluneční oheň. V ruce je jeden meč a na krku jeden amulet.

| Meč | Boj |
| --- | --- |
| Meč úsvitu | vyvážený, s ním začínáš |
| Trn | rychlejší a delší, slabší třetí úder |
| Zvonolam | pomalý a těžký, každý úder prorazí kryt |
| Žhavá čepel | zásahy vracejí oheň do ruky, trochu kratší |

Amulety jednou zachrání před smrtí, léčí za odražené rány, rychleji vracejí dech nebo dobíjejí oheň za poražené.

## Nová cesta plus a návštěvy

Po dohrání jde začít znovu s vylepšeními, světlem i výbavou. Nepřátel je víc, vydrží víc a útočí rychleji, a to v každém dalším kole.
Z menu jde také navštívit místo nebo bosse, kam ses už dostal(a). Uložená cesta přitom zůstane, jak je. U bossů se pamatuje nejlepší čas.

## Uzamčení myši

Po kliknutí do hry se myš uzamkne: kurzor zmizí a otáčet se dá bez omezení. Klávesa Esc ji uvolní a hru pozastaví.
Volbu najdeš v menu, ve hře ji přepíná klávesa C. Některá vložená okna a náhledy uzamčení nedovolí,
hra to pak oznámí a otáčí se najetím kurzoru k okraji obrazu. V Chromu a Edgi uzamčení funguje.

## Kde co je

- `src/world`: údolí (`vale.ts`), katedrála (`keep.ts`), hřeben nad lávou (`crown.ts`), truhly a předměty úkolů (`finds.ts`), domy a stromy (`props.ts`), obloha
- `src/actors`: meč a ruce (`viewmodel.ts`), postavy (`rig.ts`), lidé (`folk.ts`), nepřátelé a opat (`enemies.ts`), psi a Požírač slunce (`beasts.ts`)
- `src/game`: průběh hry (`game.ts`), vylepšení (`upgrades.ts`), výbava (`gear.ts`), vedlejší úkoly (`side.ts`),
  ovladač (`gamepad.ts`), ukazatele na obrazovce (`hud.ts`)
- `src/gfx`: textury, materiály, částice, závěrečné zpracování obrazu
- `src/core`: zvuk a hudba (`audio.ts`), texty (`i18n.ts`, rozhovory `tales.ts`), uložený postup a nastavení (`store.ts`)

Písma Cinzel a EB Garamond mají licenci SIL OFL.
