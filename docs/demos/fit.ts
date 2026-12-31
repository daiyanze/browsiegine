import { Loop, Shell } from 'syndroo';

const $ = (id: string) => document.getElementById(id)!;
// The shell makes every panel with `data-fit` fit into the window. There is nothing else to call.
const shell = new Shell({ title: $('title'), paused: $('paused'), done: $('done') }, {});
$('start').onclick = () => shell.show('play');
$('on').onclick = () => shell.show('title');

for (const part of document.querySelectorAll('.part')) for (const button of part.querySelectorAll('button')) {
  button.addEventListener('click', () => { for (const b of part.querySelectorAll('[aria-pressed]')) b.setAttribute('aria-pressed', String(b === button)); });
}
new Loop((dt) => { shell.read(dt); if (shell.playing) shell.pause(); }).start();
