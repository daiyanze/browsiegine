// While the game runs, keyboard and mouse belong to the game. Events are swallowed in the
// capture phase on window, so nothing on the page is really clicked, typed into or scrolled.

import { pressed, typed, whenTyping } from './typing';

const SWALLOW = ['click', 'dblclick', 'auxclick', 'contextmenu', 'mousedown', 'mouseup', 'dragstart', 'selectstart', 'keypress'];

/** The thumb stick: where it was put down and where the thumb is now, in window coordinates. */
export interface Stick {
  id: number;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
}

/** How far the thumb can be from the middle of the stick. Further out, the stick follows it. */
export const STICK_R = 58;
const STICK_DEAD = 7;
const STICK_FULL = 34;
/** A finger that moved further than this did not tap. */
const TAP_SLOP = 24;

export class Input {
  stick: Stick | null = null;
  private tap: { id: number; x: number; y: number } | null = null;
  keys = new Set<string>();
  pressed = new Set<string>();
  mouseX = window.innerWidth / 2;
  mouseY = window.innerHeight / 2;
  mouseDown = false;
  /** The left button went down this frame, even if it is already up again. */
  clicked = false;
  wheel = 0;
  private offs: (() => void)[] = [];

  /**
   * With `touch`, a press either grabs the thumb stick or, if `touch.steers` says no, is a
   * button press that counts when the finger is lifted. `touch.wake` runs inside the gesture,
   * the only place where a phone lets a page start its sound.
   */
  constructor(private touch: { steers(x: number, y: number): boolean; wake(): void } | null = null) {}

  /** Which way the stick is pushed, with a length from 0 to 1. */
  push(): { x: number; y: number } | null {
    const s = this.stick;
    if (!s) return null;
    const dx = s.x - s.baseX;
    const dy = s.y - s.baseY;
    const d = Math.hypot(dx, dy);
    if (d < STICK_DEAD) return null;
    const k = Math.min(1, d / STICK_FULL) / d;
    return { x: dx * k, y: dy * k };
  }

  private touchDown(id: number, x: number, y: number): void {
    if (!this.stick && this.touch!.steers(x, y)) this.stick = { id, baseX: x, baseY: y, x, y };
    else if (!this.tap) {
      this.tap = { id, x, y };
      this.mouseX = x;
      this.mouseY = y;
    }
  }

  private touchMove(id: number, x: number, y: number): void {
    const s = this.stick;
    if (s?.id === id) {
      s.x = x;
      s.y = y;
      const d = Math.hypot(s.x - s.baseX, s.y - s.baseY);
      if (d > STICK_R) {
        s.baseX = s.x - ((s.x - s.baseX) / d) * STICK_R;
        s.baseY = s.y - ((s.y - s.baseY) / d) * STICK_R;
      }
    } else if (this.tap?.id === id && Math.hypot(x - this.tap.x, y - this.tap.y) > TAP_SLOP) this.dropTap();
  }

  private touchUp(id: number): void {
    if (this.stick?.id === id) this.stick = null;
    if (this.tap?.id === id) {
      this.clicked = true;
      this.tap = null;
    }
    this.touch!.wake();
  }

  private touchLost(id: number): void {
    if (this.stick?.id === id) this.stick = null;
    if (this.tap?.id === id) this.dropTap();
  }

