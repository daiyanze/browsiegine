# Teams

When several people are in one room, `Teams` keeps who plays with whom. Everybody changes teams with one press, unless the other one is full. The host can move people, make the teams even, shuffle them, or put all on one side against the computer. It only knows who is in which team; what the list looks like is up to the game.

::demo teams The host is on the left, a friend on the right. Press a team to go over to it; both always see the same list

## How to use it

As soon as there is a room, every device makes one. How many teams there are and how many fit in is up to the game, and it need not be two.

<!-- given: import type { Room } from 'syndroo/lan'; declare const room: Room, showTeams: (all: readonly (readonly number[])[], mine: number) => void, buttons: HTMLButtonElement[], mix: HTMLButtonElement; -->
```ts
import { Teams } from 'syndroo/lan';

const teams = new Teams(room, { teams: 2, size: 4 });      // two teams, 4 people in each at most

const draw = () => {
  showTeams(teams.all, teams.mine);                        // the seats in each team, and the own team, from 0
  buttons.forEach((b, team) => { b.disabled = teams.full(team) || team === teams.mine; });
  mix.hidden = teams.boss !== room.me;                     // only the host can shuffle
};
teams.on('change', draw);
draw();

buttons.forEach((b, team) => { b.onclick = () => teams.join(team); });
mix.onclick = () => teams.shuffle();
```

| Of the teams | What it does |
|---|---|
| `all`, `of(id)`, `mine` | The seats in each team; the team of one player; the own team. -1 is no place |
| `size`, `full(team)` | How many fit into each; whether this one is full |
| `join(team)` | Goes over to this team. Returns `false` when it is full or locked |
| `want(team)`, `waits(id)` | Also takes a full team: this player goes over when somebody leaves, or changes places with somebody there who wants to come over too. The own team means it waits no more; which team somebody waits for, -1 for none |
| `boss` | Who may do what follows: the seat of the host. On a [server](server.md), which has no host, the player in the lowest seat |
| `move(id, team)` | Puts somebody into another team |
| `swap(id, by)` | Two people from different teams change places, full or not |
| `even()`, `shuffle()` | Makes the teams as big as each other by moving as few as it takes; or by chance |
| `set({ teams, size, together })` | Another number or size of teams, or all on one side. Whoever still fits stays |
| `lock(on)` | Nobody changes teams. Whoever comes in later still gets a place |
| `on('change')` | The list is different |

- Whoever comes in gets a place in the smallest team, so a round can begin without anybody pressing anything.
- When `join` returns `true`, the host has only been asked. Of two who want the last place one gets it, so wait for `change` before you draw.
- The list stays when another one becomes the host and when somebody drops out and comes back.
- For teams of different sizes `size` is a list, such as `size: [1, 4]` for one against four.
- When all teams are full, wait with `want` until somebody over there wants to change too. The host can also let two people change places with `swap`.

## Beginning a round

At the beginning the host hands out the list, and the round keeps to it, whatever changes later.

<!-- given: import type { Room, Teams } from 'syndroo/lan'; declare const room: Room, teams: Teams, begin: (sides: readonly (readonly number[])[]) => void; -->
```ts
function start() {                              // the host has pressed start
  teams.lock();                                 // lock(false) when the round is over
  room.say({ begin: teams.all });
  begin(teams.all);
}
room.on('said', (from, data) => { if (from === room.lead && Array.isArray(data?.begin)) begin(data.begin); });
```

Whether the computer takes the empty places is up to the game as well.

## All against the computer

With `together: true` everybody is in team 0, and whoever has no place there goes to the next. Nobody can change teams then. `teams.set({ together: false })` goes back to teams, and everybody is where they were before.

## Only the own team hears you

[Talking](lan.md#talking) and writing both have channels. Change them along with the team.

<!-- given: import type { Chat, Teams, Voice } from 'syndroo/lan'; declare const teams: Teams, voice: Voice, chat: Chat; -->
```ts
teams.on('change', () => {
  voice.channel = chat.channel = teams.together ? 'all' : `team ${teams.mine}`;
});
```

Every device names its own channel, so a changed game can name that of the other team.

## On a server

The server makes one too, from `syndroo/server`, and decides who is where. Nothing is different for the players.

<!-- given: import type { ServerRoom } from 'syndroo/server'; declare const room: ServerRoom; -->
```ts
import { Teams } from 'syndroo/server';

const teams = new Teams(room, { teams: 2, size: 4 });
```

Tests with made up rooms and one on a server try other hosts, dropped lines and two who want one place, and the example was played in Chrome. Real phones and a real Wi-Fi have not been tried yet.
