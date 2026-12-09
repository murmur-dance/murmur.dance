// The live trace (editorial/SIMS.md): one quantity of the run against time, with its target dashed, in canvas 2D.
// It follows editorial/FIGURES.md's marks: the series in --viz-s1, 2 px with round joins; the target as a dashed
// reference line in --viz-ink-2; text in ink colours; recessive gridlines; ticks at round values, units in the axis
// titles. The last `window` seconds scroll past. A sim may also name the zero line (`floor`) and mark moments with
// labelled vertical reference lines, dashed in --viz-ink-2 like the target (the throw marks when its motors start).

export class TracePlot {
  /**
   * @param opts { series, target, unit, axis, window, top, floor } labels, the time window in s, the lowest top of the
   *   y axis (default 2, in the plot's unit) and, if given, the label of the zero line in place of "0.0"
   */
  constructor(canvas, opts) {
    this.canvas = canvas;
    this.o = { window: 10, top: 2, ...opts };
    this.ctx = canvas.getContext('2d');
    this.colors = null;
    this.font = getComputedStyle(canvas).fontFamily || 'system-ui, sans-serif';
    this.onResize = null;
    this.ro = new ResizeObserver(() => { this.fit(); if (this.onResize) this.onResize(); });
    this.ro.observe(canvas);
    this.fit();
  }

  fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.canvas.width = Math.max(1, Math.round(this.w * dpr));
    this.canvas.height = Math.max(1, Math.round(this.h * dpr));
  }

  setPalette(p) {
    this.colors = { bg: p.bg.css, ink: p['viz-ink'].css, ink2: p['viz-ink-2'].css, grid: p['viz-grid'].css,
      axis: p['viz-axis'].css, s1: p['viz-s1'].css };
  }

  /**
   * `t`, `y` and `target` are equal-length arrays (oldest first); `now` is the run's time, s; `marks` are moments to
   * draw as labelled vertical lines, `[{ t, label }]`.
   */
  draw(t, y, target, now, marks = []) {
    const { ctx, w, h, dpr, colors: c, o } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const fs = w < 380 ? 12 : 13;
    ctx.font = `${fs}px ${this.font}`;
    const L = 40, R = 10, T = 30, B = 2 * fs + 14;
    const pw = Math.max(10, w - L - R), ph = Math.max(10, h - T - B);
    const t1 = Math.max(o.window, now), t0 = t1 - o.window;

    // y range: 0 up to `top` (2 m), or further if the run goes there, in half-metre steps.
    let top = o.top;
    for (let i = 0; i < y.length; i++) if (t[i] >= t0) top = Math.max(top, y[i], target[i]);
    top = Math.ceil(top * 2 - 1e-6) / 2;
    const tick = top > 4 ? 1 : 0.5;
    const X = (s) => L + ((s - t0) / o.window) * pw;
    const Y = (m) => T + ph - (m / top) * ph;

    ctx.lineWidth = 1;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    for (let m = 0; m <= top + 1e-6; m += tick) {
      ctx.strokeStyle = m === 0 ? c.axis : c.grid;
      line(ctx, L, Y(m), L + pw, Y(m));
      ctx.fillStyle = c.ink2;
      ctx.fillText(m === 0 && o.floor ? o.floor : m.toFixed(1), L - 6, Y(m));
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const step = pw < 260 ? 4 : 2;
    for (let s = Math.ceil(t0 / step) * step; s <= t1 + 1e-6; s += step) {
      ctx.strokeStyle = c.axis;
      line(ctx, X(s), T + ph, X(s), T + ph + 4);
      ctx.fillStyle = c.ink2;
      ctx.fillText(String(s), X(s), T + ph + 7);
    }
    ctx.textAlign = 'right';
    ctx.fillText('time, s', L + pw, T + ph + 7 + fs + 3);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`${o.axis}, ${o.unit}`, 4, 14);

    // Legend, top right: a short line beside ink text for each.
    ctx.textBaseline = 'middle';
    const legend = [[o.series, c.s1, []], [o.target, c.ink2, [5, 4]]];
    let lx = L + pw;
    for (let i = legend.length - 1; i >= 0; i--) {
      const [name, col, dash] = legend[i];
      const tw = ctx.measureText(name).width;
      lx -= tw;
      ctx.fillStyle = c.ink;
      ctx.fillText(name, lx, 10);
      lx -= 26;
      ctx.strokeStyle = col;
      ctx.lineWidth = i === 0 ? 2 : 1.5;
      ctx.setLineDash(dash);
      line(ctx, lx, 10, lx + 20, 10);
      ctx.setLineDash([]);
      lx -= 14;
    }

    // Clip to the plot area, then the marks, the target (dashed, stepped) and the trace.
    ctx.save();
    ctx.beginPath();
    ctx.rect(L, T - 4, pw, ph + 8);
    ctx.clip();
    const shown = marks.filter((m) => m.t >= t0 && m.t <= t1);
    ctx.strokeStyle = c.ink2;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    for (const m of shown) line(ctx, X(m.t), T, X(m.t), T + ph);
    ctx.setLineDash([]);
    let i0 = 0;
    while (i0 < t.length - 1 && t[i0 + 1] < t0) i0++;
    if (t.length > 1) {
      ctx.strokeStyle = c.ink2;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(X(t[i0]), Y(target[i0]));
      for (let i = i0 + 1; i < t.length; i++) {
        if (target[i] !== target[i - 1]) ctx.lineTo(X(t[i]), Y(target[i - 1]));
        ctx.lineTo(X(t[i]), Y(target[i]));
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = c.s1;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(X(t[i0]), Y(y[i0]));
      for (let i = i0 + 1; i < t.length; i++) ctx.lineTo(X(t[i]), Y(y[i]));
      ctx.stroke();
    }
    ctx.restore();

    // Each mark's label at the top of its line, over a halo of the background in case the trace passes under it.
    if (shown.length) {
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4;
      ctx.strokeStyle = c.bg;
      ctx.fillStyle = c.ink2;
      for (const m of shown) {
        ctx.strokeText(m.label, X(m.t) + 4, T + 2);
        ctx.fillText(m.label, X(m.t) + 4, T + 2);
      }
      ctx.restore();
    }
  }

  destroy() {
    this.ro.disconnect();
  }
}

function line(ctx, x0, y0, x1, y1) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}
