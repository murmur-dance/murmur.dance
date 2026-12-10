// Live sim "throw-arm-delay" (Learn, "The throw"; editorial/SIMS.md): one of E9-sim's throws from murmur-sim, with the
// arm delay on a slider and presets, a button for the next throw, a live trace of the height with the moment the
// motors start, a WebGPU view, and each throw's outcome by E9-sim's own rule (throw-run.js). The throw and the arm delay
// are fixed once a run has stepped, so changing either starts the throw again from its release, and the status line
// says so. Nothing moves until the reader presses Start. The controls are rendered by the `sim` component from
// data/sims.json; this file wires them to a run.
import { blocks, fallback, gpu, loadPinned, onSchemeChange, palette, pauseOffScreen, reducedMotion, showLabel }
  from './embed.js';
import { DroneView } from './drone-view.js';
import { TracePlot } from './trace-plot.js';
import { ThrowRun, VIEW } from './throw-run.js';

const WINDOW_S = 8; // trace: the whole of E9-sim's run
const PLOT_TOP = 2.5; // m: a throw can rise above its 2 m release
const MAX_FRAME_S = 0.1; // wall time counted for one frame at most (a tab coming back, a slow frame)
const SAT_HOLD_S = 0.3; // the "motors at their limit" flag stays this long after the mixer last saturated
const FRESH_MS = 2500; // how long the status line stays marked after a restart

