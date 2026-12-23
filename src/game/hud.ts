import { T, tr, Key } from '../core/i18n';
import type { Progress, Settings } from '../core/store';
import { clamp } from '../core/util';
import { noUps, PATHS, price } from './upgrades';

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
      '<i style="left:100%"></i><b></b>',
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
  private titleKeys: [Key, Key] | null = null;
  private stats: [number, number, number] | null = null;
  quality = 'high';
  settings: Settings = { sens: 1, volume: 0.8, music: 0.5, difficulty: 'normal' };
  onSlide: (k: 'sens' | 'volume' | 'music', v: number) => void = () => {};
  ups = noUps();
  private lightN = 0;
  saved: Progress | null = null;
  /** The player already clicked New journey once and is asked to confirm. */
  sure = false;
  mouse: 'on' | 'off' | 'blocked' = 'on';
  constructor() {
    this.root.append(
      this.obj,
      this.compass,
      this.boss,
      this.vit,
      this.cross,
      this.title,
      this.hint,
      this.guide,
      this.dead,
      this.win,
      this.menu,
      this.options,
      this.path,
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
  showUps(on: boolean) {
    if (on) this.texts();
    this.path.classList.toggle('show', on);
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
  showSettings(on: boolean) {
    if (on) this.texts();
    this.options.classList.toggle('show', on);
  }

  /** Rebuilds every label, used at start and after a language switch. */
  texts() {
    const t = T();
    this.menu.innerHTML = `<h1>${this.menuMode === 'title' ? 'WAYFARER' : t.paused.toUpperCase()}</h1><div class="rule"></div><div class="sub caps">${this.menuMode === 'title' ? t.tagline : t.vale}</div><div class="go caps">${this.menuMode === 'pause' ? t.resume : this.saved ? t.carryOn : t.begin}</div>${this.menuMode === 'title' && this.saved ? `<div class="place">${this.place(this.saved)}</div>` : ''}<div class="btns">${this.menuMode === 'title' && this.saved ? `<button type="button" tabindex="-1" data-act="new">${this.sure ? t.sureNew : t.newGame}</button>` : ''}<button id="mouse" data-act="mouse" type="button" tabindex="-1" class="${this.mouse === 'on' ? 'on' : ''}"><i></i>${t.mouse}: ${{ on: t.mouseOn, off: t.mouseOff, blocked: t.mouseNo }[this.mouse]}<kbd>C</kbd></button>${this.menuMode === 'pause' ? `<button type="button" tabindex="-1" data-act="ups">${t.pathTitle}<kbd>U</kbd></button>` : ''}<button type="button" tabindex="-1" data-act="settings">${t.settings}<kbd>O</kbd></button></div><div class="keys">${t.controls.map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join('')}</div><div class="foot"><span>${t.toggleLang}</span><span>Q · ${t.quality}: ${t[this.quality as 'low']}</span>${this.menuMode === 'pause' ? `<span>R · ${t.restart}</span>` : ''}</div>`;
    this.guide.innerHTML = `<h2>${t.guide}</h2><div class="rule"></div><div class="keys" style="margin-top:0">${t.controls.map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join('')}</div><ul>${t.guideTips.map((x) => `<li>${x}</li>`).join('')}</ul>`;
    this.options.innerHTML = `<h2>${t.settings}</h2><div class="rule"></div><div class="rows">${this.optionRows()}</div><button type="button" tabindex="-1" data-act="close">${t.back}<kbd>Esc</kbd></button>`;
    this.path.innerHTML = `<h2>${t.pathTitle}</h2><div class="rule"></div><p class="sum"><i></i>${t.lightName}: ${this.lightN}</p><div class="paths">${this.pathCards()}</div><button type="button" tabindex="-1" data-act="close">${t.back}<kbd>U</kbd></button>`;
    this.dead.innerHTML = `<h2>${t.dead}</h2><div class="rule"></div><p>${t.deadSub}</p>`;
    if (this.stats) this.showWin(...this.stats);
    if (this.noticeKey) this.noticeEl.textContent = tr(this.noticeKey);
    this.renderObj();
    if (this.hintKey) this.hint.textContent = tr(this.hintKey);
    if (this.titleKeys) this.title.innerHTML = `<h2>${tr(this.titleKeys[0])}</h2><p>${tr(this.titleKeys[1])}</p>`;
  }
  /** One line that says where the saved journey stands. */
  private place(p: Progress) {
    const t = T(),
      n = p.bells.filter(Boolean).length;
    if (p.area === 'crown') return `${t.crown}   ·   ${p.braziers.filter(Boolean).length} / 3`;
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
    this.win.innerHTML = `<h2>${t.win}</h2><em>${t.winSub}</em><div class="rule"></div><div class="stats"><span>${k} ${t.released}</span><span>${h} ${t.hearts}</span><span>${c} ${t.counters}</span></div><div class="again">${t.again}</div>`;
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
    this.titleKeys = [a, b];
    this.title.innerHTML = `<h2>${tr(a)}</h2><p>${tr(b)}</p>`;
    this.title.classList.add('show');
    this.titleT = secs;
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
  frame(dt: number, stam: number, cd: number, bearing: number | null, aim: boolean) {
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
  }
}
