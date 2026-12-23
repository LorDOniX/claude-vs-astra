import { T, tales, tr, Key, onPad } from '../core/i18n';
import type { Area, BossId, Progress, Records, Settings } from '../core/store';
import { clamp } from '../core/util';
import { CHARMS, Item, noGear, SWORDS } from './gear';
import { SIDE, Side } from './side';
import { noUps, PATHS, price } from './upgrades';

export type Panel = 'settings' | 'ups' | 'gear' | 'travel';
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, id = '', cls = '', html = '') => {
  const e = document.createElement(tag);
  if (id) e.id = id;
  if (cls) e.className = cls;
  e.innerHTML = html;
  return e;
};

export class Hud {
  root = document.getElementById('hud')!;
  private obj = el('div', 'obj', 'play caps');
  private compass = el(
    'div',
    'compass',
    'play',
    '<i style="left:0"></i>' +
      [1, 2, 3, 5, 6, 7].map((i) => `<i style="left:${i * 12.5}%"></i>`).join('') +
      '<i style="left:100%"></i><em></em><b></b>',
  );
  private boss = el('div', 'boss', '', '<u></u><s></s>');
  private title = el('div', 'title');
  private hint = el('div', 'hint');
  private vit = el(
    'div',
    'vit',
    'play',
    '<svg id="sun" viewBox="-50 -50 100 100" fill="none" stroke="#e9c98a" stroke-width="2.4"><circle r="46" fill="#0b0618aa"/><circle r="38"/><circle r="17"/>' +
      Array.from({ length: 12 }, (_, i) => `<path d="M0-${i % 3 ? 26 : 21}V-37" transform="rotate(${i * 30})"/>`).join('') +
      '<path d="M0-9L9 0L0 9L-9 0Z" fill="#fff3d2" stroke="none"/><circle id="cd" r="42" stroke="#ffb040" stroke-width="5" stroke-dasharray="264" transform="rotate(-90)"/></svg><div><div id="hearts"></div><div id="stam"><i></i></div></div><div id="light"><b></b><span>0</span><kbd>U</kbd></div>',
  );
  private cross = el('div', 'cross', 'play', '<i></i>');
  private menu = el('div', 'menu', 'screen');
  private guide = el('div', 'guide', 'screen');
  private options = el('div', 'options', 'screen');
  private path = el('div', 'path', 'screen');
  private gearEl = el('div', 'gear', 'screen');
  private travel = el('div', 'travel', 'screen');
  private sideEl = el('div', 'side', 'play');
  private useEl = el('div', 'use', '', '<kbd></kbd><span></span>');
  private talkEl = el('div', 'talk', '', '<h4></h4><small></small><p></p><kbd></kbd>');
  private dead = el('div', 'dead', 'screen');
  private win = el('div', 'win', 'screen');
  private toastEl = el('div', 'toast');
  private noticeEl = el('div', 'notice');
  private noticeKey: Key | null = null;
  private noticeT = 0;
  private hintKey: Key | null = null;
  private hintT = 0;
  private hintPr = 0;
  private titleT = 0;
  private objKey: Key | null = null;
  private objN = '';
  private hp = -1;
  private max = -1;
  private toastT = 0;
  private menuMode: 'title' | 'pause' = 'title';
  private last: Record<string, string> = {};
  private titleText: (() => [string, string]) | null = null;
  private stats: [number, number, number] | null = null;
  quality = 'high';
  settings: Settings = { sens: 1, volume: 0.8, music: 0.5, difficulty: 'normal', rumble: true };
  gear = noGear();
  records: Records = { reached: [], times: {}, wins: 0, last: null };
  /** Counted things of the side quests that are running now. */
  private sides: { side: Side; n: number }[] = [];
  /** A visit does not touch the saved journey, so the menu says so. */
  visit = false;
  plus = 0;
  onSlide: (k: 'sens' | 'volume' | 'music', v: number) => void = () => {};
  ups = noUps();
  private lightN = 0;
  saved: Progress | null = null;
  /** The button the player already clicked once and is asked to confirm. */
  sure: 'new' | 'plus' | null = null;
  mouse: 'on' | 'off' | 'blocked' = 'on';
  constructor() {
    this.root.append(
      this.obj,
      this.compass,
      this.boss,
      this.vit,
      this.sideEl,
      this.cross,
      this.useEl,
      this.title,
      this.hint,
      this.talkEl,
      this.guide,
      this.dead,
      this.win,
      this.menu,
      this.options,
      this.path,
      this.gearEl,
      this.travel,
      this.toastEl,
      this.noticeEl,
    );
    this.options.addEventListener('input', (e) => {
      const i = e.target as HTMLInputElement,
        k = i.dataset.set as 'sens' | 'volume' | 'music';
      this.onSlide(k, Number(i.value) / 100);
      i.nextElementSibling!.textContent = `${i.value} %`;
    });
    this.texts();
  }
  private optionRows() {
    const t = T(),
      s = this.settings;
    const slide = (k: 'sens' | 'volume' | 'music', name: string, min: number, max: number) => {
      const v = Math.round(s[k] * 100);
      return `<label>${name}</label><div><input type="range" data-set="${k}" min="${min}" max="${max}" step="5" value="${v}"><output>${v} %</output></div>`;
    };
    const pick = (name: string, act: string, now: string, list: [string, string][]) =>
      `<label>${name}</label><div>${list.map(([id, l]) => `<button type="button" tabindex="-1" data-act="${act}:${id}" class="${id === now ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    return (
      slide('sens', t.sens, 20, 300) +
      slide('volume', t.volume, 0, 100) +
      slide('music', t.music, 0, 100) +
      pick(t.difficulty, 'diff', s.difficulty, [
        ['easy', t.easy],
        ['normal', t.normal],
        ['hard', t.hard],
      ]) +
      `<span></span><p>${{ easy: t.easySub, normal: t.normalSub, hard: t.hardSub }[s.difficulty]}</p>` +
      pick(t.quality, 'q', this.quality, [
        ['low', t.low],
        ['medium', t.medium],
        ['high', t.high],
      ]) +
      pick(t.rumble, 'rumble', s.rumble ? 'on' : 'off', [
        ['on', t.on],
        ['off', t.off],
      ]) +
      pick(t.language, 'lang', document.documentElement.lang === 'cs' ? 'cs' : 'en', [
        ['en', 'English'],
        ['cs', 'Čeština'],
      ])
    );
  }
  private pathCards() {
    const t = T();
    return PATHS.map((p, i) => {
      const have = this.ups[p],
        c = price(this.ups, p);
      return `<section><h3>${t.paths[p].name}</h3><ol>${t.paths[p].levels.map((l, n) => `<li class="${n < have ? 'have' : n === have ? 'next' : ''}"><b>${l[0]}</b><span>${l[1]}</span></li>`).join('')}</ol>${c === null ? `<p>${t.pathDone}</p>` : `<button type="button" tabindex="-1" data-act="buy:${p}" class="${c <= this.lightN ? 'on' : 'off'}">${t.strengthen}   ·   ${c}<kbd>${i + 1}</kbd></button>`}</section>`;
    }).join('');
  }
  private gearCards() {
    const t = T(),
      g = tales().gear;
    const list = (name: string, items: readonly Item[], now: Item | null) =>
      `<section><h3>${name}</h3>${items
        .map((i) =>
          this.gear.found.includes(i)
            ? `<button type="button" tabindex="-1" data-act="wear:${i}" class="${i === now ? 'on' : ''}"><b>${g[i].name}${i === now ? `<small>${t.worn}</small>` : ''}</b><span>${g[i].text}</span></button>`
            : `<div class="none"><b>? ? ?</b><span>${t.unknown}</span></div>`,
        )
        .join('')}</section>`;
    return list(t.swords, SWORDS, this.gear.sword) + list(t.charms, CHARMS, this.gear.charm);
  }
  private travelCards() {
    const t = T(),
      R = this.records;
    const card = (id: Area | BossId, name: string, sub: string) => {
      const open = R.reached.includes(id),
        best = id === 'abbot' || id === 'wyrm' ? R.times[id] : undefined;
      return open
        ? `<button type="button" tabindex="-1" data-act="visit:${id}"><b>${name}</b><span>${sub}</span>${best ? `<small>${t.best}: ${clock(best)}</small>` : ''}</button>`
        : `<div class="none"><b>? ? ?</b><span>${t.locked}</span></div>`;
    };
    return (
      card('vale', t.vale, t.valeSub) +
      card('keep', t.keep, t.keepSub) +
      card('abbot', t.abbot, t.abbotSub) +
      card('crown', t.crown, t.crownSub) +
      card('wyrm', t.wyrm, t.wyrmSub)
    );
  }
  /** Shows one of the panels that lie over the menu, or none. */
  showPanel(p: Panel | null) {
    if (p) this.texts();
    for (const [k, e] of [
      ['settings', this.options],
      ['ups', this.path],
      ['gear', this.gearEl],
      ['travel', this.travel],
    ] as const)
      e.classList.toggle('show', k === p);
    this.blurFocus();
  }
  sideQuests(list: { side: Side; n: number }[]) {
    this.sides = list;
    this.renderSides();
  }
  private renderSides() {
    const s = tales().side;
    this.sideEl.innerHTML = this.sides
      .map(({ side, n }) => {
        const need = SIDE[side].need,
          full = n >= need;
        return `<div><b>${s[side].name}</b><span>${full ? s[side].back : s[side].go}${need > 1 && !full ? `<i>${n} / ${need}</i>` : ''}</span></div>`;
      })
      .join('');
  }
  /** Offer next to the crosshair: talk to somebody or open a chest. */
  use(k: Key | null, button = true) {
    this.useEl.classList.toggle('show', !!k);
    if (!k) return;
    const b = this.useEl.children[0] as HTMLElement,
      txt = tr(k);
    b.textContent = onPad() ? 'Y' : 'E';
    b.style.display = button ? '' : 'none';
    if (this.useEl.children[1].textContent !== txt) this.useEl.children[1].textContent = txt;
  }
  talk(name: string | null, role = '', text = '', shown = 0) {
    this.talkEl.classList.toggle('show', name !== null);
    this.root.classList.toggle('talking', name !== null);
    if (name === null) return;
    const [h, s, p, k] = [...this.talkEl.children] as HTMLElement[];
    if (h.textContent !== name) h.textContent = name;
    if (s.textContent !== role) s.textContent = role;
    // the hidden rest keeps its place, so the lines do not jump while they appear
    p.innerHTML = '';
    p.append(text.slice(0, shown));
    const rest = document.createElement('i');
    rest.textContent = text.slice(shown);
    p.append(rest);
    k.textContent = onPad() ? 'A' : 'E';
    k.style.opacity = shown >= text.length ? '1' : '0.25';
  }
  // ---- moving over the buttons with a gamepad
  private focus: HTMLElement | null = null;
  private targets() {
    const top = [this.travel, this.gearEl, this.path, this.options, this.win, this.menu].find((e) =>
      e.classList.contains('show'),
    );
    return top ? [...top.querySelectorAll<HTMLElement>('[data-act], input')] : [];
  }
  blurFocus() {
    this.focus?.classList.remove('sel');
    this.focus = null;
  }
  /** Moves to the closest button in a direction. A slider takes left and right for itself. */
  moveFocus(dx: number, dy: number) {
    const all = this.targets(),
      was = this.focus && all.includes(this.focus) ? this.focus : null;
    if (was instanceof HTMLInputElement && dx) {
      was.value = String(Number(was.value) + dx * 5);
      was.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    let next: HTMLElement | null = was ? null : (all.find((e) => e.classList.contains('on')) ?? all[0] ?? null);
    if (was) {
      const a = was.getBoundingClientRect();
      let best = Infinity;
      for (const e of all) {
        if (e === was) continue;
        const b = e.getBoundingClientRect(),
          x = b.x + b.width / 2 - a.x - a.width / 2,
          y = b.y + b.height / 2 - a.y - a.height / 2,
          along = x * dx + y * dy,
          off = Math.abs(x * dy) + Math.abs(y * dx);
        if (along < 4) continue;
        // up and down lead to the closest row, left and right stay in it
        const cost = along + off * (dx ? 2.5 : 0.4);
        if (cost < best) {
          best = cost;
          next = e;
        }
      }
    }
    if (!next) return;
    this.blurFocus();
    this.focus = next;
    next.classList.add('sel');
  }
  /** Action of the button that is marked now. */
  focused() {
    return this.focus && this.targets().includes(this.focus) ? (this.focus.dataset.act ?? null) : null;
  }
  /** After a panel was drawn again, the mark returns to the same button. */
  private refocus(act: string | undefined) {
    if (!act) return;
    const e = this.targets().find((x) => x.dataset.act === act);
    if (e) {
      this.focus = e;
      e.classList.add('sel');
    }
  }
  light(n: number, enough: boolean) {
    const e = this.root.querySelector<HTMLElement>('#light')!;
    e.querySelector('span')!.textContent = String(n);
    e.classList.toggle('enough', enough);
    if (n > this.lightN) {
      e.classList.remove('gain');
      void e.offsetWidth;
      e.classList.add('gain');
    }
    this.lightN = n;
  }
  /** Rebuilds every label, used at start and after a language switch. */
  texts() {
    const t = T();
    const act = this.focus?.dataset.act,
      set = this.focus?.dataset.set,
      title = this.menuMode === 'title',
      controls = onPad() ? t.padControls : t.controls,
      btn = (a: string, label: string, key = '') =>
        `<button type="button" tabindex="-1" data-act="${a}">${label}${key ? `<kbd>${key}</kbd>` : ''}</button>`,
      keys = controls.map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join('');
    const btns =
      (title && this.saved ? btn('new', this.sure === 'new' ? t.sureNew : t.newGame) : '') +
      (title && this.records.last ? btn('plus', this.sure === 'plus' ? t.sureNew : t.plusGame) : '') +
      (title && this.records.reached.length ? btn('travel', t.travel) : '') +
      (title ? '' : btn('ups', t.pathTitle, 'U') + btn('gear', t.gearTitle, 'I') + btn('home', t.toMenu)) +
      `<button id="mouse" data-act="mouse" type="button" tabindex="-1" class="${this.mouse === 'on' ? 'on' : ''}"><i></i>${t.mouse}: ${{ on: t.mouseOn, off: t.mouseOff, blocked: t.mouseNo }[this.mouse]}<kbd>C</kbd></button>` +
      btn('settings', t.settings, 'O');
    const sub = title
      ? t.tagline
      : [this.visit ? t.visit : '', this.plus ? `${t.round} ${this.plus + 1}` : ''].filter(Boolean).join('   ·   ') || t.tagline;
    this.menu.innerHTML = `<h1>${title ? 'WAYFARER' : t.paused.toUpperCase()}</h1><div class="rule"></div><div class="sub caps">${sub}</div><div class="go caps">${tr(!title ? 'resume' : this.saved ? 'carryOn' : 'begin')}</div>${title && this.saved ? `<div class="place">${this.place(this.saved)}</div>` : ''}<div class="btns">${btns}</div><div class="keys">${keys}</div><div class="foot"><span>${t.toggleLang}</span><span>Q · ${t.quality}: ${t[this.quality as 'low']}</span>${title ? '' : `<span>R · ${t.restart}</span>`}</div>`;
    this.guide.innerHTML = `<h2>${t.guide}</h2><div class="rule"></div><div class="keys" style="margin-top:0">${keys}</div><ul>${t.guideTips.map((x) => `<li>${x}</li>`).join('')}</ul>`;
    this.options.innerHTML = `<h2>${t.settings}</h2><div class="rule"></div><div class="rows">${this.optionRows()}</div><button type="button" tabindex="-1" data-act="close">${t.back}<kbd>Esc</kbd></button>`;
    this.path.innerHTML = `<h2>${t.pathTitle}</h2><div class="rule"></div><p class="sum"><i></i>${t.lightName}: ${this.lightN}</p><div class="paths">${this.pathCards()}</div><button type="button" tabindex="-1" data-act="close">${t.back}<kbd>U</kbd></button>`;
    this.gearEl.innerHTML = `<h2>${t.gearTitle}</h2><div class="rule"></div><p class="lead">${t.gearTip}</p><div class="cards two">${this.gearCards()}</div>${btn('close', t.back, 'I')}`;
    this.travel.innerHTML = `<h2>${t.travel}</h2><div class="rule"></div><p class="lead">${t.travelSub}</p><div class="cards places">${this.travelCards()}</div>${btn('close', t.back, 'Esc')}`;
    this.dead.innerHTML = `<h2>${t.dead}</h2><div class="rule"></div><p>${tr('deadSub')}</p>`;
    if (this.stats) this.showWin(...this.stats);
    if (this.noticeKey) this.noticeEl.textContent = tr(this.noticeKey);
    this.renderObj();
    if (this.hintKey) this.hint.textContent = tr(this.hintKey);
    this.renderTitle();
    this.renderSides();
    this.focus = null;
    this.refocus(act);
    if (set) {
      this.focus = this.options.querySelector<HTMLElement>(`[data-set=${set}]`);
      this.focus?.classList.add('sel');
    }
  }
  /** One line that says where the saved journey stands. */
  private place(p: Progress) {
    const t = T(),
      n = p.bells.filter(Boolean).length,
      round = p.plus ? `${t.round} ${p.plus + 1}   ·   ` : '';
    if (p.area === 'crown') return `${round}${t.crown}   ·   ${p.braziers.filter(Boolean).length} / 3`;
    return round + this.where(p, t, n);
  }
  private where(p: Progress, t: ReturnType<typeof T>, n: number) {
    return p.area === 'vale' ? `${t.vale}   ·   ${n} / 3` : p.quest === 'climb' || p.quest === 'last' ? t.choir : t.keep;
  }
  playing(on: boolean) {
    this.root.classList.toggle('playing', on);
  }
  showMenu(m: 'title' | 'pause' | null) {
    if (m) {
      this.menuMode = m;
      this.texts();
    }
    this.menu.classList.toggle('show', !!m);
    this.root.classList.toggle('paused', !!m);
  }
  showGuide(on: boolean) {
    this.guide.classList.toggle('show', on);
  }
  showDead(on: boolean) {
    this.dead.classList.toggle('show', on);
  }
  showWin(k: number, h: number, c: number) {
    const t = T();
    this.stats = [k, h, c];
    this.win.innerHTML = `<h2>${t.win}</h2><em>${t.winSub}</em><div class="rule"></div><div class="stats"><span>${k} ${t.released}</span><span>${h} ${t.hearts}</span><span>${c} ${t.counters}</span></div><div class="btns"><button type="button" tabindex="-1" data-act="plus">${t.plusGame}<kbd>${onPad() ? 'A' : 'R'}</kbd></button><button type="button" tabindex="-1" data-act="again">${t.again}</button><button type="button" tabindex="-1" data-act="home">${t.toMenu}<kbd>${onPad() ? 'B' : 'Esc'}</kbd></button></div><p class="lead">${t.plusSub}</p>`;
    this.win.classList.add('show');
  }
  hideWin() {
    this.stats = null;
    this.win.classList.remove('show');
  }
  objective(k: Key, n = '') {
    if (k === this.objKey && n === this.objN) return;
    this.objKey = k;
    this.objN = n;
    this.renderObj();
  }
  private renderObj() {
    if (this.objKey) this.obj.innerHTML = tr(this.objKey) + (this.objN ? `<span>${this.objN}</span>` : '');
  }
  card(a: Key, b: Key, secs = 4) {
    this.banner(() => [tr(a), tr(b)], secs);
  }
  /** Like a card, with a text that is put together when it is shown. */
  banner(text: () => [string, string], secs = 4) {
    this.titleText = text;
    this.renderTitle();
    this.title.classList.add('show');
    this.titleT = secs;
  }
  private renderTitle() {
    if (!this.titleText) return;
    const [a, b] = this.titleText();
    this.title.innerHTML = `<h2>${a}</h2><p>${b}</p>`;
  }
  /** Higher priority hints cannot be replaced by lower ones while they are showing. */
  say(k: Key, secs = 3, pr = 1, suffix = '') {
    if (this.hintT > 0 && pr < this.hintPr) return;
    if (this.hintKey !== k || suffix || this.hint.dataset.s) this.hint.textContent = tr(k) + suffix;
    this.hint.dataset.s = suffix;
    this.hintKey = k;
    this.hintT = secs;
    this.hintPr = pr;
    this.hint.classList.add('show');
  }
  notice(k: Key, secs: number) {
    this.noticeKey = k;
    this.noticeT = secs;
    this.noticeEl.textContent = tr(k);
    this.noticeEl.classList.add('show');
  }
  clearNotice() {
    this.noticeKey = null;
    this.noticeT = 0;
    this.noticeEl.classList.remove('show');
  }
  toast(s: string) {
    this.toastEl.textContent = s;
    this.toastEl.classList.add('show');
    this.toastT = 1.6;
  }
  hitMark() {
    this.cross.classList.remove('hit');
    void this.cross.offsetWidth;
    this.cross.classList.add('hit');
    setTimeout(() => this.cross.classList.remove('hit'), 130);
  }
  health(hp: number, max: number) {
    if (hp === this.hp && max === this.max) return;
    const h = this.root.querySelector('#hearts')!;
    if (max !== this.max) h.innerHTML = '<i></i>'.repeat(max);
    [...h.children].forEach((c, i) => {
      c.className = i < hp ? 'on' : i < this.hp ? 'lost' : '';
    });
    this.hp = hp;
    this.max = max;
  }
  private set(id: string, prop: string, v: string) {
    const k = id + prop;
    if (this.last[k] === v) return;
    this.last[k] = v;
    (this.root.querySelector(id) as HTMLElement).style.setProperty(prop, v);
  }
  bossBar(on: boolean, f = 1, ward = false) {
    this.boss.classList.toggle('show', on);
    this.boss.classList.toggle('ward', ward);
    this.set('#boss s', 'transform', `scaleX(${f.toFixed(3)})`);
    this.set('#boss u', 'transform', `scaleX(${f.toFixed(3)})`);
  }
  frame(dt: number, stam: number, cd: number, bearing: number | null, side: number | null, aim: boolean) {
    this.set('#compass em', 'display', side === null ? 'none' : 'block');
    if (side !== null) this.set('#compass em', 'left', `${(50 + clamp(side / 1.1, -1, 1) * 50).toFixed(1)}%`);
    this.set('#stam i', 'transform', `scaleX(${stam.toFixed(2)})`);
    this.set('#cd', 'stroke-dashoffset', `${Math.round(264 * (1 - cd))}`);
    this.cross.classList.toggle('aim', aim);
    const b = this.compass.querySelector('b')!;
    if (bearing === null) this.set('#compass b', 'display', 'none');
    else {
      this.set('#compass b', 'display', 'block');
      const x = clamp(bearing / 1.1, -1, 1);
      this.set('#compass b', 'left', `${(50 + x * 50).toFixed(1)}%`);
      b.classList.toggle('off', Math.abs(x) >= 1);
    }
    if (this.noticeT > 0 && (this.noticeT -= dt) <= 0) this.clearNotice();
    if (this.hintT > 0 && (this.hintT -= dt) <= 0) this.hint.classList.remove('show');
    if (this.titleT > 0 && (this.titleT -= dt) <= 0) this.title.classList.remove('show');
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) this.toastEl.classList.remove('show');
  }
  clear() {
    this.hintT = 0;
    this.titleT = 0;
    this.hint.classList.remove('show');
    this.title.classList.remove('show');
    this.bossBar(false);
    this.use(null);
    this.talk(null);
  }
}