for (const el of blocks('throw-arm-delay')) {
  mount(el).catch((err) => {
    console.error('throw-arm-delay:', err);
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
  const slider = el.querySelector('input[type=range][data-key="arm_delay"]');
  const presets = Array.from(el.querySelectorAll('button[data-preset]'));
  const btnRun = el.querySelector('button[data-act=run]');
  const btnNext = el.querySelector('button[data-act=next]');
  const btnReset = el.querySelector('button[data-act=reset]');
  const out = (name) => el.querySelector(`[data-out="${name}"]`);
  const status = out('status');
  const count = Number(btnNext.dataset.count); // E9-sim's throws: draws 0 to count - 1
  const scale = Number(slider.dataset.scale ?? 1);

  // murmur's own defaults, read from a fresh run: the first throw and the arm delay the module starts with.
  const probe = mod.run(scenario);
  const defaults = { throw_index: probe.get('throw_index'), arm_delay: probe.get('arm_delay') };
  probe.free();

  const view = new DroneView(el.querySelector('canvas.sim-view'), g.device, g.format, VIEW);
  const plot = new TracePlot(el.querySelector('canvas.sim-plot'), {
    series: el.dataset.series, target: el.dataset.target, unit: el.dataset.unit, axis: el.dataset.axis,
    floor: el.dataset.floor, window: WINDOW_S, top: PLOT_TOP,
  });
  const colours = () => {
    const p = palette(el);
    view.setPalette(p);
    plot.setPalette(p);
  };
  colours();

  const flight = new ThrowRun(mod);
  let throwIndex = defaults.throw_index, running = false, raf = 0, last = 0, freshTimer = 0, said = null, head = '';
  const motion = !reducedMotion();
  const ms = () => Math.round(Number(slider.value) * scale);
  // Throws are numbered from 1 for the reader; the ABI's throw index counts from 0.
  const which = () => `throw ${throwIndex + 1} of ${count}, ${ms()} ms arm delay`;
  const Which = () => which()[0].toUpperCase() + which().slice(1);

  // E9-sim's rule in words (throw-run.js has it in code).
  const VERDICT = {
    touched: 'touched the floor, so it is not recovered: E9-sim counts coming within 5 cm of the floor as a crash. ' +
      'The simulator lets it fly on.',
    recovered: 'recovered. It never touched the floor, and over the last 2 s its root-mean-square distance from the ' +
      'hover point (an average that counts big misses more) was under 10 cm.',
    unsettled: 'not recovered. It never touched the floor, but over the last 2 s its root-mean-square distance from ' +
      'the hover point was 10 cm or more.',
  };
  function say(text, fresh = false) {
    status.textContent = text;
    clearTimeout(freshTimer);
    if (fresh) {
      status.dataset.fresh = '';
      freshTimer = setTimeout(() => delete status.dataset.fresh, FRESH_MS);
    } else {
      delete status.dataset.fresh;
    }
  }
  /** The outcome, once there is one; nothing new otherwise (so a restart's line stays up while the throw flies). */
  function sayOutcome() {
    const v = flight.outcome.verdict;
    if (v && v !== said) {
      said = v;
      say(`${Which()}: ${VERDICT[v]}`);
    }
  }

  /**
   * Throw `throwIndex` from its release with the slider's arm delay. `fresh` marks it as a restart on screen; `go` says
   * whether it runs on (it does if it was running).
   */
  function restart({ fresh = true, go = running } = {}) {
    flight.restart({ throwIndex, armDelay: Number(slider.value) });
    said = null;
    head = fresh ? `Started again from the release: ${which()}.` : `${Which()}.`;
    say(go ? head : `${head} Press Start to let go.`, fresh);
    setRunLabel();
    draw();
  }

  function draw() {
    const row = flight.row;
    view.draw(row, flight.trail);
    const marks = flight.armedAt === null ? [] : [{ t: flight.armedAt, label: el.dataset.mark }];
    plot.draw(flight.trace.t, flight.trace.y, flight.trace.target, row[0], marks);
    out('t').textContent = row[0].toFixed(2);
    out('y').textContent = row[3].toFixed(3);
    out('target').textContent = row[24].toFixed(2);
    out('off').hidden = row[25] === 1;
    out('sat').hidden = !(row[0] - flight.satAt <= SAT_HOLD_S);
  }

  function frame(now) {
    if (!running) return;
    const dt = Math.min((now - last) / 1000, MAX_FRAME_S);
    last = now;
    const t0 = flight.row[0];
    flight.advance(dt);
    if (motion) view.turn(flight.row.subarray(14, 18), flight.row[0] - t0);
    draw();
    sayOutcome();
    if (flight.done) {
      ctl.pause();
      btnRun.textContent = 'Replay';
      return;
    }
    raf = requestAnimationFrame(frame);
  }
  function setRunLabel() {
    btnRun.textContent = running ? 'Pause' : 'Start';
    btnRun.setAttribute('aria-pressed', String(running));
  }
  const ctl = {
    running: () => running,
    pause() {
      running = false;
      cancelAnimationFrame(raf);
      setRunLabel();
    },
    resume() {
      if (running) return;
      running = true;
      flight.stepper.clear();
      last = performance.now();
      setRunLabel();
      if (said === null) status.textContent = head; // drop "Press Start", keep any restart mark
      raf = requestAnimationFrame(frame);
    },
  };
  const offscreen = pauseOffScreen(panel, ctl);
  stop = () => ctl.pause();

  function showValue() {
    slider.nextElementSibling.value = String(ms());
    slider.setAttribute('aria-valuetext', `${ms()} ms`);
  }
  function markPreset() {
    for (const b of presets) {
      const want = { ...defaults, ...JSON.parse(b.dataset.preset) };
      const on = Math.abs(Number(slider.value) - want.arm_delay) < Number(slider.step) / 2;
      b.setAttribute('aria-pressed', String(on));
    }
  }

  btnRun.addEventListener('click', () => {
    if (running) {
      offscreen.forget();
      ctl.pause();
      return;
    }
    if (flight.done) restart({ go: true }); // Replay: the same throw again
    ctl.resume();
  });
  btnReset.addEventListener('click', () => {
    offscreen.forget();
    ctl.pause();
    restart();
  });
  btnNext.addEventListener('click', () => {
    throwIndex = (throwIndex + 1) % count;
    restart();
  });
  slider.addEventListener('input', () => {
    showValue();
    markPreset();
    restart();
  });
  const setDelay = (s) => { slider.value = String(Number(s.toFixed(3))); }; // the module holds it as f32
  for (const b of presets) {
    b.addEventListener('click', () => {
      setDelay({ ...defaults, ...JSON.parse(b.dataset.preset) }.arm_delay);
      showValue();
      markPreset();
      restart();
    });
  }

  setDelay(defaults.arm_delay);
  showValue();
  markPreset();
  restart({ fresh: false });
  view.onResize = plot.onResize = () => { if (!running) draw(); };
  onSchemeChange(() => { colours(); draw(); });
}
