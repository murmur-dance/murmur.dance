// The WebGPU view of a live run (editorial/SIMS.md): a floor grid, the drone (body, four arms, four rotor discs whose
// blades spin and whose tint follows each motor's push), the setpoint as a dashed ring with a guide to the floor, a
// short trail and a shadow, from a fixed three-quarter camera. It draws what the state row says and nothing else. A
// sim whose drone goes further than a hover's (the throw) may stand the camera further back and widen the floor.
//
// Every vertex is built on the CPU each frame in world coordinates (a few thousand floats), so the GPU side is one
// tiny shader and four pipelines that differ only in topology, depth and blending. The matrix helpers are adapted
// from scttfrdmn/webgpu-compute-exploration js/examples/molecular-dynamics.js (Mat4: column-major, depth in [0, 1]).

const SHADER = /* wgsl */ `
struct U { vp: mat4x4<f32> }
@group(0) @binding(0) var<uniform> u: U;
struct V { @builtin(position) pos: vec4<f32>, @location(0) col: vec4<f32> }
@vertex fn vs(@location(0) p: vec3<f32>, @location(1) c: vec4<f32>) -> V {
  var o: V;
  o.pos = u.vp * vec4<f32>(p, 1.0);
  o.col = c;
  return o;
}
@fragment fn fs(i: V) -> @location(0) vec4<f32> { return i.col; }
`;

const FLOATS = 7; // x y z r g b a
const CAP = 24000; // vertices
const SAMPLES = 4;

/** The drone is drawn this many times its size, or a 45 g quad would be a few pixels across. Said in the caption. */
export const DRAW_SCALE = 4;
// Body-frame drawing sizes, m, before DRAW_SCALE. The arm offset is the PLACEHOLDER airframe's (QuadParams::micro45,
// geom.d = 0.032 m, murmur b374a5b); the rest are only drawing sizes.
const ARM_D = 0.032;
const BODY = [0.014, 0.014, 0.006];
const ROTOR_R = 0.026;
const ROTOR_Z = 0.009;
/** A motor push this large (N) draws a fully tinted disc. A drawing scale, not a property of the drone. */
const PUSH_FULL = 0.3;
// Motor order and spin direction as murmur's mixer.rs: 0 front-right, 1 front-left, 2 rear-left, 3 rear-right;
// alternate motors turn opposite ways.
const MOTORS = [[1, -1], [1, 1], [-1, 1], [-1, -1]];
const SPIN = [1, -1, 1, -1];

/** The hover's camera: looking at `target` from `distance` m, `azimuth` and `elevation` rad; `fov` vertical, rad. */
export const CAMERA = { target: [0, 0, 1], azimuth: -0.72, elevation: 0.35, distance: 3.6, fov: 0.7 };
const FLOOR = 1; // m, half-width of the floor (default)
const GRID = 0.5; // m between grid lines

