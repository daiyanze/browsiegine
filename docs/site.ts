// The little that every page of the docs does by itself.
declare const copy: [string, string];

const menu = document.querySelector<HTMLDetailsElement>('nav > details')!;
const narrow = matchMedia('(max-width: 900px)');
const fold = () => { menu.open = !narrow.matches; };
narrow.addEventListener('change', fold);
fold();

// Light or dark: as the system has it, until somebody presses the button. Pressing it back to what the system has follows the system again.
const dark = document.querySelector<HTMLButtonElement>('#dark')!, root = document.documentElement;
const system = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : system.matches);
const show = () => { dark.setAttribute('aria-pressed', String(isDark())); };
dark.onclick = () => {
  const want = !isDark();
  if (want === system.matches) delete root.dataset.theme; else root.dataset.theme = want ? 'dark' : 'light';
  try {
    if (root.dataset.theme) localStorage.setItem('syndroo-theme', root.dataset.theme); else localStorage.removeItem('syndroo-theme');
  } catch { /* Then it lasts for this page only. */ }
  show();
};
system.addEventListener('change', show);
show();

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
