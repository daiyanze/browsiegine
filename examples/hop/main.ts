// A small platformer on any page, seen from the side: hop from picture to link to heading,
// collect the stars, slam through what is in the way. It exists to show that the engine can
// carry a game that shares no rule and no picture with the city, so it uses nothing else.
import { Input, PageBlock, PageFx, PageMap, PageRules, Rng, WordHit, clamp, hashStr } from '../../src';

const NAME = 'hop';
const GRAVITY = 1700;
const RUN = 250;
const JUMP = 600;
const SECOND_JUMP = 520;
const SLAM = 1150;
/** Half the width and the full height of the hopper. */
const HALF = 13;
const TALL = 33;
/** How far two jumps are sure to carry, a little less than they can. */
const REACH_UP = 165;
const REACH_ACROSS = 130;
const STARS = 12;
/** The language of the page if it asks for one of the two, or that of the browser. */
const ZH = /^zh/i.test(document.documentElement.dataset.hop ?? navigator.language);
const say = (zh: string, en: string): string => (ZH ? zh : en);
const FONT = '"PingFang SC","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif';

interface Ledge extends PageBlock {
  /** Can be slammed to pieces. Hiding a panel would hide what lies on it too. */
  breaks: boolean;
}

const RULES: PageRules<Ledge> = {
  hp: () => 1,
  wall: () => 0,
  dress: (b) => Object.assign(b, { breaks: b.role !== 'panel' }),
};

interface Star { on: Ledge; got: boolean }
interface Bit { x: number; y: number; vx: number; vy: number; t: number; rot: number; word: WordHit | null; color: string }

const HOPPER = [
  '...ooooooo...',
  '..owwwwwwwo..',
  '.owwwwwwwwwo.',
  '.oaaaaaaaaao.',
  '.oaawkawkaao.',
  '.oaawkawkaao.',
  '.oapaaaaapao.',
  '.oaaaaaaaaao.',
  '..oaaaaaaao..',
  '..oaoooooao..',
  '..ooo...ooo..',
];
const INKS: Record<string, string> = { o: '#0b0f1a', a: '#4c5f9e', w: '#f7f9ff', k: '#0b0f1a', p: '#ff7aa8' };
const PIXEL = 3;

/** Painted once: drawn pixel by pixel at odd sizes, seams would show. */
function paintHopper(): HTMLCanvasElement {
  const img = document.createElement('canvas');
  img.width = HOPPER[0].length * PIXEL;
  img.height = HOPPER.length * PIXEL;
  const c = img.getContext('2d')!;
  HOPPER.forEach((row, j) => [...row].forEach((k, i) => {
    if (k === '.') return;
    c.fillStyle = INKS[k];
    c.fillRect(i * PIXEL, j * PIXEL, PIXEL, PIXEL);
  }));
  return img;
}

class Hop {
  private map = new PageMap<Ledge>(RULES, NAME);
  private fx = new PageFx(NAME);
  private coarse = matchMedia('(pointer:coarse)').matches;
  private input = new Input(this.coarse ? { steers: (x) => x < window.innerWidth / 2, wake: () => {} } : null);
  private canvas = document.createElement('canvas');
  private c = this.canvas.getContext('2d')!;
  private p = { x: 0, y: 0, vx: 0, vy: 0, on: null as Ledge | null, floor: false, jumps: 0, slam: false, face: 1, stickUp: false };
  private sprite = paintHopper();
  private stars: Star[] = [];
  private broken: Ledge[] = [];
  private bits: Bit[] = [];
  private near: Ledge[] = [];
  private raf = 0;
  private last = 0;
  private time = 0;
  private refreshIn = 0;
  private ready = false;
  private resize = () => {
    const k = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(window.innerWidth * k);
    this.canvas.height = Math.round(window.innerHeight * k);
    this.c.setTransform(k, 0, 0, k, 0, 0);
  };

  constructor(private onExit: () => void) {
    this.canvas.setAttribute(`data-${NAME}`, '');
    this.canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:2147483647;pointer-events:none;display:block';
    document.documentElement.appendChild(this.canvas);
    this.resize();
    window.addEventListener('resize', this.resize);
    this.fx.init();
    this.fx.mark();
    this.input.attach();
    this.map.observe();
    this.map.startScan();
    this.p.x = window.scrollX + window.innerWidth / 2;
    this.p.y = window.scrollY + 40;
    this.raf = requestAnimationFrame(this.frame);
  }