export class DroneView {
  /** @param opts.camera any of CAMERA's fields to change; opts.floor the floor's half-width, m */
  constructor(canvas, device, format, { camera = {}, floor = FLOOR } = {}) {
    this.camera = { ...CAMERA, ...camera };
    this.floor = floor;
    this.canvas = canvas;
    this.device = device;
    this.format = format;
    this.ctx = canvas.getContext('webgpu');
    this.ctx.configure({ device, format, alphaMode: 'opaque' });
    this.colors = null;
    this.spin = [0, 0, 0, 0];
    this.data = new Float32Array(CAP * FLOATS);
    this.vbuf = device.createBuffer({ size: this.data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    this.ubuf = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const module = device.createShaderModule({ code: SHADER });
    const layout = device.createBindGroupLayout({
      entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: {} }],
    });
    this.bind = device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: this.ubuf } }] });
    const plLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
    const blend = {
      color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
      alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
    };
    const pipe = (topology, depthCompare, depthWriteEnabled, blended) => device.createRenderPipeline({
      layout: plLayout,
      vertex: {
        module, entryPoint: 'vs',
        buffers: [{ arrayStride: FLOATS * 4, attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x4' },
        ] }],
      },
      fragment: { module, entryPoint: 'fs', targets: [{ format, blend: blended ? blend : undefined }] },
      primitive: { topology, cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthCompare, depthWriteEnabled },
      multisample: { count: SAMPLES },
    });
    // Back to front: the floor, its grid and the shadow ignore depth (the camera is always above the floor); the
    // drone and the ring are depth-tested; the discs and the trail are blended over them.
    this.pBack = pipe('triangle-list', 'always', false, true);
    this.pGrid = pipe('line-list', 'always', false, true);
    this.pSolid = pipe('triangle-list', 'less', true, false);
    this.pGlass = pipe('triangle-list', 'less', false, true);
    this.size = [0, 0];
    this.onResize = null;
    this.ro = new ResizeObserver(() => { if (this.fit() && this.onResize) this.onResize(); });
    this.ro.observe(canvas);
    this.fit();
  }

  /** Matches the drawing buffer to the canvas's size on screen. Returns true if it changed. */
  fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (w === this.size[0] && h === this.size[1]) return false;
    this.size = [w, h];
    this.canvas.width = w;
    this.canvas.height = h;
    this.msaa?.destroy();
    this.depth?.destroy();
    this.msaa = this.device.createTexture({ size: [w, h], sampleCount: SAMPLES, format: this.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT });
    this.depth = this.device.createTexture({ size: [w, h], sampleCount: SAMPLES, format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT });
    return true;
  }

  setPalette(p) {
    const c = (name, a = 1) => [...p[name].rgb, a];
    this.colors = {
      clear: p.bg.rgb, floor: c('code'), grid: c('viz-axis', 0.9), body: c('viz-ink'), arm: c('viz-ink-2'),
      blade: c('viz-ink'), disc: p['viz-s1'].rgb, ring: c('viz-ink-2'), trail: p['viz-s1'].rgb,
      // A shadow is darker than the floor in either scheme: the page's text colour when light, its background when dark.
      shadow: lum(p.fg.rgb) < lum(p.bg.rgb) ? p.fg.rgb : p.bg.rgb,
      shadowAlpha: lum(p.fg.rgb) < lum(p.bg.rgb) ? 0.22 : 0.9,
    };
  }

  /** Advances the blades by `dt` seconds of the run at the motors' pushes. */
  turn(motors, dt) {
    for (let i = 0; i < 4; i++) this.spin[i] += SPIN[i] * 26 * Math.sqrt(Math.max(motors[i], 0) / PUSH_FULL) * dt;
  }

  /**
   * Draws one frame. `row` is the 28-f32 state row, `trail` a list of [x, y, z] (oldest first).
   */
  draw(row, trail) {
    const c = this.colors;
    const back = new Mesh(this.data, 0);
    const p = [row[1], row[2], row[3]];
    const R = quatMat(row[7], row[8], row[9], row[10]);
    const sp = [row[22], row[23], row[24]];

    // Floor, grid, shadow.
    const F = this.floor;
    back.quad([-F, -F, 0], [F, -F, 0], [F, F, 0], [-F, F, 0], c.floor);
    const sh = c.shadowAlpha / (1 + 1.5 * Math.max(p[2], 0));
    back.disc([p[0], p[1], 0], [0, 0, 1], 0.045 * DRAW_SCALE * (1 + 0.3 * p[2]), 28, [...c.shadow, sh]);
    const nBack = back.n;
    const grid = new Mesh(this.data, nBack);
    for (let g = -F; g <= F + 1e-6; g += GRID) {
      grid.v([g, -F, 0], c.grid); grid.v([g, F, 0], c.grid);
      grid.v([-F, g, 0], c.grid); grid.v([F, g, 0], c.grid);
    }
    const nGrid = grid.n;

    // The drone, in body coordinates scaled up and then rotated and moved by the state.
    const solid = new Mesh(this.data, nBack + nGrid);
    const S = DRAW_SCALE;
    const W = (b) => add(p, mulMV(R, [b[0] * S, b[1] * S, b[2] * S]));
    const box = (center, half, rotZ, col) => {
      const cz = Math.cos(rotZ), sz = Math.sin(rotZ);
      const corner = (sx, sy, szn) => {
        const x = sx * half[0], y = sy * half[1];
        return W([center[0] + cz * x - sz * y, center[1] + sz * x + cz * y, center[2] + szn * half[2]]);
      };
      const faces = [
        [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1]],
        [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]],
        [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]],
      ];
      for (const f of faces) {
        const q = f.map(([a, b, d]) => corner(a, b, d));
        const n = norm(cross(sub(q[1], q[0]), sub(q[2], q[0])));
        solid.quad(q[0], q[1], q[2], q[3], shade(col, n));
      }
    };
    box([0, 0, 0], BODY, 0, c.body);
    const armLen = Math.hypot(ARM_D, ARM_D);
    for (let i = 0; i < 4; i++) {
      const [sx, sy] = MOTORS[i];
      const ang = Math.atan2(sy, sx);
      box([sx * ARM_D / 2, sy * ARM_D / 2, 0], [armLen / 2, 0.0028, 0.002], ang, c.arm);
      box([sx * ARM_D, sy * ARM_D, ROTOR_Z / 2], [0.0042, 0.0042, ROTOR_Z / 2], 0, c.arm);
      box([sx * ARM_D, sy * ARM_D, ROTOR_Z + 0.0008], [ROTOR_R * 0.92, 0.0022, 0.0006], this.spin[i], c.blade);
    }
    // The setpoint: a dashed ring at the target, and a dashed guide down to the floor.
    const ringR = 0.07 * S;
    for (let k = 0; k < 24; k++) {
      const a0 = (k / 24) * 2 * Math.PI, a1 = ((k + 0.55) / 24) * 2 * Math.PI;
      solid.arc(sp, ringR, ringR + 0.035, a0, a1, 4, c.ring);
    }
    const eye = this.eye();
    for (let z = 0; z < sp[2] - 0.02; z += 0.08) {
      solid.ribbon([sp[0], sp[1], z], [sp[0], sp[1], Math.min(z + 0.045, sp[2])], 0.006, eye, c.ring, c.ring);
    }
    const nSolid = solid.n;

    // Rotor discs (tint by push) and the trail, blended.
    const glass = new Mesh(this.data, nBack + nGrid + nSolid);
    for (let i = 0; i < 4; i++) {
      const [sx, sy] = MOTORS[i];
      const a = 0.15 + 0.6 * Math.min(Math.max(row[14 + i], 0) / PUSH_FULL, 1);
      const center = W([sx * ARM_D, sy * ARM_D, ROTOR_Z + 0.0002]);
      const up = mulMV(R, [0, 0, 1]);
      glass.disc(center, up, ROTOR_R * S, 32, [...c.disc, a]);
      glass.rim(center, up, ROTOR_R * S * 0.93, ROTOR_R * S, 32, [...c.disc, 0.9]);
    }
    // Nudged towards the camera, so it lies over the setpoint's guide where the two share the vertical.
    const toEye = scale(norm(sub(eye, this.camera.target)), 0.03);
    for (let k = 1; k < trail.length; k++) {
      const f0 = (k - 1) / trail.length, f1 = k / trail.length;
      glass.ribbon(add(trail[k - 1], toEye), add(trail[k], toEye), 0.022, eye, [...c.trail, 0.9 * f0],
        [...c.trail, 0.9 * f1]);
    }
    const nGlass = glass.n;

    this.device.queue.writeBuffer(this.vbuf, 0, this.data, 0, (nBack + nGrid + nSolid + nGlass) * FLOATS);
    this.device.queue.writeBuffer(this.ubuf, 0, this.viewProj());
    const enc = this.device.createCommandEncoder();
    const pass = enc.beginRenderPass({
      colorAttachments: [{
        view: this.msaa.createView(), resolveTarget: this.ctx.getCurrentTexture().createView(),
        clearValue: { r: c.clear[0], g: c.clear[1], b: c.clear[2], a: 1 }, loadOp: 'clear', storeOp: 'discard',
      }],
      depthStencilAttachment: { view: this.depth.createView(), depthClearValue: 1, depthLoadOp: 'clear',
        depthStoreOp: 'discard' },
    });
    pass.setBindGroup(0, this.bind);
    pass.setVertexBuffer(0, this.vbuf);
    let first = 0;
    for (const [pl, n] of [[this.pBack, nBack], [this.pGrid, nGrid], [this.pSolid, nSolid], [this.pGlass, nGlass]]) {
      if (n) { pass.setPipeline(pl); pass.draw(n, 1, first); }
      first += n;
    }
    pass.end();
    this.device.queue.submit([enc.finish()]);
  }

  eye() {
    const { target: t, azimuth: az, elevation: el, distance: d } = this.camera;
    return [t[0] + d * Math.cos(el) * Math.cos(az), t[1] + d * Math.cos(el) * Math.sin(az), t[2] + d * Math.sin(el)];
  }

  viewProj() {
    const [w, h] = this.size;
    // A narrow canvas (a phone) keeps the same width of scene by widening the vertical field of view.
    const aspect = w / h;
    const cam = this.camera;
    const fov = aspect < 1.1 ? 2 * Math.atan(Math.tan(cam.fov / 2) * 1.1 / aspect) : cam.fov;
    return mul4(perspective(fov, aspect, 0.1, 30), lookAt(this.eye(), cam.target, [0, 0, 1]));
  }

  destroy() {
    this.ro.disconnect();
    this.msaa?.destroy();
    this.depth?.destroy();
    this.vbuf.destroy();
    this.ubuf.destroy();
  }
}

