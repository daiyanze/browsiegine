// Only part of `npm run dev`: opens the page again when the code has changed.
new EventSource('/esbuild').addEventListener('change', () => location.reload());
