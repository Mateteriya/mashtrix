// The telescope lens on the home page: every project is a saturn on its orbit.
// Orbit speed follows real activity from pulse.json, a halo means the site answers.
(function () {
  const canvas = document.querySelector("[data-observatory]");
  const data = window.__PF && window.__PF.projects;
  if (!canvas || !data) return;
  const ctx = canvas.getContext("2d");
  const base = document.body.dataset.base || "";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Brand palettes, same as the dealer saturns in Up&Down.
  const PAL = {
    gold: { body: ["#fffbeb", "#fbbf24", "#b45309"], ringOuter: "#a5f3fc", ringInner: "#fde68a", glow: "rgba(251,191,36,0.75)" },
    lavender: { body: ["#faf5ff", "#c084fc", "#6d28d9"], ringOuter: "#f0abfc", ringInner: "#ddd6fe", glow: "rgba(192,132,252,0.75)" },
    ice: { body: ["#ecfeff", "#5eead4", "#0f766e"], ringOuter: "#bae6fd", ringInner: "#a5f3fc", glow: "rgba(94,234,212,0.7)" },
  };

  const sprites = {};
  ["ufo", "comet", "rocket", "fox"].forEach((n) => {
    const img = new Image();
    img.src = `${base}img/mt-${n}.png`;
    sprites[n] = img;
  });

  let W = 0, H = 0, dpr = 1;
  const stars = Array.from({ length: 150 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.2 + 0.2, p: Math.random() * 6.28 }));
  const planets = data.map((d, i) => ({ ...d, angle: i * 2.399 + 0.6, ring: i, x: 0, y: 0, size: 0, depth: 1 }));
  let hover = null, pointer = null, last = performance.now(), t = 0;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = rect.width; H = rect.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function saturn(x, y, r, pal, tilt, alpha) {
    const big = r * 4;
    const ring = (half) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tilt);
      ctx.beginPath();
      ctx.rect(-big, half < 0 ? -big : 0, big * 2, big);
      ctx.clip();
      ctx.lineCap = "round";
      ctx.strokeStyle = pal.ringOuter;
      ctx.lineWidth = r * 0.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 2.05, r * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = pal.ringInner;
      ctx.lineWidth = r * 0.1;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.6, r * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = pal.glow;
    ctx.shadowBlur = r * 1.4;
    ring(-1);
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, pal.body[0]);
    g.addColorStop(0.38, pal.body[1]);
    g.addColorStop(1, pal.body[2]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ring(1);
    ctx.restore();
  }

  function layout() {
    const cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2;
    const n = planets.length;
    planets.forEach((p, i) => {
      const rx = R * (0.3 + (0.62 * i) / Math.max(1, n - 1));
      const ry = rx * 0.42;
      p.rx = rx; p.ry = ry;
      p.x = cx + Math.cos(p.angle) * rx;
      p.y = cy + Math.sin(p.angle) * ry;
      p.depth = 0.82 + 0.18 * Math.sin(p.angle);
      p.size = (R / 210) * (8 + p.mass * 9) * p.depth;
    });
    return { cx, cy, R };
  }

  function drawPlanet(p) {
    const pal = PAL[p.planet] || PAL.gold;
    if (p.live === true) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.2 + p.ring);
      ctx.save();
      ctx.strokeStyle = pal.glow;
      ctx.globalAlpha = 0.25 + pulse * 0.35;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (2.4 + pulse * 0.4), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    const grow = hover === p ? 1.18 : 1;
    saturn(p.x, p.y, p.size * grow, pal, -0.32, 0.55 + 0.45 * p.depth);
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    if (!reduce) planets.forEach((p) => (p.angle += dt * (0.04 + p.activity * 0.32) * (hover ? 0.25 : 1)));
    const { cx, cy, R } = layout();

    const bg = ctx.createRadialGradient(cx, cy * 0.9, R * 0.1, cx, cy, R * 1.1);
    bg.addColorStop(0, "#2a1650");
    bg.addColorStop(0.55, "#120a2a");
    bg.addColorStop(1, "#05030d");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    for (const s of stars) {
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(s.p + t * 0.8));
      ctx.fillStyle = "#fff7e6";
      ctx.beginPath();
      ctx.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (sprites.comet.complete && sprites.comet.naturalWidth) {
      const k = (t % 11) / 11;
      ctx.globalAlpha = Math.sin(k * Math.PI) * 0.9;
      ctx.drawImage(sprites.comet, W * (1.1 - k * 1.3), H * (0.08 + k * 0.3), R * 0.2, R * 0.2);
      ctx.globalAlpha = 1;
    }
    if (sprites.ufo.complete && sprites.ufo.naturalWidth) {
      ctx.drawImage(sprites.ufo, W * 0.1, H * 0.12 + Math.sin(t * 1.4) * 4, R * 0.17, R * 0.17);
    }
    if (sprites.fox.complete && sprites.fox.naturalWidth) {
      ctx.drawImage(sprites.fox, W * 0.76, H * 0.78 + Math.sin(t * 1.1 + 1) * 5, R * 0.17, R * 0.17);
    }

    ctx.save();
    ctx.setLineDash([3, 6]);
    ctx.strokeStyle = "rgba(255, 236, 200, 0.16)";
    planets.forEach((p) => {
      ctx.beginPath();
      ctx.ellipse(cx, cy, p.rx, p.ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.restore();

    const back = planets.filter((p) => Math.sin(p.angle) < 0).sort((a, b) => a.depth - b.depth);
    const front = planets.filter((p) => Math.sin(p.angle) >= 0).sort((a, b) => a.depth - b.depth);
    back.forEach(drawPlanet);

    const sun = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.13);
    sun.addColorStop(0, "#fffaf0");
    sun.addColorStop(0.35, "#ffd98a");
    sun.addColorStop(1, "rgba(255, 170, 60, 0)");
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.13, 0, Math.PI * 2);
    ctx.fill();

    front.forEach(drawPlanet);

    if (pointer) {
      const near = planets
        .map((p) => ({ p, d: Math.hypot(p.x - pointer.x, p.y - pointer.y) }))
        .filter((o) => o.d < o.p.size * 2.2)
        .sort((a, b) => a.d - b.d)[0];
      const next = near ? near.p : null;
      if (next && next !== hover) window.pfSound?.play("card_play", 0.4);
      hover = next;
    } else hover = null;
    canvas.style.cursor = hover ? "pointer" : "default";

    if (hover) {
      const title = hover.title, line = hover.line || "";
      ctx.font = "700 14px Manrope, sans-serif";
      const w1 = ctx.measureText(title).width;
      ctx.font = "12px Manrope, sans-serif";
      const w2 = ctx.measureText(line).width;
      const w = Math.max(w1, w2) + 22, h = line ? 44 : 28;
      let x = hover.x - w / 2, y = hover.y - hover.size * 2.2 - h;
      x = Math.max(6, Math.min(W - w - 6, x));
      if (y < 6) y = hover.y + hover.size * 2;
      ctx.fillStyle = "rgba(20, 10, 36, 0.88)";
      ctx.strokeStyle = "rgba(255, 217, 160, 0.6)";
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffe6b8";
      ctx.font = "700 14px Manrope, sans-serif";
      ctx.fillText(title, x + 11, y + 19);
      if (line) {
        ctx.fillStyle = "#cbb8e6";
        ctx.font = "12px Manrope, sans-serif";
        ctx.fillText(line, x + 11, y + 36);
      }
    }
    requestAnimationFrame(frame);
  }

  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  canvas.addEventListener("pointermove", (e) => (pointer = pos(e)));
  canvas.addEventListener("pointerleave", () => (pointer = null));
  let sunClicks = [];
  canvas.addEventListener("click", (e) => {
    pointer = pos(e);
    const near = planets.find((p) => Math.hypot(p.x - pointer.x, p.y - pointer.y) < p.size * 2.2);
    if (near) {
      window.pfSound?.play("trick_won", 0.4);
      setTimeout(() => (location.href = near.href), 160);
      return;
    }
    const R = Math.min(W, H) / 2;
    if (Math.hypot(pointer.x - W / 2, pointer.y - H / 2) < R * 0.13) {
      const now = performance.now();
      sunClicks = sunClicks.filter((x) => now - x < 700).concat(now);
      if (sunClicks.length >= 3) { sunClicks = []; window.pfOpenStudio?.(); }
    }
  });

  new ResizeObserver(resize).observe(canvas);
  resize();
  requestAnimationFrame(frame);
})();