  exit(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
    this.input.detach();
    this.map.dispose();
    this.fx.restore();
    this.canvas.remove();
    this.onExit();
  }

  /** For tests. */
  state() {
    const { x, y, vy, on, floor } = this.p;
    return { ready: this.ready, x, y, vy, on: on && on.id, role: on && on.role, floor, stars: this.stars.length, got: this.stars.filter((s) => s.got).length, broken: this.broken.length, words: this.fx.wordsHidden, blocks: this.map.blocks.length };
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = clamp((now - (this.last || now)) / 1000, 0, 0.033);
    this.last = now;
    if (this.input.hit('Escape') || (this.coarse && this.input.clicked && this.input.mouseY < 60)) return this.exit();
    if (this.map.scanning) this.map.scanStep(4);
    if (this.map.scanCount) this.step(dt);
    this.draw();
    this.input.endFrame();
  };

  // ---- rules ------------------------------------------------------------------

  private step(dt: number): void {
    const { map, input, p } = this;
    this.time += dt;
    if ((this.refreshIn -= dt) <= 0) {
      this.refreshIn = 0.4;
      map.refreshVisible(window.scrollX, window.scrollY - 200, window.scrollX + window.innerWidth, window.scrollY + window.innerHeight + 200);
      map.maybeRescan(performance.now());
    }
    if (input.hit('KeyR')) this.mend();

    const push = input.push();
    const stickUp = !!push && push.y < -0.6;
    const jump = input.hit('Space', 'KeyW', 'ArrowUp') || (this.coarse && input.clicked) || (stickUp && !p.stickUp);
    p.stickUp = stickUp;
    const down = input.down('KeyS', 'ArrowDown') || (!!push && push.y > 0.7);
    const side = push ? push.x : +input.down('KeyD', 'ArrowRight') - +input.down('KeyA', 'ArrowLeft');

    // What it stood on may be gone, or have moved with the page.
    if (p.on && (!p.on.alive || p.on.gone || !this.over(p.on))) p.on = null;
    if (p.on) p.y = p.on.y;
    const stands = !!p.on || p.floor;
    if (stands) p.jumps = 0;
    else if (!p.jumps) p.jumps = 1;

    p.vx += (side * RUN - p.vx) * Math.min(1, dt * (stands ? 14 : 8));
    if (side) p.face = Math.sign(side);
    if (jump && p.jumps < 2) {
      p.vy = -(p.jumps ? SECOND_JUMP : JUMP);
      p.jumps++;
      p.on = null;
      p.floor = p.slam = false;
    } else if (down && p.on) {
      // Lets go of the ledge. Holding on turns the fall into a slam.
      p.on = null;
      p.y += 2;
      p.vy = 60;
    } else if (down && !stands && p.vy > 140 && !p.slam) {
      p.slam = true;
    }
    if (p.slam) p.vy = SLAM;
    p.x = clamp(p.x + p.vx * dt, HALF, Math.max(HALF, map.pageW - HALF));
    if (!p.on && !p.floor) this.fall(dt);

    if (!this.ready && (p.on || p.floor)) this.layStars();
    for (const s of this.stars) {
      if (s.got || Math.hypot(this.starX(s) - p.x, this.starY(s) - (p.y - TALL / 2)) > 26) continue;
      s.got = true;
      this.burst(this.starX(s), this.starY(s), '#ffd23d', 12);
    }
    for (const b of this.bits) {
      b.t -= dt;
      b.vy += 900 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.vx * dt * 0.02;
    }
    this.bits = this.bits.filter((b) => b.t > 0);
    this.look(dt);
  }

  private over(b: Ledge): boolean {
    return this.p.x > b.x - HALF + 3 && this.p.x < b.x + b.w + HALF - 3;
  }