  /**
   * Fingers are read from touch events, which Safari on phones has had for longest, and which
   * list every finger still down. So one whose end was never reported cannot block the next.
   * A mouse on an upright page has only pointer events.
   */
  private attachTouch(on: <K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void, passive?: boolean) => void): void {
    const fingers = 'ontouchstart' in window;
    let last = -Infinity;
    const each = (fn: (id: number, x: number, y: number) => void) => (e: TouchEvent) => {
      last = performance.now();
      // Keeps the browser from scrolling, pulling to refresh, zooming or clicking as well.
      if (e.cancelable) e.preventDefault();
      e.stopImmediatePropagation();
      for (const t of Array.from(e.changedTouches)) fn(t.identifier, t.clientX, t.clientY);
    };
    if (fingers) {
      // An iPhone sends no touch at all into a frame whose only listeners are on its window. One
      // on an element is enough, and it need not do anything.
      const wanted = () => {};
      const body = document.body;
      body.addEventListener('touchstart', wanted, { passive: false });
      this.offs.push(() => body.removeEventListener('touchstart', wanted));
      const down = each((id, x, y) => this.touchDown(id, x, y));
      on('touchstart', (e) => {
        const old = new Set(Array.from(e.touches, (t) => t.identifier));
        for (const t of Array.from(e.changedTouches)) old.delete(t.identifier);
        if (this.stick && !old.has(this.stick.id)) this.stick = null;
        if (this.tap && !old.has(this.tap.id)) this.dropTap();
        down(e);
      });
      on('touchmove', each((id, x, y) => this.touchMove(id, x, y)));
      on('touchend', each((id) => this.touchUp(id)));
      on('touchcancel', each((id) => this.touchLost(id)));
    }
    const pointer = (fn: (e: PointerEvent) => void) => (e: PointerEvent) => {
      if (!fingers || e.pointerType === 'mouse') {
        last = performance.now();
        fn(e);
      }
      e.stopImmediatePropagation();
    };
    on('pointerdown', pointer((e) => this.touchDown(e.pointerId, e.clientX, e.clientY)));
    on('pointermove', pointer((e) => this.touchMove(e.pointerId, e.clientX, e.clientY)), true);
    on('pointerup', pointer((e) => this.touchUp(e.pointerId)));
    on('pointercancel', pointer((e) => this.touchLost(e.pointerId)), true);
    // A click that came without a touch, as from a screen reader, is a tap too.
    on('click', (e) => {
      if (performance.now() - last < 700 || this.touch!.steers(e.clientX, e.clientY)) return;
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.clicked = true;
      this.touch!.wake();
    });
    this.dropTap();
  }

  private dropTap(): void {
    this.tap = null;
    this.mouseX = this.mouseY = -1;
  }

  private letGo(): void {
    this.keys.clear();
    this.mouseDown = false;
    this.stick = null;
    // A tap that is already complete still counts.
    if (this.touch && !this.clicked) this.dropTap();
    this.tap = null;
  }

  attach(): void {
    const on = <K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void, passive = false) => {
      const opts = { capture: true, passive };
      // What is typed and pressed in a `Typing` belongs to it. The rest of the window still belongs to the game.
      const heard = (e: Event) => { if (typed(e)) return; if (type === 'pointerdown' || type === 'touchstart') pressed(e); (fn as EventListener)(e); };
      window.addEventListener(type, heard, opts);
      this.offs.push(() => window.removeEventListener(type, heard, opts));
    };
    const stop = (e: Event) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    on('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || /^F\d+$/.test(e.code)) return;
      this.keys.add(e.code);
      if (!e.repeat) this.pressed.add(e.code === 'Semicolon' && e.key.toLowerCase() === 'm' ? 'KeyM' : e.code); // M on a French keyboard
      stop(e);
    });
    on('keyup', (e) => {
      if (!this.keys.has(e.code)) return;
      this.keys.delete(e.code);
      stop(e);
    });
    const move = (e: MouseEvent) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
    };
    if (this.touch) this.attachTouch(on);
    else {
      on('mousemove', move, true);
      on('pointermove', move, true);
      // Pointer events carry the button state. They are stopped but not cancelled, because
      // cancelling pointerdown would also suppress the mouse events we swallow separately.
      on('pointerdown', (e) => {
        if (e.button === 0) this.mouseDown = this.clicked = true;
        move(e);
        e.stopImmediatePropagation();
      });
      on('pointerup', (e) => {
        if (e.button === 0) this.mouseDown = false;
        e.stopImmediatePropagation();
      });
      on('pointercancel', () => (this.mouseDown = false), true);
    }
    on('wheel', (e) => {
      this.wheel += Math.sign(e.deltaY);
      stop(e);
    });
    on('blur', () => this.letGo(), true);
    this.offs.push(whenTyping(() => { this.letGo(); this.pressed.clear(); }));
    for (const t of SWALLOW) on(t as keyof WindowEventMap, stop);
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && active.blur) active.blur();
  }

  detach(): void {
    for (const off of this.offs) off();
    this.offs = [];
    this.letGo();
    this.pressed.clear();
  }

  down(...codes: string[]): boolean {
    for (const c of codes) if (this.keys.has(c)) return true;
    return false;
  }

  hit(...codes: string[]): boolean {
    for (const c of codes) if (this.pressed.has(c)) return true;
    return false;
  }

  endFrame(): void {
    this.pressed.clear();
    // A finger that was lifted points at nothing.
    if (this.touch && this.clicked && !this.tap) this.mouseX = this.mouseY = -1;
    this.clicked = false;
    this.wheel = 0;
  }
}
