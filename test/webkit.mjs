// Lets the other tests run in WebKit, the engine of Safari, though they ask for Chrome:
//   PLAYWRIGHT=$PWD/test/webkit.mjs PLAYWRIGHT_AT=<where playwright is>/index.mjs bun test/typing.mjs
// It is not Safari itself, see phone/run.mjs for that. Tests that need Chrome's made up microphone, camera,
// sensors or WebGPU cannot run in it, and neither can those that play together: other than in Safari, no
// connection ever comes about in it.
const { webkit } = await import(process.env.PLAYWRIGHT_AT);

/** Chrome's own way to touch with several fingers. Here a script makes the touches, so only what the engine does with them is tried. */
const touches = (page) => {
  let last = [];
  return {
    async send(what, { type, touchPoints }) {
      if (what !== 'Input.dispatchTouchEvent') throw new Error(`WebKit has no ${what}`);
      const now = touchPoints.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i }));
      // Without a point, all are lifted. With some, those are.
      const changed = type === 'touchEnd' ? (now.length ? now : last) : now.filter((p) => { const o = last.find((q) => q.id === p.id); return type === 'touchStart' ? !o : !o || o.x !== p.x || o.y !== p.y; });
      const left = type === 'touchEnd' ? last.filter((p) => !changed.some((q) => q.id === p.id)) : now;
      const free = await page.evaluate(([type, changed, left]) => {
        const held = (window.__held ??= new Map());
        for (const p of changed) if (type === 'touchstart') held.set(p.id, document.elementFromPoint(p.x, p.y) ?? document.body);
        // On a computer WebKit makes no real ones.
        const make = (p) => ({ identifier: p.id, target: held.get(p.id), clientX: p.x, clientY: p.y, pageX: p.x + scrollX, pageY: p.y + scrollY });
        const [c, l] = [changed.map(make), left.map(make)];
        let free = true;
        for (const target of new Set(c.map((t) => t.target))) free = target.dispatchEvent(Object.assign(new UIEvent(type, { bubbles: true, cancelable: true, composed: true }), { touches: l, changedTouches: c.filter((t) => t.target === target), targetTouches: l.filter((t) => t.target === target) })) && free;
        if (type === 'touchend') for (const p of changed) held.delete(p.id);
        return free;
      }, [type.toLowerCase(), changed, left]);
      last = left;
      return free;
    },
  };
};

/** Here a tap is only a click. A finger touches first, and there is no click when the page wants none. */
const tapping = (context) => {
  const open = context.newPage.bind(context);
  context.newPage = async () => {
    const page = await open(), click = page.touchscreen.tap.bind(page.touchscreen), finger = touches(page), send = (type, touchPoints) => finger.send('Input.dispatchTouchEvent', { type, touchPoints });
    page.touchscreen.tap = async (x, y) => { const [a, b] = [await send('touchStart', [{ x, y }]), await send('touchEnd', [])]; if (a && b) await click(x, y); };
    // Its own way waits for a touch that never comes.
    page.tap = async (what) => { const b = await page.locator(what).boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
    return page;
  };
  return context;
};

export const chromium = {
  async launch() {
    const browser = await webkit.launch(), begin = browser.newContext.bind(browser);
    console.log(`      WebKit ${browser.version()}`);
    browser.newContext = async (how) => { const context = await begin(how); context.newCDPSession = async (page) => touches(page); return how?.hasTouch ? tapping(context) : context; };
    return browser;
  },
};
