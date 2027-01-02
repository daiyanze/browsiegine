import { Choice, Loop, Shell, Tabs } from 'syndroo';

const $ = (id: string) => document.getElementById(id)!;
const zh = document.documentElement.lang.startsWith('zh');
const LEVELS = zh ? ['简单', '普通', '困难'] : ['Easy', 'Normal', 'Hard'], MAPS = zh ? ['海边', '城市', '月球'] : ['Beach', 'City', 'Moon'];

const level = new Choice($('levels'), { of: LEVELS, row: true });
const map = new Choice($('maps'), { of: MAPS, row: true });
new Tabs($('tabs'));

const shell = new Shell({ title: $('title'), help: $('help'), paused: $('paused'), done: $('done') }, {});
const end = (text: string) => { $('end').textContent = text; shell.show('done'); };
$('start').onclick = () => end(`${level.value} · ${map.value}`);
$('rules').onclick = () => shell.show('help');
$('quit').onclick = () => end(zh ? '退出了' : 'You left');
new Loop((dt) => shell.read(dt)).start();

// For a test: what is wrong with this panel?
for (const t of shell.check({ bare: true })) console.warn(t.text);
