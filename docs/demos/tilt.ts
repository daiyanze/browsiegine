import { Keys, Loop, Motion, Rng, SenseError, clamp, fillWindow } from 'syndroo';

const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
let k = fillWindow(canvas);
addEventListener('resize', () => { k = fillWindow(canvas); });

const ask = document.querySelector<HTMLButtonElement>('#ask')!;
const motion = new Motion();
const keys = new Keys({ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down' }, () => true);
ask.onclick = async () => {
  try {
    await motion.open();                   // an iPhone asks the player here
    ask.hidden = true;
  } catch (e) {
    if (e instanceof SenseError) ask.textContent = ask.dataset[e.why] ?? ask.dataset.no!;
  }
};

const rng = new Rng(7);
const place = () => ({ x: rng.range(0.1, 0.9), y: rng.range(0.15, 0.85) });
const ball = { x: innerWidth / 2, y: innerHeight / 2, vx: 0, vy: 0, hue: 45 };
let star = place();
let got = 0;

const loop = new Loop((dt) => {
  // Shaking is told once, so it is read for every picture and not in the steps.
  if (motion.shaken()) ball.hue = (ball.hue + 70) % 360;
  loop.steps(dt, () => {
    // Tilt is a stick, like that of a gamepad. The keys are for a computer.
    ball.vx = (ball.vx + (motion.tilt.x || keys.axis('left', 'right')) * 0.35) * 0.98;
    ball.vy = (ball.vy + (motion.tilt.y || keys.axis('up', 'down')) * 0.35) * 0.98;
    keys.flush();
    ball.x += ball.vx;
    ball.y += ball.vy;
    if (ball.x !== clamp(ball.x, 20, innerWidth - 20)) { ball.x = clamp(ball.x, 20, innerWidth - 20); ball.vx *= -0.5; }
    if (ball.y !== clamp(ball.y, 20, innerHeight - 20)) { ball.y = clamp(ball.y, 20, innerHeight - 20); ball.vy *= -0.5; }
    if (Math.hypot(ball.x - star.x * innerWidth, ball.y - star.y * innerHeight) < 36) { got++; star = place(); }
  });
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#131a33';
  g.fillRect(0, 0, innerWidth, innerHeight);
  g.font = '600 32px system-ui';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffd23d';
  g.fillText('★', star.x * innerWidth, star.y * innerHeight);
  g.fillStyle = '#fff';
  g.fillText(String(got), innerWidth / 2, 28);
  g.fillStyle = `hsl(${ball.hue} 90% 70%)`;
  g.beginPath();
  g.arc(ball.x, ball.y, 20, 0, 7);
  g.fill();
});
loop.start();
