(function () {
  const base = document.body.dataset.base || "";
  const sound = window.pfSound;

  // ---- navigation ----
  const toggle = document.querySelector("[data-nav-toggle]");
  const links = document.querySelector("[data-nav-links]");
  if (toggle && links) {
    toggle.addEventListener("click", () => {
      const open = links.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });
  }

  // ---- sound toggle ----
  const soundBtn = document.querySelector("[data-sound-toggle]");
  const syncSound = () => soundBtn && soundBtn.setAttribute("aria-pressed", String(sound.enabled()));
  syncSound();
  soundBtn?.addEventListener("click", () => {
    sound.set(!sound.enabled());
    syncSound();
    if (sound.enabled()) sound.note(72, "bell", 0.6);
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest(".btn, .more, .nav-links a, .tool:not([data-sound-toggle])")) sound.play("ui_tap", 0.35);
  });

  // ---- authorship layer + paragraph history ----
  const LAYER = "pf-layer";
  const layerBtn = document.querySelector("[data-layer-toggle]");
  const setLayer = (on) => {
    document.body.classList.toggle("layer-on", on);
    layerBtn?.setAttribute("aria-pressed", String(on));
    localStorage.setItem(LAYER, on ? "1" : "0");
  };
  const fromUrl = new URLSearchParams(location.search).get("layer");
  setLayer(fromUrl !== null ? fromUrl === "1" : localStorage.getItem(LAYER) === "1");
  layerBtn?.addEventListener("click", () => setLayer(!document.body.classList.contains("layer-on")));

  const fmt = (iso) =>
    new Intl.DateTimeFormat("ru", { day: "numeric", month: "long", year: "numeric" }).format(new Date(iso)).replace(" г.", "");
  const plural = (n, one, few, many) => {
    const a = n % 10, b = n % 100;
    return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
  };
  const tip = document.createElement("div");
  tip.className = "history-tip";
  tip.hidden = true;
  document.body.appendChild(tip);
  let tipFor = null;
  document.addEventListener("mouseover", (e) => {
    if (!document.body.classList.contains("layer-on")) return;
    const el = e.target.closest("[data-born]");
    if (!el || el === tipFor) return;
    tipFor = el;
    const edits = Number(el.dataset.edits);
    tip.textContent =
      `Написано ${fmt(el.dataset.born)}` +
      (edits ? ` · правлено ${fmt(el.dataset.edited)} · ${edits} ${plural(edits, "правка", "правки", "правок")}` : " · без правок");
    const r = el.getBoundingClientRect();
    tip.style.left = `${Math.max(8, r.left + window.scrollX)}px`;
    tip.style.top = `${r.top + window.scrollY - 30}px`;
    tip.hidden = false;
  });
  document.addEventListener("mouseout", (e) => {
    if (tipFor && !tipFor.contains(e.relatedTarget)) { tip.hidden = true; tipFor = null; }
  });

  // ---- secret gesture: triple click or long press on a saturn mark ----
  let studioLoading = false;
  function openStudio() {
    if (window.pfStudio) return window.pfStudio.open();
    if (studioLoading) return;
    studioLoading = true;
    const s = document.createElement("script");
    s.src = `${base}js/studio.js`;
    s.onload = () => window.pfStudio.open();
    document.body.appendChild(s);
  }
  window.pfOpenStudio = openStudio;

  document.querySelectorAll("[data-secret]").forEach((el) => {
    let clicks = [], pressTimer = 0;
    el.addEventListener("click", (e) => {
      const now = performance.now();
      clicks = clicks.filter((t) => now - t < 700).concat(now);
      if (clicks.length >= 3) { clicks = []; e.preventDefault(); openStudio(); }
    });
    el.addEventListener("pointerdown", () => { pressTimer = setTimeout(openStudio, 700); });
    ["pointerup", "pointerleave", "pointercancel"].forEach((t) => el.addEventListener(t, () => clearTimeout(pressTimer)));
  });
})();