/** Vertices written straight into the shared array from vertex `start` on. */
class Mesh {
  constructor(data, start) {
    this.d = data;
    this.start = start;
    this.n = 0;
  }
  v(p, c) {
    if (this.start + this.n >= CAP) return;
    const i = (this.start + this.n) * FLOATS;
    const d = this.d;
    d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2];
    d[i + 3] = c[0]; d[i + 4] = c[1]; d[i + 5] = c[2]; d[i + 6] = c[3] ?? 1;
    this.n++;
  }
  quad(a, b, c, d, col, col2 = col) {
    this.v(a, col); this.v(b, col); this.v(c, col2);
    this.v(a, col); this.v(c, col2); this.v(d, col2);
  }
  /** A flat disc of radius r about `normal`. */
  disc(center, normal, r, segs, col) {
    const [u, w] = basis(normal);
    for (let k = 0; k < segs; k++) {
      const a0 = (k / segs) * 2 * Math.PI, a1 = ((k + 1) / segs) * 2 * Math.PI;
      this.v(center, col);
      this.v(add(center, add(scale(u, r * Math.cos(a0)), scale(w, r * Math.sin(a0)))), col);
      this.v(add(center, add(scale(u, r * Math.cos(a1)), scale(w, r * Math.sin(a1)))), col);
    }
  }
  /** A thin annulus about `normal`, radii r0 < r1. */
  rim(center, normal, r0, r1, segs, col) {
    const [u, w] = basis(normal);
    const pt = (r, b) => add(center, add(scale(u, r * Math.cos(b)), scale(w, r * Math.sin(b))));
    for (let k = 0; k < segs; k++) {
      const b0 = (k / segs) * 2 * Math.PI, b1 = ((k + 1) / segs) * 2 * Math.PI;
      this.quad(pt(r0, b0), pt(r1, b0), pt(r1, b1), pt(r0, b1), col);
    }
  }
  /** A piece of a horizontal annulus. */
  arc(center, r0, r1, a0, a1, segs, col) {
    for (let k = 0; k < segs; k++) {
      const b0 = a0 + ((a1 - a0) * k) / segs, b1 = a0 + ((a1 - a0) * (k + 1)) / segs;
      const pt = (r, b) => [center[0] + r * Math.cos(b), center[1] + r * Math.sin(b), center[2]];
      this.quad(pt(r0, b0), pt(r1, b0), pt(r1, b1), pt(r0, b1), col);
    }
  }
  /** A flat strip from a to b, `width` m wide, turned to face the camera at `eye`. */
  ribbon(a, b, width, eye, ca, cb) {
    const dir = sub(b, a);
    if (Math.hypot(...dir) < 1e-6) return;
    const side = norm(cross(dir, sub(eye, a)));
    const o = scale(side, width / 2);
    this.quad(sub(a, o), add(a, o), add(b, o), sub(b, o), ca, cb);
  }
}

