const vscode = acquireVsCodeApi();
document.body.innerHTML = `
<div class="bar">
  <button id="comment" aria-pressed="false" title="C">Comment</button>
  <span class="grow"></span>
  <button id="out" aria-label="Zoom out" title="-">−</button><span id="zoom" aria-live="polite" style="min-width:48px;text-align:center"></span><button id="in" aria-label="Zoom in" title="+">+</button>
  <button id="fit" title="0">Fit</button><button id="actual" title="1">Actual size</button>
</div>
<div id="stage" tabindex="0" role="img" aria-label="Image. Drag to move, scroll to zoom. In comment mode, drag a box or press Enter to box the center.">
  <div id="picture" hidden><img id="img" alt="" draggable="false"></div>
  <div id="box" hidden></div>
  <div id="cover" aria-live="polite">Loading</div>
  <div id="form" role="dialog" aria-label="Comment on the boxed area" hidden>
    <label for="text">Your comment</label>
    <textarea id="text" rows="2" placeholder="For example: make this button bigger"></textarea>
    <div id="formError" aria-live="polite"></div>
    <div class="bar"><label for="target">Send to</label><select id="target"></select><span class="grow"></span>
      <button id="cancel">Cancel</button><button id="copy">Copy</button><button id="add" class="primary">Add to chat</button></div>
  </div>
</div>
<div id="status"><span id="message" aria-live="polite"></span><button id="again" title="If the chat was still starting, it may have missed the comment" hidden>Add again</button><span id="pixel"></span></div>`;
const $ = id => document.getElementById(id);
const stage = $('stage'), img = $('img');
const MIN_CROP = 240;
let W = 0, H = 0, scale = 1, tx = 0, ty = 0, fitted = true, svg = false, bytes = 0, loads = 0;
let commenting = false, box = null, drag = null;

const say = text => { $('again').hidden = true; $('message').textContent = $('message').title = text; };
const size = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;
const info = () => say(W ? `${W} × ${H} pixels, ${size(bytes)}` : '');
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

function draw() {
  // Always keep part of the image in view.
  const { clientWidth: w, clientHeight: h } = stage;
  tx = clamp(tx, 40 - W * scale, w - 40);
  ty = clamp(ty, 40 - H * scale, h - 40);
  $('picture').style.transform = `translate(${tx}px,${ty}px) scale(${scale})`;
  $('picture').style.backgroundSize = `${16 / scale}px ${16 / scale}px`;
  $('picture').classList.toggle('sharp', scale * devicePixelRatio >= 2 && !svg);
  $('zoom').textContent = `${scale < .1 ? (scale * 100).toFixed(1) : Math.round(scale * 100)}%`;
  $('box').hidden = !box;
  if (box) Object.assign($('box').style, { left: `${tx + box.x * scale}px`, top: `${ty + box.y * scale}px`, width: `${box.w * scale}px`, height: `${box.h * scale}px` });
}

function zoomTo(next, cx = stage.clientWidth / 2, cy = stage.clientHeight / 2) {
  if (!W) return;
  next = clamp(next, .01, 64);
  tx = cx - (cx - tx) * next / scale;
  ty = cy - (cy - ty) * next / scale;
  scale = next;
  fitted = false;
  draw();
}

function fit() {
  if (!W || !stage.clientWidth) return;
  scale = Math.min((stage.clientWidth - 24) / W, (stage.clientHeight - 24) / H, svg ? Infinity : 1);
  scale = Math.max(scale, .001);
  tx = (stage.clientWidth - W * scale) / 2;
  ty = (stage.clientHeight - H * scale) / 2;
  fitted = true;
  draw();
}

const at = e => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const toImage = ([x, y]) => [clamp((x - tx) / scale, 0, W), clamp((y - ty) / scale, 0, H)];

function setCommenting(on) {
  commenting = on && !!W;
  box = drag = null;
  stage.classList.toggle('commenting', commenting);
  $('comment').setAttribute('aria-pressed', commenting);
  $('form').hidden = true;
  $('formError').textContent = '';
  draw();
  if (commenting) { say('Drag a box around the part you want to talk about. Press Escape to cancel.'); stage.focus(); } else info();
}

