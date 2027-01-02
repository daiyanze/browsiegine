import { Loop, Pager, Shell } from 'syndroo';

const $ = (id: string) => document.getElementById(id)!;
const zh = document.documentElement.lang.startsWith('zh');
const WORLDS = zh ? ['草地', '海边', '雪山', '月球'] : ['Meadow', 'Beach', 'Mountain', 'Moon'];
const COLOURS = ['#7ce0b8', '#ffd23d', '#9fd0ff', '#d6c7ff'];

// Every child of the box is a page. What is on it are ordinary buttons.
WORLDS.forEach((name, w) => {
  const page = document.createElement('div'), head = document.createElement('h2');
  page.style.setProperty('--c', COLOURS[w]);
  head.textContent = name;
  page.append(head);
  for (let n = 1; n <= 6; n++) {
    const b = document.createElement('button');
    b.textContent = `${w * 6 + n}`;
    b.onclick = () => { $('said').textContent = zh ? `选了第 ${b.textContent} 关` : `Level ${b.textContent} chosen`; };
    page.append(b);
  }
  $('worlds').append(page);
  $('dots').append(document.createElement('i'));
});

const shell = new Shell({ title: $('title'), paused: $('paused'), done: $('done') }, {});
const pager = new Pager($('worlds'), { controls: shell.controls, turn: dots });
function dots(): void { [...$('dots').children].forEach((e, i) => e.classList.toggle('on', i === pager.page)); }
dots();
shell.controls.caps();
new Loop((dt) => shell.read(dt)).start();
