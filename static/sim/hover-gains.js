// Live sim "hover-gains" (Learn, "Holding still"; editorial/SIMS.md): E1-sim's hover from murmur-sim, with the
// position layer's height gains on sliders, presets, a button that moves the target up or down, a live trace of the
// height and a WebGPU view. Nothing moves until the reader presses Start. The controls are rendered by the `sim`
// component from data/sims.json; this file wires them to a run.
import { Stepper } from './stepper.js';
import { blocks, fallback, gpu, loadPinned, onSchemeChange, palette, pauseOffScreen, reducedMotion, showLabel }
  from './embed.js';
import { DroneView } from './drone-view.js';
import { TracePlot } from './trace-plot.js';

const WINDOW_S = 10; // trace
const TRAIL_S = 1.2;
const MAX_FRAME_S = 0.1; // wall time counted for one frame at most (a tab coming back, a slow frame)
const SAT_HOLD_S = 0.3; // the "motors at their limit" flag stays this long after the mixer last saturated

for (const el of blocks('hover-gains')) {
  mount(el).catch((err) => {
    console.error('hover-gains:', err);
    fallback(el, `The simulator could not start here (${err.message}).`);
  });
}

async function mount(el) {
  let stop = () => {};
  const g = await gpu(() => {
    stop();
    fallback(el, 'The GPU stopped working for this page; reload it to run the sim again.');
  });
  if (g.why) return fallback(el, g.why);
  const mod = await loadPinned(el);
  const panel = el.querySelector('.sim-panel');
  panel.hidden = false;
  showLabel(el, mod);

  const scenario = el.dataset.scenario;
  const sliders = Array.from(el.querySelectorAll('input[type=range][data-key]'));
  const presets = Array.from(el.querySelectorAll('button[data-preset]'));
  const btnRun = el.querySelector('button[data-act=run]');
  const btnMove = el.querySelector('button[data-act=move]');
  const btnReset = el.querySelector('button[data-act=reset]');
  const out = (name) => el.querySelector(`[data-out="${name}"]`);
  const move = { key: btnMove.dataset.key, low: Number(btnMove.dataset.low), high: Number(btnMove.dataset.high) };

  // murmur's own defaults, read from a fresh run: "about right" is these, and the other presets change a few.
  const probe = mod.run(scenario);
  const defaults = Object.fromEntries(sliders.map((s) => [s.dataset.key, probe.get(s.dataset.key)]));
  probe.free();

  const view = new DroneView(el.querySelector('canvas.sim-view'), g.device, g.format);
  const plot = new TracePlot(el.querySelector('canvas.sim-plot'), {
    series: el.dataset.series, target: el.dataset.target, unit: el.dataset.unit, axis: el.dataset.axis,
    window: WINDOW_S,
  });
  const colours = () => {
    const p = palette(el);
    view.setPalette(p);
    plot.setPalette(p);
  };
  colours();

  let run, stepper, row, tr, trail, running = false, raf = 0, last = 0, satAt = -Infinity;
  const motion = !reducedMotion();

  function fresh() {
    run?.free();
    run = mod.run(scenario);
    for (const s of sliders) run.set(s.dataset.key, Number(s.value));
    tr = { t: [], y: [], target: [] };
    trail = [];
    satAt = -Infinity;
    stepper = new Stepper(run, { onChunk: record });
    row = run.row();
    record(row);
  }
  function record(r) {
    tr.t.push(r[0]); tr.y.push(r[3]); tr.target.push(r[24]);
    const drop = tr.t.findIndex((t) => t >= r[0] - WINDOW_S - 0.5);
    if (drop > 0) { tr.t.splice(0, drop); tr.y.splice(0, drop); tr.target.splice(0, drop); }
    trail.push([r[1], r[2], r[3]]);
    if (trail.length > TRAIL_S * 100) trail.shift();
    if (r[26] === 1) satAt = r[0];
    row = r;
  }

  function draw() {
    view.draw(row, trail);
    plot.draw(tr.t, tr.y, tr.target, row[0]);
    out('t').textContent = row[0].toFixed(2);
    out('y').textContent = row[3].toFixed(3);
    out('target').textContent = row[24].toFixed(2);
    out('sat').hidden = !(row[0] - satAt <= SAT_HOLD_S);
  }

  function frame(now) {
    if (!running) return;
    const dt = Math.min((now - last) / 1000, MAX_FRAME_S);
    last = now;
    const t0 = row[0];
    stepper.advance(dt);
    if (motion) view.turn(row.subarray(14, 18), row[0] - t0);
    draw();
    raf = requestAnimationFrame(frame);
  }
  const ctl = {
    running: () => running,
    pause() {
      running = false;
      cancelAnimationFrame(raf);
      btnRun.textContent = 'Start';
      btnRun.setAttribute('aria-pressed', 'false');
    },
    resume() {
      if (running) return;
      running = true;
      stepper.clear();
      last = performance.now();
      btnRun.textContent = 'Pause';
      btnRun.setAttribute('aria-pressed', 'true');
      raf = requestAnimationFrame(frame);
    },
  };
  const offscreen = pauseOffScreen(panel, ctl);
  stop = () => ctl.pause();

  function setMoveLabel() {
    const up = run.get(move.key) < (move.low + move.high) / 2;
    btnMove.textContent = up ? btnMove.dataset.up : btnMove.dataset.down;
  }
  function showValue(s) {
    const d = (s.step.split('.')[1] ?? '').length;
    s.nextElementSibling.value = Number(s.value).toFixed(Math.max(d, 1));
  }
  function markPreset() {
    for (const b of presets) {
      const want = { ...defaults, ...JSON.parse(b.dataset.preset) };
      const on = sliders.every((s) => Math.abs(Number(s.value) - want[s.dataset.key]) < Number(s.step) / 2);
      b.setAttribute('aria-pressed', String(on));
    }
  }

  btnRun.addEventListener('click', () => {
    if (running) { offscreen.forget(); ctl.pause(); } else ctl.resume();
  });
  btnReset.addEventListener('click', () => {
    offscreen.forget();
    ctl.pause();
    fresh();
    setMoveLabel();
    draw();
  });
  btnMove.addEventListener('click', () => {
    const up = run.get(move.key) < (move.low + move.high) / 2;
    run.set(move.key, up ? move.high : move.low);
    setMoveLabel();
    if (!running) {
      row = run.row(); // the row's setpoint is the run's current one, so the ring moves now
      draw();
    }
  });
  for (const s of sliders) {
    s.addEventListener('input', () => {
      run.set(s.dataset.key, Number(s.value));
      showValue(s);
      markPreset();
    });
  }
  for (const b of presets) {
    b.addEventListener('click', () => {
      const want = { ...defaults, ...JSON.parse(b.dataset.preset) };
      for (const s of sliders) {
        s.value = String(want[s.dataset.key]);
        run.set(s.dataset.key, Number(s.value));
        showValue(s);
      }
      markPreset();
    });
  }

  for (const s of sliders) {
    s.value = String(defaults[s.dataset.key]);
    showValue(s);
  }
  markPreset();
  fresh();
  setMoveLabel();
  draw();
  view.onResize = plot.onResize = () => { if (!running) draw(); };
  onSchemeChange(() => { colours(); draw(); });
}