function boxBetween(a, b) {
  const x = Math.floor(Math.min(a[0], b[0])), y = Math.floor(Math.min(a[1], b[1]));
  return { x, y, w: Math.ceil(Math.max(a[0], b[0])) - x, h: Math.ceil(Math.max(a[1], b[1])) - y };
}

function finishBox() {
  if (box.w < 1 || box.h < 1 || box.w * scale < 6 || box.h * scale < 6) {
    box = null; draw();
    return say('That box is too small. Drag a bigger one over the image.');
  }
  draw();
  say(`Boxed ${box.w} × ${box.h} pixels at x ${box.x}, y ${box.y}`);
  const low = ty + (box.y + box.h / 2) * scale > stage.clientHeight / 2;
  Object.assign($('form').style, { top: low ? '12px' : 'auto', bottom: low ? 'auto' : '12px' });
  $('form').hidden = false;
  $('text').focus();
}

/** Cuts the box out at full resolution. Tiny areas are enlarged so an AI can make them out. */
function crop() {
  const enlarged = Math.max(1, Math.min(16, Math.floor(MIN_CROP / Math.max(box.w, box.h))));
  const c = document.createElement('canvas');
  c.width = box.w * enlarged; c.height = box.h * enlarged;
  const cx = c.getContext('2d');
  cx.imageSmoothingEnabled = false;
  cx.drawImage(img, -box.x * enlarged, -box.y * enlarged, W * enlarged, H * enlarged);
  return { image: c.toDataURL('image/png'), enlarged };
}

const dot = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
function showPixel(point) {
  const inside = point && W && point[0] >= tx && point[1] >= ty && point[0] < tx + W * scale && point[1] < ty + H * scale;
  if (!inside) return $('pixel').replaceChildren();
  const [x, y] = toImage(point).map(Math.floor);
  dot.clearRect(0, 0, 1, 1);
  dot.drawImage(img, -x, -y, W, H);
  const [r, g, b, a] = dot.getImageData(0, 0, 1, 1).data;
  const hex = '#' + [r, g, b, ...(a < 255 ? [a] : [])].map(v => v.toString(16).padStart(2, '0')).join('');
  const swatch = document.createElement('span');
  swatch.id = 'swatch'; swatch.style.background = hex;
  $('pixel').replaceChildren(swatch, `${hex}  x ${x}, y ${y}`);
}

stage.addEventListener('pointerdown', e => {
  if (e.button || !W || $('form').contains(e.target)) return;
  stage.setPointerCapture(e.pointerId);
  const p = at(e);
  drag = { p, from: toImage(p), tx, ty };
  if (commenting) { $('form').hidden = true; box = null; draw(); }
});
stage.addEventListener('pointermove', e => {
  const p = at(e);
  showPixel($('form').contains(e.target) ? null : p);
  if (!drag) return;
  if (commenting) box = boxBetween(drag.from, toImage(p));
  else { tx = drag.tx + p[0] - drag.p[0]; ty = drag.ty + p[1] - drag.p[1]; fitted = false; }
  draw();
});
stage.addEventListener('pointerup', () => {
  if (!drag) return;
  drag = null;
  if (commenting) { box ??= { x: 0, y: 0, w: 0, h: 0 }; finishBox(); }
});
stage.addEventListener('pointercancel', () => { drag = null; });
stage.addEventListener('pointerleave', () => showPixel(null));
stage.addEventListener('wheel', e => {
  if ($('form').contains(e.target)) return;
  e.preventDefault();
  zoomTo(scale * Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -100, 100) * (e.ctrlKey ? .01 : .003)), ...at(e));
}, { passive: false });

