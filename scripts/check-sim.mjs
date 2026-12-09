#!/usr/bin/env node
// Check the live sims against editorial/SIMS.md. Node only, no packages. Prints one line per check and exits non-zero
// if anything fails.
//
//   node scripts/check-sim.mjs            the pinned module and the sim definitions (before the build)
//   node scripts/check-sim.mjs public     also the built site: JavaScript only on sim pages, first-party only
//
// The pinned module (static/sim/manifest.json):
// - the .wasm it names exists, is the only .wasm in static/sim, is named murmur-sim-<sha7>.wasm, has the manifest's
//   size and sha256, instantiates with no imports, and reports the ABI version the JS speaks (static/sim/murmur-sim.js)
//   and the manifest records;
// - its sim_info names the manifest's commit, a clean tree and that ABI, and ends with the label the page shows.
// The sims (data/sims.json): each has static/sim/<id>.js, a known scenario, sliders on known keys with ranges inside
// what the ABI accepts (a key fixed once the run has stepped only as a restart slider), presets that set only slider
// keys, to values in range, and a next button on a restart key whose count the ABI accepts.
// The page code (static/sim/*.js): imports only relative ./*.js files, so nothing third-party or remote is loaded.
// The built site: a page has a <script> only if it carries a sim block, and every script is a module from /sim/ on
// the site's own base_url.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sim = join(root, 'static', 'sim');
const { ABI_VERSION, KEYS, SCENARIOS, accepted, parseInfo, liveLabel } = await import(join(sim, 'murmur-sim.js'));
let fail = 0;
const ok = (m) => console.log(`ok    ${m}`);
const bad = (m) => { fail = 1; console.log(`FAIL  ${m}`); };
const check = (cond, good, msg) => (cond ? ok(good) : bad(msg));

// The pinned module.
const man = JSON.parse(readFileSync(join(sim, 'manifest.json'), 'utf8'));
for (const k of ['file', 'commit', 'sha256', 'bytes', 'abi_version', 'artifact', 'ci_run', 'ci_repo']) {
  if (man[k] === undefined) bad(`static/sim/manifest.json: no ${k}`);
}
const wasmPath = join(sim, man.file);
if (!existsSync(wasmPath)) {
  bad(`static/sim/${man.file}: missing`);
} else {
  const bytes = readFileSync(wasmPath);
  const sha = createHash('sha256').update(bytes).digest('hex');
  check(/^[0-9a-f]{40}$/.test(man.commit), 'manifest commit is a full SHA', `manifest commit ${man.commit} is not a full SHA`);
  check(man.file === `murmur-sim-${String(man.commit).slice(0, 7)}.wasm`, `module named for its commit (${man.file})`,
    `module file ${man.file} should be murmur-sim-${String(man.commit).slice(0, 7)}.wasm`);
  check(man.artifact === `murmur-sim-wasm-${man.commit}`, `manifest artifact is murmur-sim-wasm-<commit>`,
    `manifest artifact ${man.artifact} is not murmur-sim-wasm-${man.commit}`);
  check(bytes.length === man.bytes, `module size ${bytes.length} bytes`, `module is ${bytes.length} bytes, manifest says ${man.bytes}`);
  check(sha === man.sha256, `module sha256 ${sha}`, `module sha256 ${sha}, manifest says ${man.sha256}`);
  const others = readdirSync(sim).filter((f) => f.endsWith('.wasm') && f !== man.file);
  check(others.length === 0, 'one pinned module in static/sim', `other .wasm files in static/sim: ${others.join(', ')}`);
  try {
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const e = instance.exports;
    const abi = e.sim_abi_version();
    check(abi === ABI_VERSION && abi === man.abi_version, `module ABI ${abi}, as the JS (${ABI_VERSION}) and the manifest expect`,
      `module ABI ${abi}; the JS speaks ${ABI_VERSION}; the manifest says ${man.abi_version}`);
    const info = new TextDecoder().decode(new Uint8Array(e.memory.buffer, e.sim_info_ptr(), e.sim_info_len()));
    const p = parseInfo(info);
    check(p.sha === man.commit, `sim_info names commit ${p.sha}`, `sim_info names commit ${p.sha}, manifest says ${man.commit}`);
    check(p.tree === 'clean', 'sim_info: built from a clean tree', `sim_info tree=${p.tree}`);
    check(p.abi === ABI_VERSION, `sim_info: abi=${p.abi}`, `sim_info abi=${p.abi}`);
    const label = liveLabel(info);
    check(label !== null, `label: "${label}"`, `sim_info's label is not one the page knows how to show: ${p.label}`);
  } catch (err) {
    bad(`module does not instantiate with no imports: ${err.message}`);
  }
}

