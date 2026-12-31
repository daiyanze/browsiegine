import { Loop, Settings, Shell, Synth, fillWindow } from 'syndroo';

const $ = (id: string) => document.getElementById(id)!;
const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
let k = fillWindow(canvas);
addEventListener('resize', () => { k = fillWindow(canvas); });

const WORDS = {
  en: { play: 'Play', settings: 'Settings', paused: 'Paused', on: 'Go on', sound: 'Sound', muted: 'Mute', rumble: 'Rumble', lang: 'Language', jump: 'Jump', reset: 'Reset', close: 'Done' },
  zh: { play: '开始', settings: '设置', paused: '暂停', on: '继续', sound: '音效', muted: '静音', rumble: '震动', lang: '语言', jump: '跳', reset: '恢复默认', close: '好了' },
};

const sound = new Synth({ jump: ['square', 220, 620, 0.16, 0.2] });
const settings = new Settings('syndroo-docs-settings', {
  sounds: [sound],
  langs: ['en', 'zh'],
  change: (what) => {
    if (what === 'lang') speak();
    if (what === 'sound') sound.play('jump');   // so that one hears how loud it is now
  },
});
const shell = new Shell({ title: $('title'), paused: $('paused'), done: $('done') }, { jump: { keys: ['Space'], pad: ['south'] } }, {
  save: 'syndroo-docs-settings-keys',
  front: () => settings.front,
  back: () => settings.close(),
});
settings.attach($('settings'), shell.controls);

function speak(): void {
  const t = WORDS[settings.lang];
  document.documentElement.lang = settings.lang;
  for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) el.textContent = t[el.dataset.t as 'play'];
}
speak();
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => sound.wake(), true);
for (const b of document.querySelectorAll<HTMLElement>('.gear')) b.onclick = () => settings.open();
$('start').onclick = () => shell.show('play');
$('on').onclick = () => shell.resume();
$('hold').onclick = () => shell.pause();

let y = 0, up = 0;
const loop = new Loop((dt) => {
  shell.read(dt);
  if (shell.going) loop.steps(dt, () => {
    if (shell.controls.hit('jump') && y === 0) { up = 11; sound.play('jump'); shell.controls.rumble(0.5, 0.08); }
    shell.controls.flush();
    y = Math.max(0, y + up);
    up = y ? up - 0.6 : 0;
  });
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, innerWidth, innerHeight);
  g.fillStyle = '#ffd23d';
  g.fillRect(innerWidth / 2 - 20, innerHeight * 0.75 - 40 - y, 40, 40);
  g.fillStyle = '#fff';
  g.fillRect(0, innerHeight * 0.75, innerWidth, 6);
});
loop.start();
