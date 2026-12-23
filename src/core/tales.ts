import type { FolkId } from '../actors/folk';
import type { Side } from '../game/side';
import type { Item } from '../game/gear';

export interface Tale {
  name: string;
  role: string;
  /** First meeting; for givers it ends with the quest. */
  meet: string[];
  /** The quest is not finished yet. */
  wait?: string[];
  done?: string[];
  after: string[];
}
export interface Tales {
  folk: Record<FolkId, Tale>;
  side: Record<Side, { name: string; go: string; back: string }>;
  gear: Record<Item, { name: string; text: string }>;
}

const EN: Tales = {
  folk: {
    tobias: {
      name: 'Tobias',
      role: 'The lamplighter',
      meet: [
        'A light! A real, warm light in a hand. I have not seen one since I was a boy.',
        'I look after the lanterns of this road. When the choir went silent, four of them died and no spark will wake them.',
        'Your fire could. If you pass a dark lantern, give it a touch of the sun. I will see it from here.',
      ],
      wait: ['There are still dark lanterns along the road, all of them before the bridge. Look to the sides, not only ahead.'],
      after: [
        'Look at it. The whole road is lit. I had forgotten how long it is.',
        'Ring them all, the bells. We will be listening.',
      ],
    },
    hana: {
      name: 'Hana',
      role: 'The miller',
      meet: [
        'The wind turns the sails, but what for? Without sun there is no grain.',
        'My grandfather hid a blade when the knights came for iron. Thin as a thorn, he used to say, and just as quick.',
        'He put it away from the road, on the other side from the mill, and let the brambles grow over it. No one ever got through them. Fire might.',
      ],
      after: [
        'Opposite the mill, away from the road. And mind the brambles.',
        'When the sun is back, I will bake you a loaf as big as a wheel.',
      ],
    },
    borek: {
      name: 'Borek',
      role: 'The smith',
      meet: [
        'Do not look at me like that. A smith without a hammer is just a big man in an apron.',
        'Rusty Casimir took it. A guard twice as wide as the others, he stands among the houses before the bridge and does not let anyone near.',
        'Bring me my hammer and I will put something into your armour that no one else can make.',
      ],
      wait: ['Casimir stands among the houses before the bridge. When he hides behind his shield, burn him out of it.'],
      done: [
        'That is it! Feel the weight. Forty years we have been together, longer than with my wife.',
        'Hold still. There. A plate with a glass heart in it. It will take a blow that would have ended you.',
      ],
      after: ['The forge is hot again. When this is over, come for a proper blade.'],
    },
    marta: {
      name: 'Marta',
      role: 'The bell keeper’s widow',
      meet: [
        'My Matthew rang this bell for fifty years. He went to the keep to ask why the others were silent, and did not return.',
        'He loved marigolds. The valley was full of them once. I would like to lay three of them under his bell.',
        'They only grow in quiet corners now, behind the houses. My legs will not take me there.',
      ],
      wait: ['Marigolds shine a little in the dark, you cannot miss them. Behind the houses, by the fences, off the road.'],
      done: [
        'Three of them. And they still smell of summer.',
        'Take this. Matthew found it on the tower, a feather of the bird that brings the morning. It would have burned for him, had he taken it along.',
      ],
      after: ['Can you hear it? When it rings, it is as if he were up there again.'],
    },
    vitek: {
      name: 'Vitek',
      role: 'A boy from the square',
      meet: [
        'Is it true that you can throw the sun? Show me! No, not at me!',
        'I have seen a chest. A big one, with gold on it. Over the bridge, behind the last house. I was not supposed to go there.',
      ],
      after: ['When I grow up I will have a sword too. And a horse. And no bedtime.'],
    },
    lucie: {
      name: 'Lucia',
      role: 'A voice of the drowned choir',
      meet: [
        'Do not be afraid. I sang here once. Now I am only what remained of the song.',
        'The Abbot shut three of our voices in cages so that the choir could never finish the last verse.',
        'Break the cages and let them go. One is by the pillars, the others are in the galleries.',
      ],
      wait: ['I can still hear them, trapped. In the galleries and by the pillars. Your sword is enough, or your fire.'],
      done: [
        'I hear all of them. After a hundred years, the whole verse.',
        'This little bell gave us the note. Strike in the same moment as your foe and it will give you strength.',
      ],
      after: ['We are singing for you. Up there, in the high choir, do not listen to him. Listen to us.'],
    },
    pilgrim: {
      name: 'The old pilgrim',
      role: 'He has been here before',
      meet: [
        'So someone did ring the last bell. I got as far as this ridge, forty years ago. Then I saw what sleeps under the sun.',
        'His name is Vhar. He strikes from above, and when his head hits the ground, he needs a while to lift it. That is your moment.',
        'Take what light I have left. I kept it for the way home, but I would rather see the morning from here.',
      ],
      after: [
        'When the altars go dark, leave him be and light them again. The dark is his armour.',
        'Go on. I will watch the horizon.',
      ],
    },
  },
  side: {
    lamps: { name: 'The dark lanterns', go: 'Light the lanterns', back: '' },
    hammer: { name: 'The smith’s hammer', go: 'Defeat Rusty Casimir', back: 'Return the hammer to Borek' },
    flowers: { name: 'Marigolds for Matthew', go: 'Find marigolds', back: 'Bring the marigolds to Marta' },
    voices: { name: 'Three caged voices', go: 'Break the cages', back: 'Return to Lucia' },
  },
  gear: {
    dawn: { name: 'Dawnblade', text: 'The sword you set out with. Balanced in everything.' },
    thorn: { name: 'Thorn', text: 'Cuts a third faster and reaches further, the third cut is weaker by 1.' },
    breaker: { name: 'Bellbreaker', text: 'Slow and heavy. Cuts deal 2, the third one 1 more, and every one breaks a guard.' },
    ember: { name: 'Emberblade', text: 'Every hit returns a third of the sunfire to your hand. Slightly shorter.' },
    feather: { name: 'Phoenix feather', text: 'Once per checkpoint, a deadly blow leaves you with two hearts.' },
    bell: { name: 'Choir bell', text: 'A countered blow heals one heart, and there is more time to counter.' },
    wind: { name: 'Windmill knot', text: 'Breath for dashes returns much faster.' },
    coal: { name: 'Hungry coal', text: 'A defeated foe refills the sunfire and gives 1 more light.' },
  },
};
const CS: Tales = {
  folk: {
    tobias: {
      name: 'Tobiáš',
      role: 'Lampář',
      meet: [
        'Světlo! Opravdové, teplé světlo v dlani. Naposledy jsem takové viděl jako kluk.',
        'Starám se o lucerny u téhle cesty. Když chór ztichl, čtyři z nich zhasly a žádná jiskra je nevzbudí.',
        'Tvůj oheň by mohl. Až půjdeš kolem tmavé lucerny, dej jí kousek slunce. Já to odsud uvidím.',
      ],
      wait: ['U cesty jsou pořád tmavé lucerny, všechny před mostem. Dívej se i do stran, nejen dopředu.'],
      after: [
        'Podívej na to. Celá cesta svítí. Už jsem zapomněl, jak je dlouhá.',
        'Rozezni je všechny, ty zvony. Budeme poslouchat.',
      ],
    },
    hana: {
      name: 'Hana',
      role: 'Mlynářka',
      meet: [
        'Vítr točí lopatkami, ale k čemu? Bez slunce není obilí.',
        'Děda schoval čepel, když si rytíři přišli pro železo. Tenká jako trn, říkával, a stejně rychlá.',
        'Uložil ji stranou od cesty, na opačné straně než mlýn, a nechal ji zarůst ostružiním. Nikdo se tím neprosekal. Oheň by mohl.',
      ],
      after: ['Naproti mlýnu, stranou od cesty. A pozor na ostružiní.', 'Až se vrátí slunce, upeču ti bochník velký jako kolo.'],
    },
    borek: {
      name: 'Bořek',
      role: 'Kovář',
      meet: [
        'Nedívej se tak na mě. Kovář bez kladiva je jen velký chlap v zástěře.',
        'Vzal mi ho Rezavý Kazimír. Strážce dvakrát širší než ostatní, stojí mezi domy před mostem a nikoho k sobě nepustí.',
        'Přines mi kladivo a já ti do zbroje zasadím něco, co nikdo jiný neumí.',
      ],
      wait: ['Kazimír stojí mezi domy před mostem. Když se schová za štít, vypal ho zpoza něj ohněm.'],
      done: [
        'To je ono! Jen to potěžkej. Čtyřicet let jsme spolu, déle než s mou ženou.',
        'Chvilku se nehýbej. Tak. Plát se skleněným srdcem. Vydrží ránu, která by tě jinak složila.',
      ],
      after: ['Výheň zase hřeje. Až bude po všem, stav se pro pořádnou čepel.'],
    },
    marta: {
      name: 'Marta',
      role: 'Vdova po zvoníkovi',
      meet: [
        'Můj Matouš zvonil na tenhle zvon padesát let. Pak se šel na hrad zeptat, proč ostatní mlčí, a nevrátil se.',
        'Miloval měsíčky. Kdysi jich bylo plné údolí. Ráda bych mu tři položila pod zvon.',
        'Rostou už jen v tichých koutech za domy. Mě tam nohy nedonesou.',
      ],
      wait: ['Měsíčky ve tmě trochu září, nejde je přehlédnout. Za domy, u plotů, stranou od cesty.'],
      done: [
        'Tři. A pořád voní létem.',
        'Vezmi si tohle. Matouš to našel na věži, pírko ptáka, který nosí ráno. Hořelo by i pro něj, kdyby si ho byl vzal s sebou.',
      ],
      after: ['Slyšíš? Když zvoní, je to, jako by tam nahoře zase stál.'],
    },
    vitek: {
      name: 'Vítek',
      role: 'Kluk z náměstí',
      meet: [
        'Je pravda, že umíš házet slunce? Ukaž! Ne, na mě ne!',
        'Viděl jsem truhlu. Velkou, se zlatem. Za mostem, za posledním domem. Neměl jsem tam chodit.',
      ],
      after: ['Až vyrostu, budu mít taky meč. A koně. A nikdy nepůjdu spát.'],
    },
    lucie: {
      name: 'Lucie',
      role: 'Hlas utopeného chóru',
      meet: [
        'Neboj se. Kdysi jsem tu zpívala. Teď jsem jen to, co z písně zbylo.',
        'Opat zavřel tři naše hlasy do klecí, aby chór nikdy nedozpíval poslední sloku.',
        'Rozbij klece a pusť je. Jedna je u sloupů, ostatní v galeriích.',
      ],
      wait: ['Pořád je slyším, uvězněné. V galeriích a u sloupů. Stačí tvůj meč nebo oheň.'],
      done: [
        'Slyším je všechny. Po sto letech celou sloku.',
        'Tenhle zvonek nám dával tón. Udeř ve stejné chvíli jako nepřítel a dodá ti sílu.',
      ],
      after: ['Zpíváme pro tebe. Tam nahoře na kůru neposlouchej jeho. Poslouchej nás.'],
    },
    pilgrim: {
      name: 'Starý poutník',
      role: 'Už tu jednou byl',
      meet: [
        'Takže někdo přece rozezněl poslední zvon. Já došel až na tenhle hřeben, před čtyřiceti lety. Pak jsem uviděl, co spí pod sluncem.',
        'Jmenuje se Vhar. Bije shora, a když mu hlava dopadne na zem, chvíli mu trvá, než ji zvedne. To je tvoje chvíle.',
        'Vezmi si světlo, co mi zbylo. Šetřil jsem ho na cestu domů, ale radši uvidím ráno odsud.',
      ],
      after: ['Až zhasnou oltáře, nech ho být a znovu je zapal. Tma je jeho zbroj.', 'Jdi. Já budu hlídat obzor.'],
    },
  },
  side: {
    lamps: { name: 'Zhaslé lucerny', go: 'Rozsviť lucerny', back: '' },
    hammer: { name: 'Kovářovo kladivo', go: 'Poraz Rezavého Kazimíra', back: 'Vrať kladivo Bořkovi' },
    flowers: { name: 'Měsíčky pro Matouše', go: 'Najdi měsíčky', back: 'Dones měsíčky Martě' },
    voices: { name: 'Tři hlasy v kleci', go: 'Rozbij klece', back: 'Vrať se za Lucií' },
  },
  gear: {
    dawn: { name: 'Meč úsvitu', text: 'Meč, se kterým cesta začala. Ve všem vyvážený.' },
    thorn: { name: 'Trn', text: 'Seká o třetinu rychleji a dosáhne dál, třetí sek je o 1 slabší.' },
    breaker: { name: 'Zvonolam', text: 'Pomalý a těžký. Seky uberou 2, třetí ještě o 1 víc, a každý prorazí kryt.' },
    ember: { name: 'Žhavá čepel', text: 'Každý zásah vrátí do ruky třetinu slunečního ohně. Je o kousek kratší.' },
    feather: { name: 'Pírko fénixe', text: 'Jednou za záchytný bod ti smrtelná rána nechá dva životy.' },
    bell: { name: 'Zvonek chóru', text: 'Odražená rána vyléčí jeden život a na odražení je víc času.' },
    wind: { name: 'Uzel z mlýna', text: 'Síla na úskoky se vrací mnohem rychleji.' },
    coal: { name: 'Hladový uhlík', text: 'Poražený nepřítel ti hned dobije oheň a dá o 1 světlo víc.' },
  },
};
export const TALES = { en: EN, cs: CS };
