import { T, tr, Key } from '../core/i18n';
import type { Progress } from '../core/store';
import { clamp } from '../core/util';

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
      '<path d="M0-9L9 0L0 9L-9 0Z" fill="#fff3d2" stroke="none"/><circle id="cd" r="42" stroke="#ffb040" stroke-width="5" stroke-dasharray="264" transform="rotate(-90)"/></svg><div><div id="hearts"></div><div id="stam"><i></i></div></div>',
  );
  private cross = el('div', 'cross', 'play', '<i></i>');
  private menu = el('div', 'menu', 'screen');
  private guide = el('div', 'guide', 'screen');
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
      this.toastEl,
      this.noticeEl,
    );
    this.texts();
  }

  /** Rebuilds every label, used at start and after a language switch. */
  texts() {
    const t = T();
    this.menu.innerHTML = `<h1>${this.menuMode === 'title' ? 'WAYFARER' : t.paused.toUpperCase()}</h1><div class="rule"></div><div class="sub caps">${this.menuMode === 'title' ? t.tagline : t.vale}</div><div class="go caps">${this.menuMode === 'pause' ? t.resume : this.saved ? t.carryOn : t.begin}</div>${this.menuMode === 'title' && this.saved ? `<div class="place">${this.place(this.saved)}</div>` : ''}<div class="btns">${this.menuMode === 'title' && this.saved ? `<button type="button" tabindex="-1" data-act="new">${this.sure ? t.sureNew : t.newGame}</button>` : ''}<button id="mouse" data-act="mouse" type="button" tabindex="-1" class="${this.mouse === 'on' ? 'on' : ''}"><i></i>${t.mouse}: ${{ on: t.mouseOn, off: t.mouseOff, blocked: t.mouseNo }[this.mouse]}<kbd>C</kbd></button></div><div class="keys">${t.controls.map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join('')}</div><div class="foot"><span>${t.toggleLang}</span><span>Q · ${t.quality}: ${t[this.quality as 'low']}</span>${this.menuMode === 'pause' ? `<span>R · ${t.restart}</span>` : ''}</div>`;
    this.guide.innerHTML = `<h2>${t.guide}</h2><div class="rule"></div><div class="keys" style="margin-top:0">${t.controls.map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join('')}</div><ul>${t.guideTips.map((x) => `<li>${x}</li>`).join('')}</ul>`;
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
