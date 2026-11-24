async (page) => {
  const OUT = 'D:/Thesis-project/gee-globe/demo-video';
  const URL = 'http://localhost:3100/';          // local production build of the current code
  const browser = page.context().browser();

  // NASA GIBS images are not cacheable (no-store), so a cold run stalls whenever a frame arrives late.
  // Pass 1 (not recorded) fetches every frame the demo needs; pass 2 (recorded) gets them instantly from memory.
  const cache = new Map();
  const serve = (c) => c.route(/gibs\.earthdata\.nasa\.gov\/wms\//, async (route) => {
    const u = route.request().url();
    let hit = cache.get(u);
    if (!hit) { const r = await route.fetch(); hit = { status: r.status(), headers: r.headers(), body: await r.body() }; cache.set(u, hit); }
    await route.fulfill({ status: hit.status, headers: { ...hit.headers, 'cache-control': 'max-age=60' }, body: hit.body });
  });

  const scenes = async (p, fast) => {
    const wait = ms => p.waitForTimeout(fast ? Math.round(ms * 0.35) : ms);
    const cap = (t, s) => p.evaluate(([t, s]) => window.__cap(t, s), [t, s]);
    const setRange = (sel, v) => p.$eval(sel, (el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, String(v));
    // Real-time cursor movement (a burst of mouse events would make the dot teleport and the globe jump)
    let mx = 640, my = 360;
    const ease = t => (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
    const glide = async (x, y, ms = 420) => {
      const x0 = mx, y0 = my;
      if (fast) { await p.mouse.move(x, y); mx = x; my = y; return; }
      const t0 = Date.now();
      for (;;) {
        const t = Math.min(1, (Date.now() - t0) / ms), e = ease(t);
        await p.mouse.move(x0 + (x - x0) * e, y0 + (y - y0) * e);
        if (t >= 1) break;
      }
      mx = x; my = y;
    };
    const centre = async (sel) => { const b = await p.locator(sel).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    const park = () => glide(1244, 645, 300);   // between the zoom buttons: not over the globe, so no stray tooltip
    const ui = async (sel) => { const [x, y] = await centre(sel); await glide(x, y); await wait(150); await p.mouse.click(x, y); await park(); };
    const menu = () => ui('.tg-menu-head');
    // Clicks inside the menu keep it open; a real click on the Play button (outside it) would collapse it, so a
    // button can also be pressed from the keyboard.
    const key = async (sel) => { await p.locator(sel).first().focus(); await p.keyboard.press('Enter'); };
    const inMenu = async (sel) => { const [x, y] = await centre(sel); await glide(x, y); await wait(150); await p.mouse.click(x, y); };
    const drag = async (x1, y1, x2, y2, ms = 800) => {
      await glide(x1, y1, 400); await p.mouse.down();
      await glide(x2, y2, ms); await p.mouse.up();
    };
    const zoomIn = async (notches) => { for (let i = 0; i < notches; i++) { await p.mouse.wheel(0, -300); await p.waitForTimeout(fast ? 60 : 130); } };
    const ring = async (sel) => { const b = await p.locator(sel).first().boundingBox(); await p.evaluate(([x, y, w, h]) => window.__ring(x, y, w, h), [b.x, b.y, b.width, b.height]); };
    const unring = () => p.evaluate(() => window.__ring(null));
    // Play exactly n frames (the same frames in both passes, whatever the speed), then pause.
    const playN = async (n, fps, viaKey) => {
      await setRange('input[aria-label="Speed"]', fast ? 10 : fps);
      const s0 = await p.evaluate(() => window.__steps.length);
      if (viaKey) await key('.tg-btn'); else await ui('.tg-btn');
      await p.waitForFunction(([s0, n]) => window.__steps.length >= s0 + n, [s0, n], { timeout: 90000, polling: 50 });
      await key('.tg-btn');
    };
    const pick = (label, i = 0) => p.selectOption(`.tg-menu select >> nth=${i}`, { label });

    // ---- title card while the app loads (unchanged)
    await p.goto(URL);
    await p.waitForSelector('[data-testid=legend]', { timeout: 45000 });
    await wait(3500);
    await p.evaluate(() => window.__cover(null));
    await p.evaluate(() => document.querySelector('.snack button')?.click());   // DOM click: a real click outside the menu would collapse it
    await wait(900);

    // ---- 1. ten datasets, each with its own description
    await cap('Pick one of ten datasets, from sea level and sea ice to NDVI vegetation', 'each one explains what it shows and how to read it');
    await wait(1200);
    await pick('4. Sea level anomaly');
    await wait(1800);
    await pick('3. Sea ice concentration');
    await wait(2300);                                    // the globe tilts to the pole
    await pick('9. Vegetation greenness (NDVI)');
    await wait(1800);
    await pick('2. Sea surface temperature');
    await wait(1200);
    await menu();
    await wait(500);

    // ---- 2. play
    await cap('Press play to inspect 20+ years of data');
    await playN(30, 5);
    await wait(300);

    // ---- 3. hover to read values, flag to graph them
    await cap('Hover to read the values, click to drop a flag and graph how they change over time', 'the Read values button switches this on and off');
    for (const [x, y] of [[540, 330], [470, 420], [560, 500], [500, 470]]) { await glide(x, y, 550); await wait(250); }
    const [rx, ry] = await centre('.tg-read');
    await glide(rx, ry, 700);
    await ring('.tg-read');
    await wait(2000);
    await unring();
    await glide(500, 470, 700);
    await wait(200);
    await p.mouse.click(500, 470);
    await park();
    await wait(900);
    await playN(14, 5);
    await wait(900);

    // ---- 4. weekly, monthly, yearly: the same spot at three densities
    await cap('Zoom in on time: weekly, monthly or yearly', 'from seasonal cycles to long-term change');
    await menu();
    await wait(300);
    await inMenu('.tg-seg button:has-text("Weekly")');
    await wait(300);
    await playN(24, 8, true);
    await wait(500);
    await inMenu('.tg-seg button:has-text("Monthly")');
    await wait(300);
    await playN(24, 8, true);
    await wait(500);
    await inMenu('.tg-seg button:has-text("Yearly")');
    await wait(300);
    await playN(20, 8, true);
    await wait(700);

    // ---- 5. colour palettes
    await cap('Pick the color palette that suits you best', 'and helps you understand the phenomenon better');
    await p.locator('.tg-menu select >> nth=1').scrollIntoViewIfNeeded();
    await wait(500);
    const [cx, cy] = await centre('.tg-menu select >> nth=1');
    await glide(cx, cy, 650);
    await ring('.tg-menu select >> nth=1');
    await wait(900);
    for (const lbl of ['Viridis', 'Blue to red', 'Grayscale', 'Original (NASA)']) { await pick(lbl, 1); await wait(1100); }
    await unring();

    // ---- 6. zoom in and explore: sea level, yearly, the Netherlands
    await cap('Zoom in and explore the globe', 'sea level anomaly, yearly, up close at the Netherlands');
    await key('.tg-read'); await key('.tg-read');        // clear the old flag
    await pick('4. Sea level anomaly');
    await wait(900);
    await inMenu('.tg-seg button:has-text("Yearly")');
    await wait(600);
    await pick('Viridis', 1);
    await wait(1200);
    await menu();
    await wait(500);
    await drag(651, 226, 640, 355);
    await wait(600);
    await glide(640, 355, 300);
    await zoomIn(10);
    await wait(1200);
    await drag(640, 300, 632, 425, 700);
    await wait(500);
    await drag(640, 300, 640, 395, 600);
    await park();
    await wait(2200);                                    // the sharper image fades in
    await p.evaluate(() => window.__nl(663, 388));       // where the Netherlands is (measured with calibrate.js)
    await wait(900);
    await glide(610, 300, 700);
    await wait(200);
    await p.mouse.click(610, 300);                       // a flag in the North Sea
    await park();
    await wait(1500);

    // ---- 7. trends in your neighborhood
    await p.evaluate(() => window.__nl(null));
    await cap('See the changes and trends in your "neighborhood"', 'the dashed line shows the overall trend');
    await p.$eval('input[aria-label="Frame"]', el => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '0'); el.dispatchEvent(new Event('input', { bubbles: true })); });
    await playN(26, 4);                                  // 1992 to 2018
    await wait(300);
    await ring('.tg-chart');
    await wait(3400);                                    // hold on the graph
    await unring();

    // ---- end card (unchanged)
    await cap('');
    await p.evaluate(() => window.__cover('Open source<small>NASA GIBS · CesiumJS · Next.js · React<br><br><b style="color:#fff">climate-change-indicators.vercel.app</b></small>'));
    await wait(4000);
  };

  const overlays = () => {
    const init = () => {
      const css = document.createElement('style');
      css.textContent = `
        #cover{position:fixed;inset:0;z-index:2147483646;background:#0b0f19;color:#fff;display:flex;flex-direction:column;
          align-items:center;justify-content:center;gap:18px;font:600 54px/1.15 Roboto,system-ui,sans-serif;text-align:center;transition:opacity .6s}
        #cover small{font:400 26px/1.5 Roboto,system-ui,sans-serif;color:#9fb4d4;max-width:900px}
        #cap{position:fixed;z-index:2147483645;top:24px;left:420px;right:24px;text-align:center;pointer-events:none;
          font:600 28px/1.25 Roboto,system-ui,sans-serif;color:#fff;transition:opacity .4s;opacity:0}
        #cap span{display:inline-block;text-wrap:balance;background:rgba(11,15,25,.86);padding:10px 20px;border-radius:12px}
        #cap small{display:block;margin-top:6px;font:400 20px/1.3 Roboto,system-ui,sans-serif;color:#cfe0ff}
        #dot{position:fixed;z-index:2147483647;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;
          background:rgba(255,214,10,.9);border:2px solid #fff;pointer-events:none;transition:scale .15s}
        #dot.down{scale:.6}
        #nl{position:fixed;z-index:2147483644;width:64px;height:64px;margin:-32px 0 0 -32px;border:3px solid #fff;border-radius:50%;
          box-shadow:0 0 0 3px rgba(0,0,0,.35);pointer-events:none;opacity:0;transition:opacity .5s}
        #nl b{position:absolute;top:70px;left:50%;transform:translateX(-50%);white-space:nowrap;font:600 22px/1 Roboto,system-ui,sans-serif;
          color:#fff;background:rgba(11,15,25,.85);padding:6px 12px;border-radius:8px}
        #ring{position:fixed;z-index:2147483643;pointer-events:none;border:3px solid #ffd60a;border-radius:12px;opacity:0;transition:opacity .3s;
          box-shadow:0 0 0 4px rgba(255,214,10,.3);animation:ringpulse 1s ease-in-out infinite}
        @keyframes ringpulse{50%{box-shadow:0 0 0 10px rgba(255,214,10,.12)}}`;
      const html = document.documentElement;
      html.append(css);
      const cover = document.createElement('div'); cover.id = 'cover';
      cover.innerHTML = 'Climate Change Indicators<small>Ten NASA satellite datasets on one interactive globe</small>';
      const cap = document.createElement('div'); cap.id = 'cap';
      const dot = document.createElement('div'); dot.id = 'dot'; dot.style.transform = 'translate(-100px,-100px)';
      const nl = document.createElement('div'); nl.id = 'nl'; nl.innerHTML = '<b>The Netherlands</b>';
      const ring = document.createElement('div'); ring.id = 'ring';
      html.append(cover, cap, dot, nl, ring);
      window.__steps = []; let last = '';
      setInterval(() => { const el = document.querySelector('[data-testid=frame-date]'); const t = el && el.textContent; if (t && t !== last) { last = t; window.__steps.push(Math.round(performance.now())); } }, 25);
      window.__nl = (x, y) => { if (x === null) { nl.style.opacity = 0; return; } nl.style.left = x + 'px'; nl.style.top = y + 'px'; nl.style.opacity = 1; };
      window.__ring = (x, y, w, h) => { if (x === null) { ring.style.opacity = 0; return; } const m = 6; Object.assign(ring.style, { left: x - m + 'px', top: y - m + 'px', width: w + 2 * m + 'px', height: h + 2 * m + 'px', opacity: 1 }); };
      addEventListener('mousemove', e => { dot.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; }, true);
      addEventListener('mousedown', () => dot.classList.add('down'), true);
      addEventListener('mouseup', () => dot.classList.remove('down'), true);
      window.__cap = (t, s) => { cap.style.opacity = t ? 1 : 0; if (t) cap.innerHTML = `<span>${t}${s ? `<small>${s}</small>` : ''}</span>`; };
      window.__cover = (h) => {
        if (h === null) { cover.style.opacity = 0; setTimeout(() => { cover.style.display = 'none'; }, 700); }
        else { dot.style.display = 'none'; ring.style.display = 'none'; cover.innerHTML = h; cover.style.display = 'flex'; requestAnimationFrame(() => { cover.style.opacity = 1; }); }
      };
    };
    if (document.documentElement) init(); else document.addEventListener('DOMContentLoaded', init);
  };

  // ---- pass 1: warm up (no recording)
  const c1 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await serve(c1);
  const p1 = await c1.newPage();
  await p1.addInitScript(overlays);
  await scenes(p1, true);
  await c1.close();

  // ---- pass 2: the recording
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: OUT + '/raw', size: { width: 1280, height: 720 } },
  });
  await serve(ctx);
  const p = await ctx.newPage();
  await p.addInitScript(overlays);
  await scenes(p, false);
  const flag = await p.locator('.tg-flagtip').innerText().catch(() => null);
  const st = await p.evaluate(() => window.__steps);
  const gaps = st.slice(1).map((t, i) => t - st[i]).filter(g => g < 1500);
  const med = gaps.slice().sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
  const smooth = { steps: gaps.length, medianMs: med, over1_5x: gaps.filter(g => g > 1.5 * med).length, worstMs: Math.max(...gaps) };
  const video = p.video();
  await ctx.close();
  await video.saveAs(OUT + '/climate-change-indicators-demo.webm');
  return { saved: OUT + '/climate-change-indicators-demo.webm', flag, cached: cache.size, smooth };
}
