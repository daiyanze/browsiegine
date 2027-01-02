import { type About, aroundTabs, Beacon, LanError, meetTabs, Nearby, Room } from 'syndroo/lan';

// All in one page. In a game each player has a device, and the program around the page brings the `Around`.
const about: About = { game: 'demo', version: 1, seats: 3, meet: meetTabs(), handover: true };
const names = ['Ann', 'Bo', 'Cleo', 'Dan', 'Eve'];
const q = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

// Somebody who looks.
const nearby = new Nearby(aroundTabs(), about);
nearby.on('change', (rooms) => {
  q('#none').hidden = rooms.length > 0;
  q('#list').replaceChildren(...rooms.map((r) => {
    const li = document.createElement('li');
    li.className = r.no && 'no';
    li.textContent = `${r.name} ${r.people}/${r.seats}, ${q('#list').dataset[r.no || 'in']}`;
    return li;
  }));
});

// Those who are in the room. Each of them has a `Beacon`, and only that of the host says anything.
let rooms: Room[] = [], count = 0;
const host = () => rooms.find((r) => r.host);
async function enter(code = '') {
  const mine = { ...about, name: names[count++ % names.length] };
  const room = code ? await Room.join(code, mine) : await Room.open(mine);
  rooms.push(room);
  new Beacon(room, aroundTabs());
  for (const what of ['seats', 'host', 'door'] as const) room.on(what, draw);
  draw();
}
function draw() {
  const h = host(), full = (h?.seats.length ?? 0) >= 3;
  q('#room').textContent = rooms.length ? h?.seats.map((s) => s.name).join(', ') ?? '…' : q('#room').dataset.none!;
  q<HTMLButtonElement>('#lock').disabled = !h;
  q<HTMLButtonElement>('#more').disabled = !h || full || h.locked;
  q<HTMLButtonElement>('#next').disabled = !h;
  q<HTMLButtonElement>('#open').disabled = rooms.length > 0;
}
const on = (id: string, fn: () => unknown) => {
  q(id).onclick = async () => {
    try { await fn(); } catch (e) { if (!(e instanceof LanError)) throw e; }
    draw();
  };
};
on('#lock', () => host()?.lock(!host()!.locked));
on('#more', () => enter(host()!.code));
on('#next', () => { const h = host(); rooms = rooms.filter((r) => r !== h); h?.leave(); });
on('#open', () => enter());

await enter();
