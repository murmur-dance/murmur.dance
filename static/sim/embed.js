// Page plumbing shared by every live sim (editorial/SIMS.md): the sim block the `sim` component rendered, the line
// that says why a reader gets the static equivalent instead, the WebGPU device, the pinned module, the site's
// colours, reduced motion, and pausing off screen. A sim's own file (e.g. hover-gains.js) builds on these.
import { ABI_VERSION, loadModule } from './murmur-sim.js';

/** The blocks on this page for sim `id`. */
export function blocks(id) {
  return Array.from(document.querySelectorAll(`.sim[data-sim="${id}"]`));
}

/** Gives the reader the static equivalent: hides the live panel and says why, in one line. */
export function fallback(el, why) {
  el.querySelector('.sim-panel').hidden = true;
  const p = el.querySelector('.sim-why[data-why]');
  p.textContent = `${why} ${el.dataset.fallback}`;
  p.hidden = false;
}

// After scttfrdmn/webgpu-compute-exploration js/webgpu-utils.js (getGPUDevice): adapter, device, the lost handler
// and the uncaptured-error log. Here a missing adapter is a reason to show the static equivalent, not an error.
/** A WebGPU device and canvas format, or `{ why }` saying why there isn't one. */
export async function gpu(onLost) {
  if (!('gpu' in navigator)) return { why: 'This browser has no WebGPU, so the live run is off here.' };
  let adapter = null;
  try {
    adapter = await navigator.gpu.requestAdapter();
  } catch (e) {
    console.warn('requestAdapter:', e);
  }
  if (!adapter) return { why: 'WebGPU is turned off or has no usable GPU in this browser, so the live run is off here.' };
  const device = await adapter.requestDevice();
  device.lost.then((info) => {
    console.error(`WebGPU device lost (${info.reason}): ${info.message}`);
    if (info.reason !== 'destroyed' && onLost) onLost(info);
  });
  device.addEventListener('uncapturederror', (e) => console.error(`[WebGPU] ${e.error.message}`));
  return { device, format: navigator.gpu.getPreferredCanvasFormat() };
}

/** The pinned module named by the block: its sha256 and commit are checked, and its ABI against this code's. */
export async function loadPinned(el) {
  const { wasm, sha256, commit, abi } = el.dataset;
  if (Number(abi) !== ABI_VERSION) throw new Error(`the manifest pins ABI ${abi}, this page speaks ${ABI_VERSION}`);
  return loadModule(wasm, { sha256, commit });
}

/** Writes the provenance label from the module's own sim_info, with the commit linked. */
export function showLabel(el, mod) {
  const label = el.querySelector('.sim-label');
  const text = mod.label && `${mod.label}.`;
  if (!text) throw new Error(`unexpected sim_info: ${mod.info}`);
  const sha7 = mod.parsed.sha.slice(0, 7);
  const [before, after] = text.split(sha7);
  const a = document.createElement('a');
  a.href = `https://github.com/murmur-dance/murmur/tree/${mod.parsed.sha}`;
  a.textContent = sha7;
  label.replaceChildren(before, a, after);
  label.title = mod.info;
}

const NAMES = ['bg', 'fg', 'code', 'muted', 'rule', 'link', 'viz-s1', 'viz-s2', 'viz-s3', 'viz-ink', 'viz-ink-2',
  'viz-grid', 'viz-axis', 'viz-surface'];

/**
 * The site's colours (static/style.css), resolved by a probe element, so any CSS colour form works and the dark values
 * apply when the page is dark. Each is `{ css, rgb }`, rgb in 0-1.
 */
export function palette(el) {
  const probe = document.createElement('span');
  probe.style.display = 'none';
  el.appendChild(probe);
  const out = {};
  for (const n of NAMES) {
    probe.style.color = `var(--${n})`;
    const css = getComputedStyle(probe).color;
    const m = css.match(/[\d.]+/g) ?? ['0', '0', '0'];
    out[n] = { css, rgb: m.slice(0, 3).map((x) => Number(x) / 255) };
  }
  probe.remove();
  return out;
}

/** Calls `cb` when the reader's colour scheme changes. */
export function onSchemeChange(cb) {
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', cb);
}

export function reducedMotion() {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Pauses a running sim when `target` leaves the screen. When it comes back, a sim paused this way resumes, unless
 * the reader asked for reduced motion (then it waits for Start). The idea is scttfrdmn/webgpu-compute-exploration's
 * pauseWhenOffScreen (js/main.js); `ctl` is `{ running(), pause(), resume() }`, and a pause by the reader calls
 * `forget()` on the returned object so it doesn't auto-resume.
 */
export function pauseOffScreen(target, ctl) {
  let auto = false;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting && ctl.running()) {
        ctl.pause();
        auto = true;
      } else if (e.isIntersecting && auto) {
        auto = false;
        if (!reducedMotion()) ctl.resume();
      }
    }
  });
  io.observe(target);
  return { forget: () => { auto = false; } };
}
