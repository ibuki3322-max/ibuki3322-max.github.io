/* Detail pages: the icon becomes a thick tile you can turn, and screenshots load sharp. */
(() => {
  for (const img of document.querySelectorAll('.screenshot-img')) {
    const small = img.src;
    if (!small.includes('/320x480bb')) continue;
    img.onerror = () => { img.onerror = null; img.src = small; };
    img.src = small.replace('/320x480bb', '/900x1300bb');
  }

  const icon = document.querySelector('.main-app-icon');
  if (!icon) return;
  const sharp = document.querySelector('meta[property="og:image"]')?.content;
  const still = matchMedia('(prefers-reduced-motion:reduce)');
  const make = (tag, css, z) => {
    const e = document.createElement(tag);
    e.className = css;
    e.setAttribute('aria-hidden', 'true');
    if (z !== undefined) e.style.setProperty('--z', `calc(var(--size) * ${z})`);
    return e;
  };
  const box = make('div', 'tile'), body = document.createElement('div'), LAYERS = 22, HALF = .13;
  box.removeAttribute('aria-hidden');
  icon.replaceWith(box);
  const back = make('img', 'back', -HALF);
  back.src = icon.src; back.alt = '';
  icon.style.setProperty('--z', `calc(var(--size) * ${HALF})`);
  body.append(back);
  for (let k = 1; k < LAYERS; k++) body.append(make('i', k === 1 || k === LAYERS - 1 ? 'lip' : '', HALF * (k / LAYERS * 2 - 1)));
  body.append(icon, make('i', 'shine', HALF + .002));
  box.append(make('i', 'ground'), body);
  if (sharp) {
    const big = new Image();
    big.onload = () => { icon.src = back.src = sharp; };
    big.src = sharp;
  }

  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  let y = still.matches ? -.42 : -.42 - TAU, x = .14, speed = 0, home = -.42, drag = null, aim = [0, 0], raf = 0, last = 0;
  const draw = () => { body.style.transform = `rotateX(${-x}rad) rotateY(${y}rad)`; };
  const wake = () => { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } };
  function tick(now) {
    const dt = last ? Math.min(.05, (now - last) / 1000) : 1 / 60;
    last = now;
    if (!drag) {
      if (Math.abs(speed) > .5) { y += speed * dt; speed *= Math.exp(-dt * 2.2); home = Math.round((y + .42) / TAU) * TAU - .42; }
      else { speed = 0; y += (home + aim[0] - y) * (1 - Math.exp(-dt * 4)); }
    }
    x += (.14 + aim[1] - x) * (1 - Math.exp(-dt * 5));
    draw();
    const done = !drag && !speed && Math.abs(home + aim[0] - y) < .002 && Math.abs(.14 + aim[1] - x) < .002;
    raf = done ? 0 : requestAnimationFrame(tick);
  }
  draw();
  if (!still.matches) {
    wake();
    addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || drag || scrollY > innerHeight) return;
      const r = box.getBoundingClientRect();
      aim = [clamp((e.clientX - r.left - r.width / 2) / innerWidth, -1, 1) * .8, clamp((r.top + r.height / 2 - e.clientY) / innerHeight, -1, 1) * .55];
      wake();
    });
  }
  box.addEventListener('pointerdown', e => { if (e.button) return; drag = {x:e.clientX, t:e.timeStamp}; speed = 0; box.setPointerCapture(e.pointerId); wake(); });
  box.addEventListener('pointermove', e => {
    if (!drag) return;
    const d = (e.clientX - drag.x) * .012, t = Math.max(1, e.timeStamp - drag.t) / 1000;
    y += d;
    speed = speed * .5 + clamp(d / t, -20, 20) * .5;
    drag = {x:e.clientX, t:e.timeStamp};
  });
  for (const type of ['pointerup', 'pointercancel']) box.addEventListener(type, () => {
    if (!drag) return;
    drag = null;
    if (still.matches) speed = 0;
    home = Math.round((y + .42) / TAU) * TAU - .42;
    wake();
  });
})();
