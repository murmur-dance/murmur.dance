// murmur-sim's live runs in the browser: the loader and the ABI (editorial/SIMS.md). The physics is murmur's own
// code, compiled to WebAssembly in murmur's CI (crates/wasm, ABI version 1); nothing here simulates anything. This
// file only fetches the pinned module, checks it, and turns the C ABI into a small JS API. It runs unchanged in Node
// (scripts/test-sim.mjs): no DOM at import time, only fetch, crypto.subtle and WebAssembly.
//
// The ABI is murmur's crates/wasm/README.md at the pinned commit. Change the constants below only together with a
// new pinned module whose abi_version they match (scripts/check-sim.mjs fails otherwise).

export const ABI_VERSION = 1;
/** f32s in a state row (sim_state). */
export const STATE_LEN = 28;
/** One sim step, s: 1,000 steps per simulated second. */
export const STEP_S = 0.001;
/** The position layer runs every 10th step. */
export const POSITION_EVERY = 10;

/** sim_new's scenario numbers, and the seed each uses by default (E1-sim's gyro-noise seed, E9-sim's IC seed). */
export const SCENARIOS = {
  hover: { id: 1, seed: 7 },
  throw: { id: 2, seed: 42 },
};

/** sim_set / sim_get keys by their ABI names. 1-9 are fixed once the run has stepped (crates/wasm/src/lib.rs at b374a5b, L22; its README lists the five that exist, 1-5); 10 and up are live. */
export const KEYS = {
  throw_index: 1, noise_seed: 2, arm_delay: 3, attitude: 4, gyro_noise: 5,
  kp_xy: 10, kd_xy: 11, ki_xy: 12, kp_z: 13, kd_z: 14, ki_z: 15,
  max_tilt: 16, max_accel_xy: 17, i_limit: 18, i_zone: 19,
  kq: 20, max_rate: 21, rate_kp_xy: 22, rate_kp_z: 23, rate_ki_xy: 24, rate_ki_z: 25,
  setpoint_x: 30, setpoint_y: 31, setpoint_z: 32,
};

/** What sim_set accepts, per the ABI. A page's slider range must sit inside its key's range. */
export function accepted(name) {
  const k = KEYS[name];
  if (k === undefined) return null;
  if (k === 1) return { min: 0, max: 100000, integer: true };
  if (k === 2) return { min: 0, max: 4294967295, integer: true };
  if (k === 3 || k === 5) return { min: 0, max: 10 };
  if (k === 4) return { min: 0, max: 1, integer: true };
  if (k >= 30) return { min: -100, max: 100 };
  return { min: 0, max: 1e6 };
}

const SET_ERRORS = { [-1]: 'bad handle', [-2]: 'unknown key', [-3]: 'key fixed after the first step', [-4]: 'bad value' };

/** Splits sim_info's provenance string: "murmur-sim live run | sha=<40> tree=<clean|dirty> rustc=<...> | abi=1 | <label>". */
export function parseInfo(info) {
  const parts = info.split(' | ');
  const sha = /sha=([0-9a-f]{40}|UNKNOWN)/.exec(info)?.[1] ?? null;
  const tree = /tree=(\S+)/.exec(info)?.[1] ?? null;
  const rustc = /rustc=(.*?)(?: \||$)/.exec(info)?.[1] ?? null;
  const abi = Number(/\babi=(\d+)/.exec(info)?.[1] ?? NaN);
  return { sha, tree, rustc, abi, label: parts[parts.length - 1] ?? '' };
}

/**
 * The label a page shows next to a live run, built from sim_info's own label ("a live run of murmur-sim, not a result
 * of record") with the commit and "in your browser" added: "A live run of murmur-sim @ b374a5b in your browser, not a
 * result of record". Returns null if the label is not the one this code knows how to extend.
 */
export function liveLabel(info) {
  const { sha, label } = parseInfo(info);
  const base = 'a live run of murmur-sim';
  if (!sha || !label.startsWith(base)) return null;
  const s = `${base} @ ${sha.slice(0, 7)} in your browser${label.slice(base.length)}`;
  return s[0].toUpperCase() + s.slice(1);
}

