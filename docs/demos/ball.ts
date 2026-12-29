import { GroundView, Loop, fillWindow, foresee, newBall, stepBall, toss } from '@syndroo/engine';
import type { BallRules, Solid } from '@syndroo/engine';

const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;

// Metres and seconds. x to the right, y towards the camera, z up.
const RULES: BallRules = { r: 0.12, gravity: 9.8, bounce: 0.75, grip: 0.8, roll: 0.6, air: 0.01, curl: 0, calm: 0.5 };
const HOOP = { x: 0, y: -3, z: 2.6 };
const SOLIDS: Solid[] = [
  { id: 'rim', kind: 'ring', ...HOOP, r: 0.24, tube: 0.02, bounce: 0.5 },
  { id: 'board', kind: 'box', x0: -0.9, x1: 0.9, y0: -3.35, y1: -3.3, z0: 2.5, z1: 3.5, bounce: 0.6 },
];
const view = new GroundView();
const ball = newBall(0, 1, RULES.r);

function size(): void {
  fillWindow(canvas);
  view.size(canvas.width, canvas.height);
  view.look({ x: 0, y: 7, z: 4.2, tilt: 0.3, fov: Math.min(1.1, 0.62 * Math.max(1, (1.5 * canvas.height) / canvas.width)) });
}
addEventListener('resize', size);
size();

// A tap on the ground puts the ball there and throws it at the hoop.
canvas.addEventListener('pointerdown', (e) => {
  const k = canvas.width / innerWidth, at = view.back(e.clientX * k, e.clientY * k);
  if (at) shoot(Math.max(-5, Math.min(5, at.x)), Math.max(-2, Math.min(4, at.y)));
});
let path: { x: number; y: number; z: number }[] = [];
function shoot(x: number, y: number): void {
  Object.assign(ball, newBall(x, y, 1.6), toss({ x, y, z: 1.6 }, HOOP, 1.15, RULES));
  path = foresee(ball, RULES, SOLIDS, 1 / 60, 24, 4);
}
shoot(-2.5, 1.5);

let rest = 0;
const loop = new Loop((dt) => {
  loop.steps(dt, () => {
    stepBall(ball, RULES, SOLIDS, 1 / 60);
    if (++rest > 260) { rest = 0; shoot(Math.random() * 8 - 4, Math.random() * 4 - 1); }
  });
  g.fillStyle = '#8fa3d9';
  g.fillRect(0, 0, canvas.width, canvas.height);
  quad([[-7, -5, 0], [7, -5, 0], [7, 6, 0], [-7, 6, 0]], '#4c5f9e');
  quad([[-0.05, -3.4, 0], [0.05, -3.4, 0], [0.05, -3.4, 2.6], [-0.05, -3.4, 2.6]], '#131a33');
  quad([[-0.9, -3.3, 2.5], [0.9, -3.3, 2.5], [0.9, -3.3, 3.5], [-0.9, -3.3, 3.5]], '#f7f9ff');
  for (const p of path) dot(p.x, p.y, p.z, 0.03, '#fff');
  dot(ball.x, ball.y, 0, RULES.r, '#131a3355', true);
  if (ball.y < HOOP.y) dot(ball.x, ball.y, ball.z, RULES.r, '#ffd23d');
  const rim = view.at(HOOP.x, HOOP.y, HOOP.z);
  g.strokeStyle = '#ff7aa8';
  g.lineWidth = 0.05 * rim.k;
  g.beginPath();
  g.ellipse(rim.x, rim.y, 0.24 * rim.k, 0.08 * rim.k, 0, 0, Math.PI * 2);
  g.stroke();
  if (ball.y >= HOOP.y) dot(ball.x, ball.y, ball.z, RULES.r, '#ffd23d');
});

function dot(x: number, y: number, z: number, r: number, color: string, lies = false): void {
  const s = view.at(x, y, z);
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(s.x, s.y, r * s.k, r * s.k * (lies ? view.flat(s) : 1), 0, 0, Math.PI * 2);
  g.fill();
}
function quad(corners: [number, number, number][], color: string): void {
  g.fillStyle = color;
  g.beginPath();
  for (const c of corners) { const s = view.at(...c); g.lineTo(s.x, s.y); }
  g.fill();
}
loop.start();
