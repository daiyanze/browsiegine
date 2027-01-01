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
async function play({ late, fps = 60, seconds = 20, own = false, quiet = () => false, nap = () => false, press = (n) => n % 40 < 20, push = 0, phase = 7, every = undefined }) {
  clock = 0;
  let seed = 11;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const post = [];
  const seats = [{ id: 0 }, { id: 1 }];
  const make = (me) => {
    // Only what a room had before it could come back. Games that bring a room of their own have no more either.
    const room = { me, host: !me, lead: 0, seats, closed: false, lock: async () => {}, attend(fn) { this.fn = fn; }, send(to, note, fast) { let d = late(rnd, clock); if (!fast && d === Infinity) d = 200; if (d < Infinity) post.push([clock + d, to, note instanceof ArrayBuffer ? note : JSON.parse(JSON.stringify(note))]); } };
    return room;
  };
  const rooms = [make(0), make(1)];
  const s = { t: 0, all: [{ id: 0, x: 0 }, { id: 1, x: 0 }] };
  const walk = (p, go) => { p.x += go ? 5 : 0; };
  let count = 0;
  const pressed = [], turned = [];
  let goes = 0;
  const rules = (me) => ({
    every,
    read: () => { if (!me) { const on = (s.t % 50) < 25 ? 1 : 0; if (on !== goes) turned.push(clock); return (goes = on); } count++; const on = press(count); if (on && !pressed.at(-1)?.on) pressed.push({ on, at: clock }); else if (!on && pressed.at(-1)?.on) pressed.push({ on, at: clock }); return on ? 1 : 0; },
    step: (i) => { s.t++; for (const p of s.all) walk(p, i[p.id]); if (push && s.t === push) s.all[1].x += 60; },
    save: () => s,
    glide: ['t', 'x'],
    ...(own ? { own: { of: (s, me) => s.all.find((p) => p.id === me), move: walk } } : {}),
  });
  const host = new Match(rooms[0], rules(0)), guest = new Match(rooms[1], rules(1));
  const ages = [], shown = [], frame = 1000 / fps;
  let owed = 0, held = 0, hostStep = 0, hostNext = 0, guestNext = phase;
  while (clock < seconds * 1000) {
    const next = Math.min(hostNext, guestNext, ...post.map((p) => p[0]));
    clock = next;
    for (const p of post.filter((p) => p[0] <= clock)) { post.splice(post.indexOf(p), 1); rooms[p[1]].fn(1 - p[1], p[2]); }
    await settle();
    if (hostNext <= clock) { hostNext += STEP; if (!quiet(clock)) { hostStep++; host.step(); await settle(); } }
    if (guestNext <= clock) {
      guestNext += frame;
      owed += frame / STEP;
      while (owed >= 1 - 1e-6) { owed--; if (!nap(clock)) guest.step(); }
      const st = guest.state(Math.max(0, owed));
      if (st && clock > 3000) {
        ages.push((hostStep + (clock - hostNext + STEP) / STEP - st.t) * STEP);
        const was = shown.at(-1);
        if (was && st.t - was.t < 0.3 * frame / STEP) held++;
        shown.push({ at: clock, t: st.t, x: st.all[1].x, y: st.all[0].x, off: Math.abs(st.all[0].x - s.all[0].x) });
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
  // From the step in which the host's player starts or stops to the picture on which that shows.
  const sees = [];
  for (const at of turned) {
    const i = shown.findIndex((f) => f.at >= at);
    if (i < 2 || at < 3200) continue;
    const pace = (k) => (shown[k].y - shown[k - 1].y) / (frame / STEP);
    const moving = pace(i - 1) > 2.5;
    const j = shown.findIndex((f, k) => k >= i && (pace(k) > 2.5) !== moving);
    if (j > 0) sees.push(shown[j].at - at);
  }
  const mean = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1);
  let back = 0; for (let i = 1; i < shown.length; i++) back = Math.max(back, shown[i - 1].x - shown[i].x);
  const jump = Math.max(...shown.slice(1).map((f, i) => Math.abs(f.x - shown[i].x)));
  let shy = 0; for (let i = 1; i < shown.length; i++) shy = Math.max(shy, shown[i - 1].y - shown[i].y);
  return { sees: mean(sees), shy, miss: mean(shown.map((f) => f.off)), age: mean(ages), held: (held / ages.length) * 100, wait: mean(waits), back, jump, off: Math.abs(guest.state(0).all[1].x - s.all[1].x), guest, host };
}

const jitter = (base, more, lost = 0) => (rnd) => (rnd() < lost ? Infinity : base - Math.log(1 - rnd()) * more);
const nets = {
  none: () => 0,
  still: jitter(2, 1),
  wifi: jitter(3, 6, 0.005),
  busy: jitter(5, 20, 0.02),
  // Everything waits for up to 120 ms, every two seconds.
  gusts: (rnd, now) => 3 + rnd() * 3 + Math.max(0, 120 - (now % 2000)),
};
if (process.argv[2] === 'show') {
  for (const [name, late] of Object.entries(nets)) for (const fps of [30, 60, 120]) {
    // Where the frames of the two devices fall against each other is chance, so it takes several.
    const all = [];
    for (const phase of [1, 5, 9, 13]) all.push(await play({ late, fps, phase }));
    const of = (k) => all.reduce((a, r) => a + r[k], 0) / all.length;
    console.log(name.padEnd(6), String(fps).padStart(4), `position ${of('age').toFixed(0)} ms late, a turn shows after ${of('sees').toFixed(0)} ms, own key after ${of('wait').toFixed(0)} ms, stands still ${of('held').toFixed(1)}%, back ${Math.max(...all.map((r) => r.shy)).toFixed(1)}, off by ${of('miss').toFixed(1)}`);
  }
  process.exit();
}
{
  const ms = (r) => `position ${r.age.toFixed(0)} ms late, a turn shows after ${r.sees.toFixed(0)} ms, ${r.shy.toFixed(1)} back, still in ${r.held.toFixed(1)}%`;
  // Always 2 of every third state behind, as it once was, came to 107 ms without any delay in the network.
  for (const fps of [60, 120]) for (const phase of [1, 13]) {
    const r = await play({ late: nets.none, fps, phase });
    check(`no delay in the network, ${fps} frames: only the wait for the next frame is left`, r.age < 17 && r.sees < 17 && r.shy < 1 && !r.held, ms(r));
  }
  const wifi = await play({ late: nets.wifi }), busy = await play({ late: nets.busy }), gusts = await play({ late: nets.gusts });
  check('an ordinary network: hardly later, and smooth', wifi.age < 25 && wifi.sees < 30 && wifi.shy < 4 && wifi.held < 0.5, ms(wifi));
  check('a bad one: later, and still smooth', busy.age > wifi.age && busy.age < 50 && busy.shy < 5 && busy.held < 0.5, ms(busy));
  check('one with gusts: it stands still only in the long ones', gusts.age < 35 && gusts.shy < 4 && gusts.held < 4, ms(gusts));
  const rare = await play({ late: nets.wifi, every: 3 });
  check('a game may still send less', rare.age > wifi.age && rare.age < 80 && rare.shy < 8, ms(rare));
}
{
  // 400 ms after the guest, or the host, left out some steps, as after a long frame.
  for (const who of ['nap', 'quiet']) {
    const r = await play({ late: nets.still, seconds: 6.5, [who]: (t) => t > 6000 && t < 6100 });
    check(`${who === 'nap' ? 'a guest' : 'a host'} that stood still for a moment is soon back`, Math.abs(r.guest.newest - r.guest.head) < 1.5, `${(r.guest.newest - r.guest.head).toFixed(1)} steps behind`);
  }
  const steady = await play({ late: nets.still, seconds: 30 });
  const calmed = await play({ late: (rnd, now) => (now < 15000 ? nets.busy : nets.still)(rnd), seconds: 30 });
  const end = (r) => r.guest.newest - r.guest.head;
  check('once the network is calm again, so is the picture', Math.abs(end(calmed) - end(steady)) < 1, `${end(calmed).toFixed(1)} and ${end(steady).toFixed(1)} steps behind the newest`);
  check('and nothing waits at the host for long', calmed.host.lines.get(1).queue.length <= 1);
}
for (const [name, late] of Object.entries(nets)) {
  const without = await play({ late }), r = await play({ late, own: true });
  check(`${name}: with \`own\` a key shows in the next frame`, r.wait < 20 && without.wait >= r.wait - 1, `${r.wait.toFixed(0)} ms, and ${without.wait.toFixed(0)} without`);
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
/**
 * Many on one network where only one can send at a time, as on Wi-Fi: each message takes `cost` milliseconds
 * of it, and `full(now)` more for what the neighbours send. What does not fit waits. With `late` messages take their own time instead.
 */
async function crowd({ n, cost = 0.5, full = () => 0, late, seconds = 30, rules = {}, lost = 0 }) {
  clock = 0;
  let seed = 7, free = 0, sent = 0;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const post = [], seats = Array.from({ length: n }, (_, id) => ({ id }));
  const s = { t: 0, x: 0, taps: 0 };
  const rooms = seats.map(({ id }) => ({
    me: id, host: !id, lead: 0, seats, closed: false, lock: async () => {}, attend(fn, swap) { this.fn = fn; this.swap = swap; },
    send(to, note) {
      sent++;
      let at;
      if (late) at = clock + late(rnd, clock, id || to);
      else { if (free - clock > 1000) return; at = free = Math.max(free, clock) + cost + full(clock); }
      if (rnd() >= lost && at < Infinity) post.push([at + 1, to, id, note instanceof ArrayBuffer ? note : JSON.parse(JSON.stringify(note))]);
    },
  }));
  let tapped = 0;
  const all = rooms.map((room, me) => { let k = 0; return new Match(room, {
    // One guest taps now and then, for one step.
    read: () => { const tap = me === 1 && ++k % 23 === 0 && clock < (seconds - 2) * 1000; if (tap) tapped++; return tap ? 1 : 0; },
    step: (i) => { s.t++; s.x += 5; if (i[1]) s.taps++; }, hold: () => 0, save: () => s, load: () => {}, glide: ['t', 'x'], ...rules,
  }); });
  const next = all.map((_, i) => (i * 7.3) % STEP), ages = [], turns = [];
  let hostAt = 0, was = false, together = 0;
  while (clock < seconds * 1000) {
    const t = Math.min(...next), i = next.indexOf(t);
    for (const p of post.filter((p) => p[0] <= t).sort((a, b) => a[0] - b[0])) { post.splice(post.indexOf(p), 1); clock = p[0]; rooms[p[1]].fn(p[2], p[3]); await null; }
    await settle();
    clock = t; next[i] += STEP;
    all[i].step();
    if (!i) hostAt = t;
    else { const st = all[i].state(0); if (st) ages.push([t, (s.t + (t - hostAt) / STEP - st.t) * STEP]); }
    if (all[0].slowed !== was) turns.push([(was = !was), t / 1000]);
    if (was && all.every((m) => m.slowed)) together++;
  }
  const age = (from, to) => { const l = ages.filter(([t]) => t > from * 1000 && t < to * 1000); return l.reduce((a, [, x]) => a + x, 0) / l.length; };
  return { age, turns, sent, together, tapped, taps: s.taps, all, rooms };
}
{
  const show = (r) => r.turns.map(([on, t]) => `${on ? 'less' : 'all'} from ${t.toFixed(1)} s`).join(', ');
  const nets = { 'one with room': { cost: 0.3 }, 'an ordinary one': { late: jitter(3, 6, 0.005) }, 'a bad one where nobody waits for another': { late: jitter(5, 20, 0.02) }, 'one that is far away': { late: jitter(60, 5) }, 'one where a single guest is badly placed': { late: (rnd, now, who) => jitter(...(who === 1 ? [5, 60, 0.1] : [3, 6]))(rnd) } };
  for (const [name, net] of Object.entries(nets)) {
    const r = await crowd({ n: 8, ...net, seconds: 20 }), without = await crowd({ n: 8, ...net, seconds: 20, rules: { crowd: false } });
    check(`eight on ${name} send in every step`, !r.turns.length && r.sent === without.sent, show(r));
  }
  const few = await crowd({ n: 4, cost: 3.5 });
  check('four never send less, as they are not what fills it', !few.turns.length);

  // From 10 to 30 s the neighbours take so much that two thirds of the messages fit.
  const busy = { n: 12, cost: 0.5, full: (t) => (t > 10000 && t < 30000 ? 0.6 : 0), seconds: 75 };
  const r = await crowd(busy), without = await crowd({ ...busy, rules: { crowd: false } });
  check('before it is crowded everything is as it was', r.turns[0]?.[1] > 10 && Math.abs(r.age(3, 10) - without.age(3, 10)) < 0.01, `${r.age(3, 10).toFixed(0)} ms late`);
  check('soon after it is, all send less, the guests too', r.turns[0][0] && r.turns[0][1] < 13 && r.together > 0, show(r));
  check('and the picture is far less late', r.age(14, 30) < 60 && r.age(14, 30) < without.age(14, 30) / 4, `${r.age(14, 30).toFixed(0)} ms, and ${without.age(14, 30).toFixed(0)} without`);
  check('once there is room again, so does everybody', !r.all.some((m) => m.slowed) && Math.abs(r.age(70, 75) - without.age(3, 10)) < 2, `${r.age(70, 75).toFixed(0)} ms late`);

  const always = await crowd({ n: 12, cost: 1.1, seconds: 100 });
  const less = always.turns.filter(([on]) => on).map(([, t]) => t), again = always.turns.filter(([on]) => !on).map(([, t]) => t);
  const rests = again.map((t, i) => t - less[i]), tries = again.map((t, i) => (less[i + 1] ?? t) - t);
  check('where it stays crowded it tries again more and more seldom', rests.length >= 3 && rests.every((x, i) => !i || x > rests[i - 1] * 1.5), show(always));
  check('and a try is over at once', Math.max(...tries) < 2.5, `${Math.max(...tries).toFixed(1)} s at most`);

  const lossy = await crowd({ n: 12, cost: 1.1, seconds: 30, lost: 0.1, rules: { crowd: { calm: 1e6 } } });
  check('with less sent and a tenth lost, every short tap still counts', lossy.all[1].slowed && lossy.taps === lossy.tapped, `${lossy.taps} of ${lossy.tapped}`);
  const fixed = await crowd({ n: 12, cost: 1.1, seconds: 10, rules: { crowd: false } });
  check('`crowd: false` never sends less', !fixed.turns.length);

  for (const room of always.rooms) { room.host = room.me === 1; room.lead = 1; }
  always.all[0].gap = always.all[2].gap = 2;
  for (const i of [1, 2, 0]) always.rooms[i].swap();
  check('a new host begins with everything again', !always.all.slice(0, 3).some((m) => m.slowed));
}
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