async function sha256Hex(bytes) {
  const d = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Loads the module. `source` is a URL (fetched) or the bytes. With `sha256`, the bytes must hash to it; with `commit`,
 * sim_info must name it. Instantiated with no imports, so a module that needs any fails here. Throws on any mismatch.
 */
export async function loadModule(source, { sha256, commit } = {}) {
  let bytes;
  if (typeof source === 'string' || source instanceof URL) {
    const r = await fetch(source);
    if (!r.ok) throw new Error(`fetch ${source}: HTTP ${r.status}`);
    bytes = new Uint8Array(await r.arrayBuffer());
  } else {
    bytes = source instanceof Uint8Array ? source : new Uint8Array(source);
  }
  if (sha256) {
    const got = await sha256Hex(bytes);
    if (got !== sha256) throw new Error(`module sha256 ${got}, expected ${sha256}`);
  }
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const mod = new SimModule(instance.exports);
  if (commit && mod.parsed.sha !== commit) throw new Error(`module built from ${mod.parsed.sha}, expected ${commit}`);
  return mod;
}

export class SimModule {
  constructor(e) {
    const abi = e.sim_abi_version();
    if (abi !== ABI_VERSION) throw new Error(`module ABI ${abi}, this page speaks ${ABI_VERSION}`);
    this.e = e;
    this.info = new TextDecoder().decode(new Uint8Array(e.memory.buffer, e.sim_info_ptr(), e.sim_info_len()));
    this.parsed = parseInfo(this.info);
    this.label = liveLabel(this.info);
    this.ptr = e.sim_alloc(STATE_LEN); // one scratch row for every run of this module
  }
  /** A new run of `scenario` ("hover" or "throw"), with murmur's defaults. */
  run(scenario, seed) {
    const sc = SCENARIOS[scenario];
    if (!sc) throw new Error(`unknown scenario ${scenario}`);
    return new Run(this, sc.id, seed ?? sc.seed);
  }
}

export class Run {
  constructor(mod, scenario, seed) {
    this.mod = mod;
    this.scenario = scenario;
    this.seed = seed;
    this.h = mod.e.sim_new(scenario, seed);
    if (this.h === 0) throw new Error(`sim_new(${scenario}, ${seed}) failed`);
  }
  /** Sets a key by ABI name. Throws with the ABI's reason if the module refuses it. */
  set(name, value) {
    const k = KEYS[name];
    if (k === undefined) throw new Error(`unknown key ${name}`);
    const r = this.mod.e.sim_set(this.h, k, value);
    if (r !== 0) throw new Error(`sim_set ${name}=${value}: ${SET_ERRORS[r] ?? r}`);
  }
  get(name) {
    const k = KEYS[name];
    if (k === undefined) throw new Error(`unknown key ${name}`);
    return this.mod.e.sim_get(this.h, k);
  }
  /** n steps of 1 ms. */
  step(n) {
    const r = this.mod.e.sim_step(this.h, n);
    if (r !== n) throw new Error(`sim_step(${n}) = ${r}`);
  }
  /** The raw state row, copied out of wasm memory. */
  row(out = new Float32Array(STATE_LEN)) {
    const { e, ptr } = this.mod;
    const n = e.sim_state(this.h, ptr, STATE_LEN);
    if (n !== STATE_LEN) throw new Error(`sim_state = ${n}`);
    out.set(new Float32Array(e.memory.buffer, ptr, STATE_LEN)); // a fresh view: memory may have grown
    return out;
  }
  state() {
    return decodeState(this.row());
  }
  free() {
    if (this.h) this.mod.e.sim_free(this.h);
    this.h = 0;
  }
}

/** The state row per the ABI. World frame: x front, y left, z up; metres, m/s, rad/s, newtons. */
export function decodeState(r) {
  return {
    t: r[0],
    p: [r[1], r[2], r[3]],
    v: [r[4], r[5], r[6]],
    q: [r[7], r[8], r[9], r[10]], // w, x, y, z, body to world
    w: [r[11], r[12], r[13]],
    motors: [r[14], r[15], r[16], r[17]], // front-right, front-left, rear-left, rear-right
    qFlown: [r[18], r[19], r[20], r[21]],
    setpoint: [r[22], r[23], r[24]],
    armed: r[25] === 1,
    saturated: r[26] === 1,
    killed: r[27] === 1, // 1 once the failsafe has killed the motors in any step so far (sticky); since murmur #75 the kill also latches, so the motors stay off for the rest of the run (crates/core/src/failsafe.rs Latch, crates/sim/src/guard.rs; at b374a5b). A latched Land also ends with the motors off, at touchdown, without setting this flag; rows 22-24 keep the page's setpoint, not Land's
  };
}