// The sims.
const sims = JSON.parse(readFileSync(join(root, 'data', 'sims.json'), 'utf8'));
for (const [id, s] of Object.entries(sims)) {
  if (id === 'about') continue;
  const problems = [];
  if (!existsSync(join(sim, `${id}.js`))) problems.push(`no static/sim/${id}.js`);
  if (!SCENARIOS[s.scenario]) problems.push(`unknown scenario ${s.scenario}`);
  const keys = new Map();
  for (const k of s.sliders ?? []) {
    const a = accepted(k.key);
    if (!a) { problems.push(`slider ${k.key}: not an ABI key`); continue; }
    if (KEYS[k.key] < 10 && k.restart !== true) problems.push(`slider ${k.key}: fixed after the first step, so it can't be live (a restart slider says "restart": true)`);
    if (KEYS[k.key] >= 10 && k.restart !== undefined) problems.push(`slider ${k.key}: a live key, so not a restart slider`);
    if (k.show_scale !== undefined && !(k.show_scale > 0)) problems.push(`slider ${k.key}: show_scale ${k.show_scale}`);
    if (!(k.min >= a.min && k.max <= a.max && k.min < k.max)) problems.push(`slider ${k.key}: ${k.min}-${k.max} outside the ABI's ${a.min}-${a.max}`);
    if (!(k.step > 0)) problems.push(`slider ${k.key}: step ${k.step}`);
    for (const f of ['label']) if (!k[f]) problems.push(`slider ${k.key}: no ${f}`);
    keys.set(k.key, k);
  }
  for (const pr of s.presets ?? []) {
    for (const [key, v] of Object.entries(pr.set ?? {})) {
      const k = keys.get(key);
      if (!k) problems.push(`preset "${pr.name}" sets ${key}, which has no slider`);
      else if (!(v >= k.min && v <= k.max)) problems.push(`preset "${pr.name}": ${key}=${v} outside its slider`);
    }
  }
  if (s.move && !accepted(s.move.key)) problems.push(`move key ${s.move.key}: not an ABI key`);
  if (s.next) {
    const a = accepted(s.next.key);
    if (!a) problems.push(`next key ${s.next.key}: not an ABI key`);
    else {
      if (KEYS[s.next.key] >= 10) problems.push(`next key ${s.next.key}: a live key; next starts a new run`);
      if (!(Number.isInteger(s.next.count) && s.next.count >= 2 && a.min === 0 && s.next.count - 1 <= a.max && a.integer)) {
        problems.push(`next: count ${s.next.count} is not 0 to count - 1 of the ABI's ${a.min}-${a.max} integers`);
      }
    }
    if (!s.next.label) problems.push('next: no label');
  }
  for (const f of ['title', 'view_label', 'plot_label', 'caption']) if (!s[f]) problems.push(`no ${f}`);
  if (problems.length) for (const p of problems) bad(`data/sims.json ${id}: ${p}`); else ok(`data/sims.json ${id}`);
}

// The page code: first-party modules only.
for (const f of readdirSync(sim).filter((f) => f.endsWith('.js'))) {
  const src = readFileSync(join(sim, f), 'utf8');
  const specs = [...src.matchAll(/\b(?:import|export)\b[^'";]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]/g)]
    .map((m) => m[1] ?? m[2]);
  const foreign = specs.filter((s) => !/^\.\/[a-z0-9-]+\.js$/.test(s));
  check(foreign.length === 0, `static/sim/${f}: imports only ./*.js`, `static/sim/${f} imports ${foreign.join(', ')}`);
}

// The built site.
const pub = process.argv[2];
if (pub) {
  const dir = join(root, pub);
  const base = /^base_url\s*=\s*"([^"]+)"/m.exec(readFileSync(join(root, 'config.toml'), 'utf8'))[1].replace(/\/$/, '');
  const pages = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (f.endsWith('.html')) pages.push(p);
    }
  };
  walk(dir);
  let withSim = 0;
  for (const p of pages) {
    const html = readFileSync(p, 'utf8');
    const rel = p.slice(dir.length + 1);
    const scripts = [...html.matchAll(/<script\b[^>]*>/gi)].map((m) => m[0]);
    const hasSim = /<div class="sim" /.test(html);
    if (hasSim) withSim++;
    const problems = [];
    if (scripts.length && !hasSim) problems.push(`has ${scripts.length} <script> but no sim block`);
    for (const s of scripts) {
      const src = /\bsrc="([^"]+)"/.exec(s)?.[1];
      if (!/\btype="module"/.test(s) || !src) problems.push(`not a module script with a src: ${s}`);
      else if (!(src.startsWith(`${base}/sim/`) && /\/sim\/[a-z0-9-]+\.js$/.test(src))) problems.push(`script from outside ${base}/sim/: ${src}`);
    }
    if (/<[a-z][^>]*\son[a-z]+\s*=\s*["']/i.test(html)) problems.push('has an inline on*= handler');
    if (hasSim && scripts.length === 0) problems.push('has a sim block but no script');
    for (const m of problems) bad(`${pub}/${rel}: ${m}`);
  }
  ok(`${pub}: ${pages.length} page(s), ${withSim} with a sim; scripts only there, only from ${base}/sim/`);
}
console.log('check-sim: done');
process.exit(fail);
