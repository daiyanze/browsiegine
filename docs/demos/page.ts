import { Input, Loop, PageFx, PageMap, fillWindow } from '@syndroo/engine';
import type { PageBlock } from '@syndroo/engine';

const NAME = 'demo';

function play(): void {
  const map = new PageMap<PageBlock>({ hp: () => 3, wall: () => 0, dress: (b) => b }, NAME);
  const fx = new PageFx(NAME);
  // On a phone the left half steers and a tap on the right half shoots.
  const touch = matchMedia('(pointer: coarse)').matches;
  const input = new Input(touch ? { steers: (x) => x < innerWidth / 2, wake: () => {} } : null);

  // The game's own canvas lies over the page, with data-<name> so that it is not part of the map.
  const canvas = document.createElement('canvas');
  canvas.setAttribute(`data-${NAME}`, '');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none';
  document.documentElement.append(canvas);
  const g = canvas.getContext('2d')!;
  const me = { x: scrollX + innerWidth - 40, y: scrollY + 40 };
  let look = 0;

  fx.init();
  input.attach();
  map.observe();
  map.startScan();

  const loop = new Loop((dt) => {
    if (input.hit('Escape')) return stop();
    if (map.scanning) map.scanStep(4);          // at most four milliseconds a frame
    if ((look -= dt) <= 0) {                    // keeps up with a page that changes
      look = 0.4;
      map.refreshVisible(scrollX, scrollY, scrollX + innerWidth, scrollY + innerHeight);
      map.maybeRescan(performance.now());
    }
    const push = input.push();
    me.x += (push ? push.x : +input.down('KeyD', 'ArrowRight') - +input.down('KeyA', 'ArrowLeft')) * 220 * dt;
    me.y += (push ? push.y : +input.down('KeyS', 'ArrowDown') - +input.down('KeyW', 'ArrowUp')) * 220 * dt;
    map.resolve(me, 12);                        // out of whatever is solid

    if (input.clicked) {
      const x = input.mouseX + scrollX, y = input.mouseY + scrollY, b = map.visibleAt(x, y);
      if (b && --b.hp > 0) fx.hit(b, x - me.x, y - me.y);
      else if (b) { map.kill(b); fx.destroy(b); }
      else fx.knockWord(input.mouseX, input.mouseY);
    }

    const k = fillWindow(canvas);
    g.setTransform(k, 0, 0, k, -scrollX * k, -scrollY * k);
    g.fillStyle = '#2456d6';
    g.beginPath();
    g.arc(me.x, me.y, 12, 0, Math.PI * 2);
    g.fill();
    input.endFrame();
  });

  // Afterwards the page is exactly as it was.
  function stop(): void {
    loop.stop();
    input.detach();
    map.dispose();
    fx.restore();
    canvas.remove();
  }
  loop.start();
}
document.querySelector('#go')!.addEventListener('click', play);