  /** Ledges only hold from above, so nobody gets stuck between two pictures. */
  private fall(dt: number): void {
    const { map, p } = this;
    const from = p.y;
    p.vy = Math.min(p.vy + GRAVITY * dt, SLAM);
    p.y += p.vy * dt;
    if (p.vy <= 0) return;
    let best: Ledge | null = null;
    for (const b of map.query(p.x - HALF, from - 1, p.x + HALF, p.y + 1, this.near)) {
      if (b.y >= from - 0.5 && b.y <= p.y && this.over(b) && (!best || b.y < best.y)) best = b;
    }
    if (best) {
      p.y = best.y;
      this.land(best);
    } else if (p.y >= map.pageH) {
      p.y = map.pageH;
      this.land(null);
    }
  }

  private land(b: Ledge | null): void {
    const p = this.p;
    if (!p.slam) {
      p.vy = 0;
      p.on = b;
      p.floor = !b;
      return;
    }
    p.slam = false;
    const sx = window.scrollX;
    const sy = window.scrollY;
    for (let i = -3; i <= 3; i++) {
      for (const dy of [8, 26]) {
        const hit = this.fx.knockWord(p.x + i * 22 - sx, p.y + dy - sy);
        if (hit) this.bits.push({ x: hit.x + sx, y: hit.y + sy, vx: i * 60, vy: -260 - Math.random() * 160, t: 1.2, rot: 0, word: hit, color: '' });
      }
    }
    this.burst(p.x, p.y, '#8fa3d9', 10);
    if (b?.breaks) {
      this.map.kill(b);
      this.fx.destroy(b);
      this.broken.push(b);
    } else if (b) this.fx.hit(b, 0, 1);
    p.vy = -330;
    p.jumps = 1;
    p.floor = false;
  }

  /** Puts the page back together. The stars that were collected stay collected. */
  private mend(): void {
    this.fx.rollback();
    for (const b of this.broken) this.map.revive(b, b.maxHp);
    this.broken = [];
  }

  /**
   * Puts stars on ledges that two jumps lead to, from top to bottom. Down is always possible,
   * so the search starts with the ledge under the player and everything the bottom leads to.
   */
  private layStars(): void {
    this.ready = true;
    const ledges = this.map.blocks.filter((b) => b.alive && !b.gone && b.w >= 14 && b.y > 60 && b.y < this.map.pageH - 10).sort((a, b) => b.y - a.y);
    const found = new Set<Ledge>(ledges.filter((b) => b.y > this.map.pageH - REACH_UP));
    const open = [...found];
    if (this.p.on && !found.has(this.p.on)) open.push(this.p.on);
    while (open.length) {
      const a = open.pop()!;
      for (const b of ledges) {
        if (b.y > a.y + 600) continue;
        if (b.y < a.y - REACH_UP) break;
        if (found.has(b) || b.x > a.x + a.w + REACH_ACROSS || b.x + b.w < a.x - REACH_ACROSS) continue;
        found.add(b);
        open.push(b);
      }
    }
    found.delete(this.p.on!);
    const list = [...found].sort((a, b) => a.y - b.y);
    const rng = new Rng(hashStr(location.href.split('#')[0]));
    const n = Math.min(STARS, list.length);
    for (let i = 0; i < n; i++) {
      const a = Math.floor((i * list.length) / n);
      const b = Math.floor(((i + 1) * list.length) / n);
      this.stars.push({ on: list[a + rng.int(b - a)], got: false });
    }
  }

  private starX = (s: Star) => clamp(s.on.x + s.on.w / 2, 14, this.map.pageW - 14);
  private starY = (s: Star) => s.on.y - 22 + Math.sin(this.time * 3 + s.on.id) * 3;

  private burst(x: number, y: number, color: string, n: number): void {
    for (let i = 0; i < n; i++) this.bits.push({ x, y, vx: (Math.random() - 0.5) * 320, vy: -Math.random() * 320, t: 0.5 + Math.random() * 0.3, rot: 0, word: null, color });
  }

  /** The page scrolls after the player. */
  private look(dt: number): void {
    const k = Math.min(1, dt * 7);
    const to = (now: number, want: number, room: number) => now + (clamp(want, 0, Math.max(0, room)) - now) * k;
    const x = to(window.scrollX, this.p.x - window.innerWidth / 2, this.map.pageW - window.innerWidth);
    const y = to(window.scrollY, this.p.y - window.innerHeight * 0.55, this.map.pageH - window.innerHeight);
    if (Math.abs(x - window.scrollX) > 0.5 || Math.abs(y - window.scrollY) > 0.5) window.scrollTo(x, y);
  }

