import { type About, LanError, meetTabs, Room, Teams } from 'syndroo/lan';

// Five devices in one page; two of them are shown. In a game each player has one.
const about: About = { game: 'demo', version: 1, seats: 5, meet: meetTabs() };
const names = ['Ann', 'Bo', 'Cleo', 'Dan', 'Eve'];

function show(room: Room, teams: Teams, box: HTMLElement) {
  const draw = () => {
    box.replaceChildren(...teams.all.map((ids, team) => {
      const b = document.createElement('button');
      b.className = team === teams.mine ? 'team mine' : 'team';
      b.textContent = `${ids.length} / ${teams.size[team]}`;
      b.onclick = () => teams.join(team);
      for (const id of ids) {
        const who = document.createElement(id === room.me ? 'b' : 'span');
        who.textContent = names[id];
        b.append(who);
      }
      return b;
    }));
  };
  teams.on('change', draw);
  draw();
}

try {
  const host = await Room.open(about);
  const rooms = [host];
  for (const name of names.slice(1)) rooms.push(await Room.join(host.code, { ...about, name }));

  const all = rooms.map((room) => new Teams(room, { teams: 2, size: 4 }));
  show(rooms[0], all[0], document.querySelector('#host')!);
  show(rooms[1], all[1], document.querySelector('#guest')!);

  // Only the host may do these.
  document.querySelector<HTMLButtonElement>('#mix')!.onclick = () => all[0].shuffle();
  document.querySelector<HTMLButtonElement>('#even')!.onclick = () => all[0].even();
} catch (e) {
  document.querySelector('#note')!.textContent = e instanceof LanError ? `LanError: ${e.why}` : String(e);
}
