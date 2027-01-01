import { Camera, Keys, Loop, Notice, Rng, atEdge, clamp, fillWindow, star, words } from 'syndroo';

const W = 2400, H = 1600, INK = '#131a33';
const canvas = document.querySelector('canvas')!, note = document.getElementById('note')!;
const g = canvas.getContext('2d')!;
const T = document.documentElement.lang.startsWith('zh')
  ? { begin: '跟着箭头去找星星', got: '捡到一颗', wall: '世界到头了', all: '五颗了！', more: '再来五颗' }
  : { begin: 'Follow the arrow to the star', got: 'A star', wall: 'That is the end of the world', all: 'Five stars!', more: 'On to the next five' };

// What to show and for how long is for Notice to say, what it looks like for the page.
const notice = new Notice<{ text: string; big?: boolean }>((n) => {
  note.className = n ? (n.big ? 'on big' : 'on') : '';
  if (n) note.textContent = n.text;
});
notice.say({ text: T.begin }, 4);

const keys = new Keys({ ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down' }, () => true);
let finger: { x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => { finger = e; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => { if (finger) finger = e; });
for (const end of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(end, () => { finger = null; });

const rng = new Rng(5), me = { x: W / 2, y: H / 2 }, cam = new Camera(W, H);
const place = () => ({ x: 100 + rng.next() * (W - 200), y: 100 + rng.next() * (H - 200) });
let goal = { x: W / 2 + 900, y: H / 2 - 500 }, count = 0;

const loop = new Loop((dt) => {
  const k = fillWindow(canvas), zoom = canvas.height / 600;
  let dx = keys.axis('left', 'right'), dy = keys.axis('up', 'down');
  if (finger) { dx = finger.x * k - (me.x * cam.scale + cam.ox); dy = finger.y * k - (me.y * cam.scale + cam.oy); }
  const far = Math.hypot(dx, dy);
  if (far > (finger ? 10 : 0)) {
    const x = me.x + (dx / far) * 520 * dt, y = me.y + (dy / far) * 520 * dt;
    me.x = clamp(x, 20, W - 20); me.y = clamp(y, 20, H - 20);
    if (me.x !== x || me.y !== y) notice.say({ text: T.wall }, 1);          // less important than what is below
  }
  if (Math.hypot(goal.x - me.x, goal.y - me.y) < 50) {
    goal = place();
    if (++count % 5) notice.say({ text: `${T.got} · ${count % 5} / 5` }, 1.5, 1);
    else { notice.say({ text: T.all, big: true }, 2, 2); notice.after({ text: T.more }, 2); }
  }
  notice.step(dt);
  keys.flush();

  cam.scale = zoom;
  cam.glide(me.x, me.y, dt);
  cam.frame(canvas.width / zoom, 600);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#35437c'; g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(zoom, 0, 0, zoom, cam.ox, cam.oy);
  g.fillStyle = '#4c5f9e';
  for (let y = 0; y < H; y += 100) for (let x = (y / 100) % 2 * 100; x < W; x += 200) g.fillRect(x, y, 100, 100);
  star(g, goal.x, goal.y, 26, '#ffd23d', 0, INK);
  g.fillStyle = '#ff7aa8'; g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.arc(me.x, me.y, 20, 0, 7); g.stroke(); g.fill();

  // The arrow keeps 40 from the rim, and comes only when the star is out of sight.
  const on = (p: { x: number; y: number }) => ({ x: (p.x * zoom + cam.ox) / k, y: (p.y * zoom + cam.oy) / k });
  const to = on(goal), edge = atEdge(to.x, to.y, { x: 40, y: 40, w: innerWidth - 80, h: innerHeight - 80 }, on(me));
  if (edge) {
    g.setTransform(k, 0, 0, k, edge.x * k, edge.y * k);
    words(g, String(Math.round(Math.hypot(goal.x - me.x, goal.y - me.y) / 50)), -Math.cos(edge.turn) * 30, -Math.sin(edge.turn) * 30, 15, '#ffd23d', INK);
    g.rotate(edge.turn);
    g.fillStyle = '#ffd23d'; g.strokeStyle = INK; g.lineWidth = 5; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(18, 0); g.lineTo(-10, -14); g.lineTo(-4, 0); g.lineTo(-10, 14); g.closePath(); g.stroke(); g.fill();
  }
});
loop.start();
