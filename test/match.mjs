// How late a guest sees things, and how often its picture stands still. Two matches play in one
// process over a made-up network with a clock of its own, so every run is the same.
import { build } from 'esbuild';

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra === '' ? '' : `  ${extra}`}`); };
const load = async (f) => import('data:text/javascript;base64,' + Buffer.from((await build({ entryPoints: [f], bundle: true, format: 'esm', write: false })).outputFiles[0].contents).toString('base64'));
const { Match } = await load('src/lan/match.ts');

// Packing takes real time, which this clock does not know. Here it is only passed on.
let clock = 0;
performance.now = () => clock;
globalThis.Blob = class { constructor([x]) { this.x = x; } stream() { return { pipeThrough: () => this.x }; } };
globalThis.Response = class { constructor(x) { this.x = x; } async arrayBuffer() { return new TextEncoder().encode(this.x).buffer; } async text() { return new TextDecoder().decode(this.x); } };
const settle = () => new Promise((r) => setImmediate(r));

const STEP = 1000 / 60;
/** `late(rnd, now)` is how long a message takes, in milliseconds, or Infinity when it gets lost. */
async function play({ late, fps = 60, seconds = 20, own = false, quiet = () => false, press = (n) => n % 40 < 20, push = 0 }) {
  clock = 0;
  let seed = 11;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const post = [];
  const seats = [{ id: 0 }, { id: 1 }];
  const make = (me) => {
    const room = { me, host: !me, seats, closed: false, lock: async () => {}, attend(fn) { this.fn = fn; }, send(to, note, fast) { let d = late(rnd, clock); if (!fast && d === Infinity) d = 200; if (d < Infinity) post.push([clock + d, to, note instanceof ArrayBuffer ? note : JSON.parse(JSON.stringify(note))]); } };
    return room;
  };
  const rooms = [make(0), make(1)];
  const s = { t: 0, all: [{ id: 0, x: 0 }, { id: 1, x: 0 }] };
  const walk = (p, go) => { p.x += go ? 5 : 0; };
  let count = 0;
  const pressed = [];
  const rules = (me) => ({
    read: () => { if (!me) return 0; count++; const on = press(count); if (on && !pressed.at(-1)?.on) pressed.push({ on, at: clock }); else if (!on && pressed.at(-1)?.on) pressed.push({ on, at: clock }); return on ? 1 : 0; },
    step: (i) => { s.t++; for (const p of s.all) walk(p, i[p.id]); if (push && s.t === push) s.all[1].x += 60; },
    save: () => s,
    glide: ['t', 'x'],
    ...(own ? { own: { of: (s, me) => s.all.find((p) => p.id === me), move: walk } } : {}),
  });
  const host = new Match(rooms[0], rules(0)), guest = new Match(rooms[1], rules(1));
  const ages = [], shown = [], frame = 1000 / fps;
  let owed = 0, held = 0, hostStep = 0, hostNext = 0, guestNext = 7;
  while (clock < seconds * 1000) {
    const next = Math.min(hostNext, guestNext, ...post.map((p) => p[0]));
    clock = next;
    for (const p of post.filter((p) => p[0] <= clock)) { post.splice(post.indexOf(p), 1); rooms[p[1]].fn(1 - p[1], p[2]); }
    await settle();
    if (hostNext <= clock) { hostNext += STEP; if (!quiet(clock)) { hostStep++; host.step(); await settle(); } }
    if (guestNext <= clock) {
      guestNext += frame;
      owed += frame / STEP;
      while (owed >= 1 - 1e-6) { owed--; guest.step(); }
      const st = guest.state(Math.max(0, owed));
      if (st && clock > 3000) {
        ages.push((hostStep - st.t) * STEP);
        const was = shown.at(-1);
        if (was && st.t - was.t < 0.3 * frame / STEP) held++;
        shown.push({ at: clock, t: st.t, x: st.all[1].x });
      }
    }
  }
  // From a key to the first picture on which the own player starts to move, or has stopped.
  const waits = [];
  for (const p of pressed) {
    const i = shown.findIndex((f) => f.at >= p.at);
    if (i < 1 || p.at < 3200 || !p.on) continue;
    const j = shown.findIndex((f, k) => k >= i && Math.abs(f.x - shown[k - 1].x) > 0.5);
    if (j > 0) waits.push(shown[j].at - p.at);
  }
  const mean = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1);
  let back = 0; for (let i = 1; i < shown.length; i++) back = Math.max(back, shown[i - 1].x - shown[i].x);
  const jump = Math.max(...shown.slice(1).map((f, i) => Math.abs(f.x - shown[i].x)));
  return { age: mean(ages), held: (held / ages.length) * 100, wait: mean(waits), back, jump, off: Math.abs(guest.state(0).all[1].x - s.all[1].x), guest, host };
}

const jitter = (base, more, lost = 0) => (rnd) => (rnd() < lost ? Infinity : base - Math.log(1 - rnd()) * more);
const nets = {
  still: jitter(2, 1),
  wifi: jitter(3, 6, 0.005),
  busy: jitter(5, 20, 0.02),
  // Everything waits for up to 120 ms, every two seconds.
  gusts: (rnd, now) => 3 + rnd() * 3 + Math.max(0, 120 - (now % 2000)),
};
if (process.argv[2] === 'show') {
  for (const [name, late] of Object.entries(nets)) for (const fps of [30, 60, 120]) for (const own of [false, true]) {
    const r = await play({ late, fps, own });
    console.log(name.padEnd(6), String(fps).padStart(4), own ? 'own' : '   ', `age ${r.age.toFixed(0)} ms  held ${r.held.toFixed(1)}%  key ${r.wait.toFixed(0)} ms  back ${r.back.toFixed(1)} jump ${r.jump.toFixed(1)}`);
  }
  process.exit();
}
{
  const still = await play({ late: nets.still }), wifi = await play({ late: nets.wifi }), busy = await play({ late: nets.busy }), gusts = await play({ late: nets.gusts });
  const ms = (r) => `${r.age.toFixed(0)} ms late, stands still in ${r.held.toFixed(1)}% of the frames`;
  // Always 2 states behind, as it once was, came to 100 ms on the steady network and 110 ms on the second one.
  check('a steady network: hardly late, and smooth', still.age < 60 && still.held < 0.2, ms(still));
  check('an ordinary one: a little later, and still smooth', wifi.age < 90 && wifi.age > still.age + 10 && wifi.held < 1, ms(wifi));
  check('a bad one: later instead of jerky', busy.age > wifi.age + 20 && busy.age < 160 && busy.held < 1, ms(busy));
  check('one with gusts, too', gusts.age < 160 && gusts.held < 1, ms(gusts));
}
{
  const steady = await play({ late: nets.still, seconds: 30 });
  const calmed = await play({ late: (rnd, now) => (now < 15000 ? nets.busy : nets.still)(rnd), seconds: 30 });
  const end = (r) => r.guest.newest - r.guest.head;
  check('once the network is calm again, so is the picture', end(calmed) < end(steady) + 1.5, `${end(calmed).toFixed(1)} and ${end(steady).toFixed(1)} steps behind the newest`);
  check('and nothing waits at the host for long', calmed.host.lines.get(1).queue.length <= 1);
}
for (const [name, late] of Object.entries(nets)) {
  const without = await play({ late }), r = await play({ late, own: true });
  check(`${name}: with \`own\` a key shows in the next frame`, r.wait < 20 && without.wait > 30, `${r.wait.toFixed(0)} ms, and ${without.wait.toFixed(0)} without`);
  check(`${name}: and the player does not hop about`, r.back < 3 && r.jump < 15, `most ${r.back.toFixed(1)} back, ${r.jump.toFixed(1)} in one frame, where 5 is a step`);
}
{
  const r = await play({ late: nets.still, own: true, press: () => false, push: 600 });
  check('what the host does to the player arrives, as a glide', r.off < 0.1 && r.jump > 1 && r.jump < 30, `60 away, at most ${r.jump.toFixed(1)} in one frame, ${r.off.toFixed(2)} left`);
  const gone = await play({ late: nets.still, own: true, press: () => true, seconds: 12, quiet: (t) => t > 8000 });
  check('without the host the own player soon waits', gone.off > 0 && gone.off <= 31 * 5, `${gone.off / 5} steps ahead`);
  const back = await play({ late: nets.still, own: true, press: (n) => n < 900, quiet: (t) => t > 6000 && t < 9000 });
  check('and all is well when it comes back', back.off < 0.1 && back.guest.newest - back.guest.head < 6, `${back.off.toFixed(2)} off, ${(back.guest.newest - back.guest.head).toFixed(1)} steps behind`);
}
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