addEventListener('keydown', e => {
  if (e.key === 'Escape' && commenting) return setCommenting(false);
  if (e.target.closest('textarea,select,button') || e.metaKey || e.ctrlKey || e.altKey) return;
  const move = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
  if (move) { tx += move[0]; ty += move[1]; fitted = false; draw(); }
  else if (e.key === '+' || e.key === '=') zoomTo(scale * 1.25);
  else if (e.key === '-') zoomTo(scale / 1.25);
  else if (e.key === '0') fit();
  else if (e.key === '1') zoomTo(1);
  else if (e.key === 'c') setCommenting(!commenting);
  else if (e.key === 'Enter' && commenting) { const { clientWidth: w, clientHeight: h } = stage; box = boxBetween(toImage([w * .3, h * .3]), toImage([w * .7, h * .7])); finishBox(); }
  else return;
  e.preventDefault();
});

function submit(type) {
  const comment = $('text').value.trim();
  if (!comment) { $('formError').textContent = 'Write a comment first'; return $('text').focus(); }
  if (!box) return;
  const { image, enlarged } = crop();
  vscode.postMessage({ type, comment, target: $('target').value, image, details: { box, width: W, height: H, enlarged } });
}
$('text').oninput = () => { $('formError').textContent = ''; };
$('add').onclick = () => { if ($('target').value) submit('comment'); else $('formError').textContent = 'No supported AI extension is installed. Use Copy instead.'; };
$('copy').onclick = () => submit('copy');
$('cancel').onclick = () => setCommenting(false);
$('comment').onclick = () => setCommenting(!commenting);
$('in').onclick = () => zoomTo(scale * 1.25);
$('out').onclick = () => zoomTo(scale / 1.25);
$('fit').onclick = fit;
$('again').onclick = () => vscode.postMessage({ type: 'again' });
$('actual').onclick = () => zoomTo(1);

function fail(text) {
  W = H = 0;
  setCommenting(false);
  $('picture').hidden = true;
  $('cover').hidden = false;
  $('cover').textContent = text;
}

async function show(m) {
  const id = ++loads;
  let url;
  try {
    // Loaded through a blob so the page is allowed to read its pixels.
    const r = await fetch(m.url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.blob();
    url = URL.createObjectURL(m.svg ? new Blob([data], { type: 'image/svg+xml' }) : data);
    const next = new Image();
    next.src = url;
    await next.decode();
    if (id !== loads) return URL.revokeObjectURL(url);
    const w = next.naturalWidth || 300, h = next.naturalHeight || 150, same = w === W && h === H;
    if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
    img.src = url;
    await img.decode().catch(() => {});
    if (id !== loads) return;
    ({ size: bytes, svg } = m);
    W = w; H = h;
    Object.assign(img.style, { width: `${W}px`, height: `${H}px` });
    $('picture').hidden = false;
    $('cover').hidden = true;
    // A box drawn on the old picture may not fit the new one.
    if (commenting) setCommenting(false);
    if (same) draw(); else fit();
    info();
  } catch {
    if (url) URL.revokeObjectURL(url);
    if (id === loads) fail('This image could not be shown. It may be damaged or in a format VS Code does not support.');
  }
}

addEventListener('message', ({ data: m }) => {
  if (m.type === 'targets') {
    $('target').replaceChildren(...m.targets.map(t => Object.assign(document.createElement('option'), { value: t.id, disabled: !t.installed, textContent: t.installed ? t.name : `${t.name} (not installed)` })));
    const usable = m.targets.filter(t => t.installed);
    $('target').value = (usable.find(t => t.id === m.last) ?? usable[0])?.id ?? '';
  } else if (m.type === 'image') show(m);
  else if (m.type === 'error') fail(m.text);
  else if (m.type === 'commentAdded') {
    // A repeat must not close a new comment that is being written.
    if (m.again && commenting) return;
    if (!m.again) { $('text').value = ''; setCommenting(false); }
    say(m.text); $('again').hidden = false;
  }
  else if (m.type === 'commentFailed') { if ($('form').hidden) say(m.text); else $('formError').textContent = m.text; }
  else if (m.type === 'status') say(m.text);
});
new ResizeObserver(() => { if (fitted) fit(); else draw(); }).observe(stage);
vscode.postMessage({ type: 'ready' });
