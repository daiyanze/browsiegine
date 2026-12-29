// The home page is its own example: it shows itself as the engine sees it, and it can be played on.
import { PageMap, fillWindow } from '@syndroo/engine';
import type { PageBlock, Role } from '@syndroo/engine';

const NAME = 'eye';
const COLORS: Record<Role, string> = { picture: '#d6457a', button: '#c98a00', field: '#c98a00', heading: '#2456d6', ad: '#d6457a', link: '#2a7d5f', panel: '#7a5bd0' };
const eyeButton = document.querySelector<HTMLButtonElement>('#eye')!;
const playButton = document.querySelector<HTMLButtonElement>('#play')!;

let close: (() => void) | null = null;
function show(): () => void {
  const map = new PageMap<PageBlock>({ hp: () => 1, wall: () => 0, dress: (b) => b }, NAME);
  const canvas = document.createElement('canvas');
  canvas.setAttribute(`data-${NAME}`, '');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9';
  document.body.append(canvas);
  const g = canvas.getContext('2d')!;
  const near: PageBlock[] = [];
  let asked = 0, k = 0, w = 0, h = 0, since = 0;
  map.observe();
  map.startScan();
  const frame = (now: number): void => {
    asked = requestAnimationFrame(frame);
    if (map.scanning) map.scanStep(4);
    if (now - since > 400) { since = now; map.refreshVisible(scrollX, scrollY, scrollX + innerWidth, scrollY + innerHeight); map.maybeRescan(now); }
    if (w !== innerWidth || h !== innerHeight) { k = fillWindow(canvas); w = innerWidth; h = innerHeight; }
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, w, h);
    g.translate(-scrollX, -scrollY);
    g.font = '600 12px system-ui';
    for (const b of map.query(scrollX, scrollY, scrollX + w, scrollY + h, near)) {
      g.fillStyle = COLORS[b.role] + '2e';
      g.strokeStyle = COLORS[b.role];
      g.lineWidth = 2;
      g.fillRect(b.x, b.y, b.w, b.h);
      g.strokeRect(b.x, b.y, b.w, b.h);
      const room = g.measureText(b.role).width + 10;
      g.fillStyle = COLORS[b.role];
      g.fillRect(b.x - 1, b.y - 17, room, 17);
      g.fillStyle = '#fff';
      g.fillText(b.role, b.x + 4, b.y - 4);
    }
  };
  asked = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(asked); map.dispose(); canvas.remove(); };
}

const set = (on: boolean): void => {
  close?.();
  close = on ? show() : null;
  eyeButton.setAttribute('aria-pressed', String(on));
};
eyeButton.onclick = () => set(!close);
playButton.onclick = () => {
  set(false);
  playButton.blur();
  // Running the script starts the game, and running it again would end it.
  const s = document.createElement('script');
  s.src = '../hop.js';
  s.onload = () => s.remove();
  document.body.append(s);
};
