import { Loop } from '@syndroo/engine';
import { LanError, Match, meetTabs, Room } from '@syndroo/engine/lan';

interface Player { id: number; x: number; y: number }
interface State { players: Player[] }
type Goal = { x: number; y: number } | null;

// The host and a guest in one page. They really connect; in a game each has a device of its own.
const about = { game: 'demo', version: 1, seats: 2, meet: meetTabs() };

function walk(p: Player, to: Goal) {
  if (!to) return;
  const d = Math.hypot(to.x - p.x, to.y - p.y), k = Math.min(1, 0.012 / (d || 1));
  p.x += (to.x - p.x) * k;
  p.y += (to.y - p.y) * k;
}

function player(room: Room, canvas: HTMLCanvasElement) {
  let goal: Goal = null;
  canvas.onpointerdown = canvas.onpointermove = (e) => { if (e.type === 'pointerdown' || e.buttons) goal = { x: e.offsetX / canvas.clientWidth, y: e.offsetY / canvas.clientHeight }; };

  // The host's state is what counts. The guest gets to see it, and only its own player goes ahead of it.
  const state: State = { players: room.seats.map((s, i) => ({ id: s.id, x: 0.3 + i * 0.4, y: 0.5 })) };
  const match = new Match<State, Goal>(room, {
    read: () => goal,
    step: (inputs) => { for (const p of state.players) walk(p, inputs[p.id]); },
    save: () => state,
    check: (to) => (to && to.x >= 0 && to.x <= 1 && to.y >= 0 && to.y <= 1 ? { x: to.x, y: to.y } : null),
    glide: ['x', 'y'],
    own: { of: (s, me) => s.players.find((p) => p.id === me), move: walk },
  });

  const g = canvas.getContext('2d')!;
  const loop = new Loop((dt) => {
    loop.steps(dt, () => match.step());
    const w = (canvas.width = canvas.clientWidth), h = (canvas.height = canvas.clientHeight);
    for (const p of match.state(loop.between)?.players ?? []) {
      g.fillStyle = p.id ? '#ffd23d' : '#ff7aa8';
      g.beginPath(); g.arc(p.x * w, p.y * h, 18, 0, 7); g.fill();
      if (p.id === room.me) { g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke(); }
    }
  });
  loop.start();
}

try {
  const host = await Room.open(about);
  const guest = await Room.join(host.code, about);
  player(host, document.querySelector('#host')!);
  player(guest, document.querySelector('#guest')!);
} catch (e) {
  document.querySelector('#note')!.textContent = e instanceof LanError ? `LanError: ${e.why}` : String(e);
}