  // ---- picture ----------------------------------------------------------------

  private draw(): void {
    const { c, p, map } = this;
    const W = window.innerWidth;
    const H = window.innerHeight;
    c.clearRect(0, 0, W, H);
    c.save();
    c.translate(-window.scrollX, -window.scrollY);
    c.fillStyle = 'rgba(38,132,255,.75)';
    for (const b of map.query(window.scrollX, window.scrollY, window.scrollX + W, window.scrollY + H, this.near)) c.fillRect(b.x, b.y - 1, b.w, 2);
    for (const s of this.stars) if (!s.got) this.star(this.starX(s), this.starY(s), 10);
    for (const b of this.bits) {
      c.save();
      c.globalAlpha = Math.min(1, b.t * 3);
      c.translate(b.x, b.y);
      if (b.word) {
        c.rotate(b.rot);
        c.font = b.word.font;
        c.fillStyle = b.word.color;
        c.textBaseline = 'top';
        c.fillText(b.word.text, 0, 0);
      } else {
        c.fillStyle = b.color;
        c.fillRect(-3, -3, 6, 6);
      }
      c.restore();
    }
    this.hopper(p.x, p.y);
    c.restore();
    this.hud(W, H);
  }

  private hopper(x: number, y: number): void {
    const c = this.c;
    const p = this.p;
    const stands = !!p.on || p.floor;
    const bob = stands && Math.abs(p.vx) > 30 ? Math.abs(Math.sin(this.time * 14)) * 3 : 0;
    const long = p.slam ? 1.25 : stands ? 1 : 1.08;
    const { width: w, height: h } = this.sprite;
    c.save();
    c.translate(x, y - bob);
    c.scale(p.face / long, long);
    c.imageSmoothingEnabled = false;
    c.drawImage(this.sprite, -w / 2, -h, w, h);
    c.restore();
  }

  private star(x: number, y: number, r: number): void {
    const c = this.c;
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const d = i % 2 ? r * 0.48 : r;
      c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    c.closePath();
    c.lineWidth = 4;
    c.lineJoin = 'round';
    c.strokeStyle = '#5b3c00';
    c.stroke();
    c.fillStyle = '#ffd23d';
    c.fill();
  }

  private hud(W: number, H: number): void {
    const got = this.stars.filter((s) => s.got).length;
    const all = this.stars.length;
    const count = !this.ready ? say('正在读取网页…', 'Reading the page…') : all ? `${say('星星', 'Stars')} ${got} / ${all}` : say('这个网页太空了，没地方放星星', 'This page is too empty for stars');
    this.plate(W / 2, 14, this.coarse ? count + say('　点这里退出', '   Tap here to leave') : count, 18);
    if (all && got === all) this.plate(W / 2, H * 0.3, say('全部收齐！', 'Got them all!'), 34);
    const keys = this.coarse
      ? say('左侧拖动走路，右侧点一下跳', 'Drag on the left to walk, tap on the right to jump')
      : say('A D 走　空格 跳，可连跳两次　空中按 S 砸碎落脚处　R 复原　Esc 退出', 'A D walk   Space jump, twice if you like   S in the air smash   R repair   Esc leave');
    this.plate(W / 2, H - 44, keys, 14);
  }

  private plate(x: number, y: number, text: string, size: number): void {
    const c = this.c;
    c.font = `600 ${size}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const w = c.measureText(text).width + size * 1.6;
    c.fillStyle = 'rgba(11,15,26,.88)';
    c.beginPath();
    c.roundRect(x - w / 2, y, w, size * 1.9, size * 0.5);
    c.fill();
    c.fillStyle = '#f2f5ff';
    c.fillText(text, x, y + size);
    c.textAlign = 'left';
  }
}

// Running the script again ends the game, which is what a second click on the button does.
const slot = window as unknown as { __hop?: Hop };
if (slot.__hop) slot.__hop.exit();
else slot.__hop = new Hop(() => delete slot.__hop);
