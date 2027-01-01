// One of everything the solid part can draw, for `solid.mjs` to draw with WebGL and with WebGPU.
import { Atlas, Balls, Blocks, Cards, Reliefs, Shapes, Sheet, Stage } from 'syndroo/solid';
import { openWebGPU } from 'syndroo/solid/webgpu';

const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); return c; };
const checks = (w: number, h: number, size: number, a: string, b: string): HTMLCanvasElement => paint(w, h, (g) => { for (let y = 0; y < h; y += size) for (let x = 0; x < w; x += size) { g.fillStyle = (x + y) / size % 2 ? a : b; g.fillRect(x, y, size, size); } });

async function scene(how: 'webgl' | 'webgpu', crisp: boolean) {
  const canvas = document.body.appendChild(document.createElement('canvas'));
  const stage = how === 'webgpu' ? await openWebGPU(canvas, [30, 21], 1024) : new Stage(canvas, [30, 21], 1024);
  stage.resize(480, 320);
  stage.light({ sky: '#dfe7ff', ground: '#4c5f9e', soft: 1.6, sun: '#fff4d6', hard: 2.4, from: [-8, 16, 6], over: [0, 0], reach: 12 });
  const atlas = new Atlas(256, 256, crisp, 8);
  // Not the same upside down or in a mirror, with a see-through rim.
  const man = atlas.add(paint(16, 24, (g) => { g.fillStyle = '#e33'; g.fillRect(4, 0, 8, 8); g.fillStyle = '#36c'; g.fillRect(2, 8, 12, 16); g.fillStyle = '#fd3'; g.fillRect(10, 10, 4, 4); }));
  const ring = atlas.add(paint(32, 32, (g) => { g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.arc(16, 16, 11, 0, 7); g.stroke(); g.fillStyle = 'rgba(255,0,0,.5)'; g.fillRect(0, 0, 16, 16); }));
  const brick = atlas.add(checks(32, 32, 8, '#b65', '#754'));
  stage.ready(atlas);

  const ground = new Sheet(stage, checks(128, 128, 16, '#5b70b5', '#7386c4'), 20, 20, true, [10, 10]);
  ground.drape((x, z) => Math.sin(x) * 0.1 + Math.cos(z) * 0.1 - 0.2);
  const glass = new Sheet(stage, paint(64, 64, (g) => { g.fillStyle = 'rgba(0,255,120,.4)'; g.fillRect(8, 8, 48, 48); }), 4, 4, false);
  glass.at(-4, 0.3, 4);
  const town = new Shapes(stage, atlas);
  town.box(-3, 0, -3, 2, 3, 2, brick, brick, brick, brick, '#f7f9ff');
  town.box(3, 0, -4, 2, 2, 2, '#ff7aa8', '#ff7aa8', '#ff7aa8', '#ff7aa8', '#ff7aa8');
  // A model of every part, once as it is and once small, turned and in a mirror.
  const model = (): void => {
    town.tube([0, 0, 0], [0, 2.4, 0], 0.5, brick, { tip: 0.3, end: '#ffd23d' }); town.tube([0, 2.4, 0], [0, 3.4, 0], 0.7, '#2f8f4e', { tip: 0, sides: 6 });
    town.tube([0.3, 1.2, 0], [1.8, 1.6, 0.6], 0.15, '#556'); town.block(0, 0.1, 0, 2, 0.2, 1.4, brick, { top: '#f7f9ff' }); town.slope([[-1, 0.2, 0.7], [1, 0.2, 0.7], [1, 1, -0.7], [-1, 1, -0.7]], brick);
  };
  town.group({ x: 0.4, z: -3.5 }, model); town.group({ x: 6.5, z: 0, yaw: 0.8, roll: 0.15, size: [-0.7, 0.7, 0.7] }, model);
  town.weld();
  const sign = new Shapes(stage, null, false, { lit: false, hazy: false });
  sign.box(-0.5, -0.5, -0.5, 1, 1, 1, '#0f8', '#0f8', '#0f8', '#0f8', '#0f8');
  sign.weld(); sign.at(5, 3, -2); sign.aim(0.5, 0.2);
  const bits = new Blocks(stage, 1500), smoke = new Blocks(stage, 50, false, 1, { fading: true, round: true }), mist = new Blocks(stage, 50, true, 0.7, { fading: true });
  const people = new Cards(stage, atlas, 40, 'stand', true), rings = new Cards(stage, atlas, 40, 'lie'), marks = new Cards(stage, atlas, 40, 'face', false, true, 0.6, { hazy: false });
  const guns = new Reliefs(stage, () => paint(12, 6, (g) => { g.fillStyle = '#111'; g.fillRect(0, 0, 12, 6); g.fillStyle = '#9ab'; g.fillRect(1, 1, 10, 2); g.fillStyle = '#a63'; g.fillRect(1, 3, 3, 2); }), 10);
  const balls = new Balls(stage, 0.6, [checks(128, 64, 16, '#fff', '#d22')]);

  /** The first pictures show few of each, so that what comes later has to grow. */
  const draw = (view: 'above' | 'eyes', many: number): void => {
    bits.begin(); smoke.begin(); mist.begin(); people.begin(); rings.begin(); marks.begin(); guns.begin();
    for (let i = 0; i < many * 100; i++) bits.put(-8 + (i % 40) * 0.4, 0.3, 6 + Math.floor(i / 40) * 0.3, 0.2, 0.2 + (i % 3) * 0.2, 0.2, i % 2 ? '#ffd23d' : '#fff', i);
    bits.frame(0, 1, 2, 0.6, 0.2, 0.1); bits.put(0, 0, 0, 1, 0.4, 2, '#28c');
    for (let i = 0; i < many; i++) {
      smoke.put(-1 + i * 0.5, 1.5, 0, 1, 1, 1, '#fff', 0, 0.2 + i * 0.06);
      mist.put(-6, 0.5 + i * 0.2, 1, 1, 0.2, 1, '#f80', 0, 1 - i * 0.08);
      people.put({ x: -5 + i, y: 0, z: 3, w: 1, h: 1.5, spot: man, flip: i % 2 > 0, turn: i * 0.1, flash: i % 3 ? 0 : 0.6, fade: i % 4 ? 1 : 0.5 });
      rings.put({ x: -5 + i, y: 0.15, z: 3, w: 1.4, h: 1.4, spot: ring, fade: 1 - i * 0.07 });
      marks.put({ x: -5 + i, y: 2.4, z: 3, w: 0.5, h: 0.5, spot: ring, fade: 0.8 });
    }
    guns.put('gun', 1, 1.2, 4, 0.12, 0.4, 0.2);
    guns.hold(view === 'eyes' ? 'gun' : null); guns.sway(0.12, -0.12, 0.4); guns.fire('#fd8');
    balls.at(0, 3, 0.6, 1); balls.roll(0, 1, 2, 0, 0.1 * many); balls.lay(0, 0.4, 0.3);
    bits.end(); smoke.end(); mist.end(); people.end(); rings.end(); marks.end(); guns.end();
    stage.air('#8fa3d9', view === 'eyes' ? ['#c9b18f', 6, 24] : undefined);
    if (view === 'eyes') stage.look({ x: 0, y: 2, z: 9, yaw: 0.05, pitch: -0.12, fov: 70 }); else stage.lookDown({ x: 0, z: 1, tall: 7 });
    stage.render();
  };
  return { stage, canvas, draw, repaint: () => glass.changed(), change: () => { town.clear(); town.box(-1, 0, -3, 2, 5, 1, brick, brick, brick, brick, '#f7f9ff'); town.weld(); mist.veil(0.3); } };
}
const frame = (): Promise<unknown> => new Promise(requestAnimationFrame);
Object.assign(window, {
  /** Its pictures one after the other, and what the last of them cost. */
  async shoot(how: 'webgl' | 'webgpu', crisp: boolean) {
    const s = await scene(how, crisp), shots: string[] = [];
    // Read in the same turn in which it is drawn, before the browser takes it away.
    const shot = (view: 'above' | 'eyes', many: number): void => { s.draw(view, many); shots.push(s.canvas.toDataURL()); };
    await frame(); s.draw('above', 1);
    for (const view of ['above', 'eyes'] as const) { await frame(); shot(view, 10); }
    s.change(); await frame(); shot('above', 10);
    const { cost, api } = s.stage, at = [s.stage.under(100, 200), s.stage.spot(1, 0, 2), s.stage.toward(1, 0, 2)];
    s.canvas.remove();
    return { shots, cost, api, at };
  },
  /** A few cards, each an object of its own or one written over for all of them, and how many calls they take. */
  async few(how: 'webgl' | 'webgpu', own: boolean) {
    const canvas = document.body.appendChild(document.createElement('canvas')), stage = how === 'webgpu' ? await openWebGPU(canvas, [30, 21], 0) : new Stage(canvas, [30, 21], 0);
    stage.resize(480, 320);
    const atlas = new Atlas(128, 128, true, 8), spot = atlas.add(checks(16, 16, 4, '#e33', 'rgba(60,120,255,.5)')), cards = new Cards(stage, atlas, 9, 'face'), one = { x: 0, y: 1, z: 0, w: 2, h: 2, spot, fade: 1 };
    await frame();
    // More than there is room for, the nearest first, so that they have to be sorted.
    for (let round = 0; round < 2; round++) {
      cards.begin();
      for (let i = 0; i < 12; i++) { one.x = i * 0.7 - 3; one.z = 3 - i * 0.5; one.fade = 1 - i * 0.05; cards.put(own ? { ...one } : one); }
      cards.end();
      stage.lookDown({ x: 0, z: 1, tall: 5 });
      stage.render();
    }
    const shot = canvas.toDataURL(), { calls } = stage.cost;
    canvas.remove();
    return { shot, calls };
  },
  /** What the graphics card is told, in order, for a picture in which shadows and a painted sheet are new, and how many programs it makes for what was hidden until then. */
  async order(warm: boolean) {
    const told: string[] = [], P = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    let into: unknown = null;
    for (const [name, what] of [['clear', 'clear'], ['drawArrays', 'draw'], ['drawArraysInstanced', 'draw'], ['drawElements', 'draw'], ['drawElementsInstanced', 'draw'], ['texImage2D', 'picture'], ['texSubImage2D', 'picture'], ['linkProgram', 'program'], ['bindFramebuffer', '']]) {
      const was = P[name];
      P[name] = function (this: unknown, ...a: unknown[]) { if (what) told.push(`${what}${into && what !== 'picture' && what !== 'program' ? ' shadow' : ''}`); else into = a[1]; return was.apply(this, a); };
    }
    const s = await scene('webgl', true);
    if (warm) s.stage.warm(); else s.draw('above', 0);
    told.length = 0;
    s.draw('eyes', 10);
    const late = told.filter((t) => t === 'program').length;
    s.repaint(); s.change();
    told.length = 0;
    s.draw('above', 10);
    s.canvas.remove();
    return { told: told.filter((t, i) => t !== told[i - 1]), late };
  },
  /** Many alike, each made by itself: drawn at once, or one by one. They come, move, hide, change and go, and there is a picture of each. */
  async alike(how: 'webgl' | 'webgpu', single: boolean) {
    const canvas = document.body.appendChild(document.createElement('canvas')), stage = how === 'webgpu' ? await openWebGPU(canvas, [30, 21], 1024) : new Stage(canvas, [30, 21], 1024);
    stage.resize(480, 320);
    stage.light({ sky: '#dfe7ff', ground: '#4c5f9e', soft: 1.6, sun: '#fff4d6', hard: 2.4, from: [-8, 16, 6], over: [0, 0], reach: 12 });
    stage.lookDown({ x: 0, z: 0, tall: 9 });
    const floor = new Shapes(stage, null); floor.box(-9, -0.2, -6, 18, 0.2, 12, '#7386c4', '#7386c4', '#7386c4', '#7386c4', '#7386c4'); floor.weld();
    const shape = (s: Shapes, color: string): void => { s.clear(); s.block(0, 0.5, 0, 0.8, 1, 0.5, color, { top: '#fff' }); s.tube([0, 1, 0], [0.3, 1.6, 0], 0.15, '#222'); s.weld(); };
    const make = (i: number, color = '#e64'): Shapes => { const s = new Shapes(stage, null); if (single) s.glow('#000', 1); shape(s, color); s.at(-6 + (i % 10) * 1.3, 0, -3 + Math.floor(i / 10) * 1.6); s.aim(i * 0.4, i % 3 ? 0 : 0.3); return s; };
    const shots: string[] = [], calls: number[] = [];
    const shot = async (): Promise<void> => { await frame(); stage.render(); shots.push(canvas.toDataURL()); calls.push(stage.cost.calls); };
    const all = [0, 1, 2].map((i) => make(i)); await shot();
    for (let i = 3; i < 24; i++) all.push(make(i)); await shot();
    // Different ones that are as large, and more than there was room for.
    for (let i = 24; i < 44; i++) all.push(make(i, i % 2 ? '#4b6' : '#e64')); await shot();
    all[4].at(0, 1.5, 3, 1.6); all[5].stretch(2.5); all[6].visible = false; all[7].aim(2, 0.5); await shot();
    all[6].visible = true; shape(all[8], '#36c'); all[9].dispose(); all[10].glow('#f0f', 0.4); await shot();
    // Amid them: most are not in view, and some of those throw shadows into it.
    for (const yaw of [0, 1.7, 3.5]) { stage.look({ x: 0, y: 1.5, z: 0, yaw, pitch: -0.5, fov: 60 }); await shot(); }
    // Away from all.
    stage.look({ x: 0, y: 1.5, z: 30, yaw: Math.PI, pitch: 0, fov: 60 }); await shot();
    stage.lookDown({ x: 0, z: 0, tall: 9 });
    for (const s of all.splice(12)) s.dispose(); await shot();
    for (const s of all) if (s !== all[9]) s.dispose(); await shot();
    canvas.remove();
    return { shots, calls };
  },
  /** Where something is for somebody who looks north: ahead, farther than can be seen, to the sides behind, right behind, below behind, and beside. Then from above. */
  toward() {
    const canvas = document.createElement('canvas'), stage = new Stage(canvas);
    stage.resize(400, 200); stage.look({ x: 0, y: 2, z: 0, yaw: 0, pitch: 0, fov: 60 });
    const eyes = [[1, 2, -5], [9000, 2, -9000], [3, 2, 5], [-3, 2, 5], [0, 2, 5], [0, 0, 5], [5, 2, 0]].map(([x, y, z]) => stage.toward(x, y, z)), spot = stage.spot(1, 2, -5);
    stage.lookDown({ x: 0, z: 0, tall: 5 });
    return { eyes, spot, above: [stage.toward(0, 0, 0), stage.toward(0, 0, 500)] };
  },
  async without() {
    const canvas = document.createElement('canvas');
    let said = '';
    try { await openWebGPU(canvas); } catch (e) { said = String(e); }
    return [said, new Stage(canvas).api];
  },
});
