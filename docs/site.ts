// The little that every page of the docs does by itself.
declare const copy: [string, string];

const menu = document.querySelector<HTMLDetailsElement>('nav > details')!;
const narrow = matchMedia('(max-width: 900px)');
const fold = () => { menu.open = !narrow.matches; };
narrow.addEventListener('change', fold);
fold();

for (const pre of document.querySelectorAll('pre')) {
  const b = document.createElement('button'), box = document.createElement('div');
  b.className = 'copy';
  b.textContent = copy[0];
  b.onclick = async () => {
    try { await navigator.clipboard.writeText(pre.textContent ?? ''); } catch { return; }
    b.textContent = copy[1];
    setTimeout(() => { b.textContent = copy[0]; }, 1500);
  };
  box.className = 'code';
  pre.replaceWith(box);
  box.append(pre, b);
}
export {};