const lum = (rgb) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
const LIGHT = norm([0.35, -0.55, 0.85]);
function shade(col, n) {
  const k = 0.62 + 0.38 * Math.abs(dot(n, LIGHT));
  return [col[0] * k, col[1] * k, col[2] * k, 1];
}

/** Rotation matrix (rows) from a unit quaternion w, x, y, z, body to world. */
function quatMat(w, x, y, z) {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
}
function mulMV(m, v) { return [dot(m[0], v), dot(m[1], v), dot(m[2], v)]; }
function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function scale(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm(a) { return scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1)); }
function basis(n) {
  const u = norm(cross(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], n));
  return [u, cross(n, u)];
}

// Column-major 4x4 (element [col * 4 + row]), WebGPU clip depth [0, 1]. Adapted from molecular-dynamics.js's Mat4.
function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, far * nf, -1, 0, 0, far * near * nf, 0]);
}
function lookAt(eye, center, up) {
  const z = norm(sub(eye, center)), x = norm(cross(up, z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}
function mul4(a, b) {
  const r = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      r[col * 4 + row] = a[row] * b[col * 4] + a[4 + row] * b[col * 4 + 1] + a[8 + row] * b[col * 4 + 2] +
        a[12 + row] * b[col * 4 + 3];
    }
  }
  return r;
}
