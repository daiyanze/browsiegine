// Walls, shots and platforms, without a browser: bun test/collide.mjs
import { build } from 'esbuild';

const { outputFiles } = await build({ entryPoints: ['src/index.ts'], bundle: true, format: 'esm', write: false });
const E = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more !== '' ? ` (${more})` : ''}`); };
const near = (a, b, by = 1e-6) => Math.abs(a - b) <= by;

// ---- walls, seen from above
const wall = { x: 100, y: 0, w: 2, h: 200 };
let p = { x: 50, y: 50 };
let met = E.moveRound(p, 10, 400, 30, [wall]);
check('a fast walker stops at a thin wall and slides along it', near(p.x, 90, 1e-3) && near(p.y, 80, 1e-3) && met[0] === wall && met.length === 1, `${p.x}, ${p.y}`);
p = { x: 50, y: 50 };
check('and is told of nothing where nothing is', !E.moveRound(p, 10, 20, 0, [wall]).length && p.x === 70);
const row = Array.from({ length: 9 }, (_, i) => ({ x: i * 20, y: 100, w: 20, h: 20 }));
p = { x: 15, y: 90 };
for (let i = 0; i < 40; i++) E.moveRound(p, 10, 3, 3, row);
check('nobody trips where walls meet', near(p.x, 135, 1e-3) && near(p.y, 90, 1e-3), `${p.x}, ${p.y}`);
const post = { x: 0, y: 0, r: 12 };
p = { x: -30, y: 1 };
for (let i = 0; i < 60; i++) E.moveRound(p, 8, 2, 0, [post]);
check('it slides round a post', p.x > 20 && Math.hypot(p.x, p.y) >= 20 - 1e-3);
p = { x: 104, y: 50 };
E.pushOut(p, 10, [{ x: 100, y: 0, w: 60, h: 200 }]);
check('one that is inside comes out by the nearest side', p.x === 90 && p.y === 50);
p = { x: 0, y: 0 };
E.moveRound(p, 10, 300, 0, [{ x: 40, y: -50, w: 5, h: 45 }, { x: 40, y: 5, w: 5, h: 45 }]);
check('a gap that is too narrow holds', p.x < 40, p.x);
p = { x: 0, y: 0 };
E.moveRound(p, 10, 100, 0, [{ x: 40, y: -50, w: 5, h: 40 }, { x: 40, y: 10, w: 5, h: 40 }]);
check('and one that just fits does not', near(p.x, 100, 1e-3), p.x);
check('what is gone is in nobody\'s way', !E.pushOut({ x: 100, y: 50 }, 10, [{ ...wall, gone: true }]).length && !E.firstHit(0, 50, 200, 50, 1, [{ ...wall, gone: true }]));

const rng = new E.Rng(5);
{
  // Far steps among many walls: there is always room where it stops.
  let inside = 0;
  for (let n = 0; n < 400; n++) {
    const walls = Array.from({ length: 12 }, () => (rng.next() < 0.3 ? { x: rng.range(0, 400), y: rng.range(0, 400), r: rng.range(3, 40) } : { x: rng.range(0, 400), y: rng.range(0, 400), w: rng.range(1, 120), h: rng.range(1, 120) }));
    const q = { x: rng.range(0, 400), y: rng.range(0, 400) };
    if (E.pushOut({ ...q }, 9, walls).length) continue;
    for (let i = 0; i < 30; i++) {
      E.moveRound(q, 9, rng.range(-60, 60), rng.range(-60, 60), walls);
      if (walls.some((w) => E.touches({ ...q, r: 9 * 0.999 }, w))) inside++;
    }
  }
  check('a walker never ends up in a wall', !inside, `${inside} of 12000`);
  let passed = 0;
  for (let n = 0; n < 2000; n++) {
    const q = { x: rng.range(-50, -10), y: rng.range(-400, 400) };
    E.moveRound(q, 9, rng.range(20, 900), rng.range(-200, 200), [{ x: 0, y: -5000, w: 0.5, h: 10000 }, { x: -200, y: -5000, w: 100, h: 10000 }]);
    if (q.x > 0) passed++;
  }
  check('nor on the other side of one', !passed, passed);
}

// ---- overlapping
check('things overlap or only touch', E.touches({ x: 0, y: 0, r: 5 }, { x: 9, y: 0, r: 5 }) && !E.touches({ x: 0, y: 0, r: 5 }, { x: 10, y: 0, r: 5 })
  && E.touches({ x: 0, y: 0, w: 5, h: 5 }, { x: 4, y: 4, w: 5, h: 5 }) && !E.touches({ x: 0, y: 0, w: 5, h: 5 }, { x: 5, y: 0, w: 5, h: 5 })
  && E.touches({ x: 0, y: 0, w: 5, h: 5 }, { x: 8, y: 2, r: 4 }) && !E.touches({ x: 8, y: 8, r: 4 }, { x: 0, y: 0, w: 5, h: 5 }));

// ---- shots
const foes = [{ x: 300, y: 4, r: 10 }, { x: 150, y: -3, r: 10 }, { x: 200, y: 40, r: 10 }];
let h = E.firstHit(0, 0, 5000, 0, 2, foes);
check('a fast shot hits the first in its way', h.what === foes[1] && h.x < 150 && near(Math.hypot(h.x - 150, h.y + 3), 12), h.x.toFixed(2));
check('a beam meets them all in turn', E.allHits(0, 0, 5000, 0, 2, foes).map((q) => q.what.x).join() === '150,300');
check('one that was hit already can be left out', E.firstHit(0, 0, 5000, 0, 2, foes, (f) => f === foes[1]).what === foes[0]);
check('a shot that ends before it hits nothing', E.firstHit(0, 0, 130, 0, 2, foes) === null);
h = E.firstHit(0, 50, 200, 60, 3, [wall]);
check('it stops in front of a wall, which says where it faces', near(h.x, 97) && h.nx === -1 && h.ny === 0);
h = E.firstHit(94, -50, 100, 50, 5, [wall]);
check('a wide shot clips a corner, and no more than that', h.nx < 0 && h.ny < 0 && near(Math.hypot(h.x - 100, h.y), 5) && E.firstHit(90, -8, 98.5, -3.9, 4, [{ x: 100, y: 0, w: 50, h: 50 }]) === null);
h = E.firstHit(101, 50, 300, 50, 0, [wall]);
check('what it starts in is hit at once', h.at === 0 && E.firstHit(100, 50, 40, 50, 0, [wall]) === null);
const hill = { x: 0, y: 100, w: 100, h: 50, y2: 0 };
h = E.firstHit(20, 0, 20, 200, 0, [hill]);
check('a slope is hit where it is', near(h.y, 80) && near(h.nx, -Math.SQRT1_2) && near(h.ny, -Math.SQRT1_2) && E.firstHit(-20, 60, 30, 60, 0, [hill]) === null, h.y);
{
  // Against the plain way: many small steps.
  let odd = 0;
  for (let n = 0; n < 3000; n++) {
    const t = rng.next() < 0.5 ? { x: rng.range(-20, 20), y: rng.range(-20, 20), r: rng.range(2, 15) } : { x: rng.range(-20, 10), y: rng.range(-20, 10), w: rng.range(1, 25), h: rng.range(1, 25) };
    const [x0, y0, x1, y1] = Array.from({ length: 4 }, () => rng.range(-50, 50)), r = rng.range(0.5, 8);
    let first = -1;
    for (let i = 0; i <= 1000 && first < 0; i++) if (E.touches({ x: x0 + ((x1 - x0) * i) / 1000, y: y0 + ((y1 - y0) * i) / 1000, r }, t)) first = i / 1000;
    const q = E.firstHit(x0, y0, x1, y1, r, [t]);
    // It may graze something between two of the small steps.
    if (first < 0 ? q && E.firstHit(x0, y0, x1, y1, r - 0.01, [t]) : !q || Math.abs(q.at - first) > 0.0011) odd++;
  }
  check('3000 shots hit where many small steps would', !odd, odd);
}

// ---- platforms, seen from the side
const DT = 1 / 60, HOW = { gravity: 1800, fall: 900 };
const go = (all, b, n, each = () => {}, how = HOW) => { let tick = 0; const said = []; for (let i = 0; i < n; i++) { each(b, i); E.stepPlatforms(all, ++tick / 60, DT); said.push(E.moveBody(all, b, DT, how)); } return said; };
const floor = { x: 0, y: 300, w: 600, h: 40 };
let b = E.newBody(100, 100, 20, 40);
let said = go([floor], b, 60);
check('it falls, lands once and stands', b.y === 300 && b.on === 0 && b.air === 0 && said.filter((t) => t.landed > 600).length === 1 && said.at(-1).landed === 0);
b.vy = -600;
let top = 300; const airs = [];
go([floor], b, 60, (q) => { top = Math.min(top, q.y); airs.push(q.air); });
check('it jumps and comes down again', b.y === 300 && top < 210 && airs[1] >= 1, top.toFixed(0));
b = { ...E.newBody(550, 300, 20, 40), on: 0, air: 0 };
let edge = -1; go([floor], b, 30, (q, i) => { q.vx = 200; if (q.on < 0 && edge < 0) edge = q.air; });
check('just after an edge it can still jump', edge > 0 && edge < 0.1 && b.y > 300, edge);

const block = { x: 300, y: 200, w: 30, h: 100 };
b = { ...E.newBody(100, 300, 20, 40), on: 0 };
said = go([floor, block], b, 120, (q) => { q.vx = 250; });
check('a block stops it', near(b.x, 290) && b.vx === 0 && said.at(-1).side === 1);
b = { ...E.newBody(100, 300, 20, 40), on: 0 };
E.moveBody([floor, { ...block, w: 1 }], b, DT, HOW); b.vx = 60000; E.moveBody([floor, { ...block, w: 1 }], b, DT, HOW);
check('however fast it is', near(b.x, 290), b.x);
b = { ...E.newBody(200, 300, 20, 40), on: 0 };
said = go([floor, { x: 150, y: 200, w: 100, h: 30 }], b, 40, (q, i) => { if (!i) q.vy = -700; });
check('it bumps its head on one', said.some((t) => t.head) && b.y === 300);

const ledge = { x: 150, y: 220, w: 100 };
b = { ...E.newBody(200, 300, 20, 40), on: 0 };
go([floor, ledge], b, 60, (q, i) => { if (!i) q.vy = -700; });
const up = b.y === 220 && b.on === 1;
const fell = E.letGo([floor, ledge], b);
go([floor, ledge], b, 60);
check('it jumps up through a ledge, stands on it and lets go of it', up && fell && b.y === 300 && !E.letGo([floor, ledge], b));
b = { ...E.newBody(200, 220, 20, 40), on: 0 };
const two = [{ x: 100, y: 220, w: 100 }, { x: 200, y: 220, w: 100 }, floor];
E.letGo(two, b); go(two, b, 60);
check('also where two ledges meet', b.y === 300);
b = E.newBody(200, 0, 20, 40); b.vy = 60000;
E.moveBody([floor, ledge], b, DT, { gravity: 1800, fall: 60000 });
check('no fall is too fast for a ledge', b.y === 220);

// Up a slope, over a flat top with a block's edge, and down on the other side.
const hillside = [{ x: 0, y: 300, w: 200, h: 60 }, { x: 200, y: 300, w: 100, y2: 240, h: 60 }, { x: 300, y: 240, w: 100, h: 120 }, { x: 400, y: 240, w: 100, y2: 300, h: 120 }, { x: 500, y: 300, w: 200, h: 60 }];
for (const [name, list] of [['blocks', hillside], ['ledges', hillside.map(({ h: _, ...q }) => q)], ['one ground under a hill', [{ x: 0, y: 300, w: 700, h: 60 }, { ...hillside[1], h: 60 }, { ...hillside[2], h: 60 }, { ...hillside[3], h: 70 }]]]) for (const way of [1, -1]) {
  b = { ...E.newBody(way > 0 ? 50 : 650, 300, 20, 40), on: way > 0 || list.length < 5 ? 0 : 4 };
  let off = 0, hop = 0, was = 300, high = 300;
  said = go(list, b, 180, (q) => { q.vx = 200 * way; if (q.on < 0) off++; hop = Math.max(hop, Math.abs(q.y - was)); was = q.y; high = Math.min(high, q.y); });
  check(`it walks over a hill of ${name}, ${way > 0 ? 'to the right' : 'to the left'}`, !off && high === 240 && b.y === 300 && (way > 0 ? b.x > 640 : b.x < 60) && hop < 2.5 && !said.some((t) => t.side), `off ${off}, hop ${hop.toFixed(1)}, ${b.x.toFixed(0)} ${b.y.toFixed(0)} ${said.filter((t) => t.side).length}`);
}
b = { ...E.newBody(50, 300, 20, 40), on: 0 };
go([{ x: 0, y: 300, w: 400, h: 50 }, { x: 100, y: 240, w: 200, y2: 300 }], b, 60, (q) => { q.vx = 200; });
check('it walks under the high end of a slope, not onto it', b.on === 0 && b.y === 300);
b = E.newBody(110, 200, 20, 40);
let least = 1e9; go(hillside, b, 60, (q) => { q.vx = 500; if (q.x > 200 && q.x < 300) least = Math.min(least, 300 - (q.x - 200) * 0.6 - q.y); });
check('in the air, a slope is no wall', b.x > 400 && least > -0.5, b.x);

const stairs = [{ x: 0, y: 300, w: 200, h: 50 }, ...Array.from({ length: 6 }, (_, i) => ({ x: 200 + i * 12, y: 290 - i * 10, w: 12, h: 60 + i * 10 })), { x: 272, y: 240, w: 300, h: 100 }];
b = { ...E.newBody(150, 300, 20, 40), on: 0 };
go(stairs, b, 100, (q) => { q.vx = 200; }, { ...HOW, step: 12 });
const climbed = b.y === 240 && b.x > 300;
let flew = 0; go(stairs, b, 100, (q) => { q.vx = -200; if (q.on < 0) flew++; }, { ...HOW, step: 12 });
check('it walks up and down stairs', climbed && !flew && b.y === 300);
b = { ...E.newBody(150, 300, 20, 40), on: 0 };
said = go(stairs, b, 60, (q) => { q.vx = 200; });
check('but only if the game says so', near(b.x, 190) && said.at(-1).side === 1);
b = { ...E.newBody(150, 300, 20, 40), on: 0 };
const cave = [...hillside, { x: 190, y: 200, w: 200, h: 30 }];
said = go(cave, b, 90, (q) => { q.vx = 200; });
check('a ceiling over a slope stops it', b.y - 40 >= 230 - 0.5 && b.x < 300 && said.at(-1).side === 1, `${b.x.toFixed(0)} ${b.y.toFixed(0)}`);

// ---- platforms that move
const lift = { x: 100, y: 300, w: 80, h: 20, path: { dx: 0, dy: -150, secs: 3 } };
b = { ...E.newBody(140, 300, 20, 40), on: 0 };
let apart = 0; go([lift], b, 400, () => { if (b.on !== 0 || !near(b.y, lift.y, 1e-9)) apart++; });
check('a lift takes it up and down', !apart, apart);
const cart = { x: 100, y: 300, w: 80, path: { dx: 200, dy: 0, secs: 4 } };
b = { ...E.newBody(140, 300, 20, 40), on: 0 };
go([cart], b, 120);
check('a cart takes it along', b.on === 0 && near(b.x - cart.x, 40), b.x - cart.x);
b = { ...E.newBody(200, 300, 20, 40), on: 0 };
const pusher = { x: 100, y: 260, w: 40, h: 40, path: { dx: 200, dy: 0, secs: 4 } };
said = go([{ x: 0, y: 300, w: 600, h: 40 }, pusher], b, 120);
check('a moving block pushes it', near(b.x, pusher.x + 50, 1e-6) && b.y === 300 && !said.some((t) => t.crushed), b.x);
said = go([{ x: 0, y: 300, w: 600, h: 40 }, { x: 100, y: 260, w: 40, h: 40, path: { dx: 200, dy: 0, secs: 4 } }, { x: 270, y: 200, w: 40, h: 100 }], { ...E.newBody(200, 300, 20, 40), on: 0 }, 120);
check('and against a wall it crushes it', said.some((t) => t.crushed));
b = { ...E.newBody(200, 300, 20, 40), on: 0 };
const press = { x: 150, y: 100, w: 100, h: 50, path: { dx: 0, dy: 130, secs: 4 } };
said = go([floor, press], b, 120);
const first = said.findIndex((t) => t.crushed);
check('one that comes down on it says so before anything else', first > 0 && !said.slice(0, first).some((t) => t.side || t.head));
said = go([{ x: 100, y: 300, w: 80, h: 20, path: { dx: 0, dy: -150, secs: 3 } }, { x: 100, y: 150, w: 80, h: 40 }], { ...E.newBody(140, 300, 20, 40), on: 0 }, 120);
check('so does a ceiling above a lift', said.some((t) => t.crushed));
const hatch = [floor, { x: 200, y: 340, w: 80, h: 40, path: { dx: 0, dy: -80, secs: 3 } }];
b = { ...E.newBody(230, 300, 20, 40), on: 0 };
go(hatch, b, 90);
check('a block that rises from the ground takes it along', b.on === 1 && near(b.y, 260), b.y);
const raft = { x: 100, y: 300, w: 80, sink: { by: 30, speed: 60, back: 30 } };
b = { ...E.newBody(140, 300, 20, 40), on: 0 };
go([raft], b, 60);
const sunk = raft.y; b.vy = -500; go([raft], b, 10); const back = raft.y; raft.path = undefined; go([raft], b, 120);
check('a raft goes down under a weight and comes back up', sunk === 330 && back < 330 && b.on === 0 && raft.y === 330);
raft.gone = true; go([raft], b, 5);
check('it falls when what it stands on breaks', b.on === -1 && b.y > 330);

{
  // Anything at all: nobody ends up in a block or loses the ground, and the same input gives the same end.
  let stuck = 0, steps = 0, passed = 0; const ends = [];
  for (const round of [1, 2]) {
    const r = new E.Rng(77);
    for (let n = 0; n < 300; n++) {
      const all = [{ x: -5000, y: 400, w: 10000, h: 100 }];
      for (let i = 0; i < 9; i++) { const y = r.range(100, 390), slope = r.next() < 0.3; all.push({ x: r.range(0, 500), y, w: r.range(20, 150), ...(r.next() < 0.6 && { h: r.range(60, 90) }), ...(slope && { y2: y + r.range(-50, 50) }) }); }
      const q = E.newBody(r.range(0, 500), 60, r.range(8, 30), r.range(20, 50));
      for (let i = 0; i < 240; i++) {
        if (i % 20 === 0) q.vx = r.range(-400, 400);
        if (q.on >= 0 && r.next() < 0.08) q.vy = -r.range(300, 800);
        if (r.next() < 0.02) E.letGo(all, q);
        const t = E.moveBody(all, q, DT, { ...HOW, step: 8 });
        if (round === 1) {
          steps++;
          const mid = { x: q.x, y: q.y - q.h / 2 };
          if (!t.crushed && all.some((k) => k.h && mid.x > k.x && mid.x < k.x + k.w && mid.y > E.topAt(k, mid.x) && mid.y < k.y + k.h)) stuck++;
          if (q.y > 400.001) passed++;
        }
      }
      ends.push(`${q.x} ${q.y} ${q.on}`);
    }
  }
  check('no jumble of platforms swallows it', !stuck && !passed, `${stuck} of ${steps}, ${passed}`);
  check('the same input always leads to the same place', ends.slice(0, 300).join() === ends.slice(300).join());
}
if (bad) { console.log(`${bad} failed`); process.exit(1); }
