// Mechtaster-style dilemmas: each answer adds tag weights, cards re-sort by score.
(function () {
  const root = document.querySelector("[data-dilemmas]");
  if (!root) return;
  const grid = root.querySelector("[data-project-grid]");
  const advice = root.querySelector("[data-advice]");
  const reset = root.querySelector("[data-dilemma-reset]");
  const cards = [...grid.children];
  const KEY = "pf-dilemmas";
  const answers = JSON.parse(sessionStorage.getItem(KEY) || "{}");
  const adviceRules = (window.__PF && window.__PF.dilemmas) || [];

  function apply(animate) {
    const weights = {};
    Object.values(answers).forEach((tags) => Object.entries(tags).forEach(([t, w]) => (weights[t] = (weights[t] || 0) + w)));
    const any = Object.keys(answers).length > 0;
    const first = new Map(cards.map((c) => [c, c.getBoundingClientRect()]));
    const scored = cards
      .map((c) => ({ c, score: c.dataset.tags.split(",").reduce((s, t) => s + (weights[t] || 0), 0), order: +c.dataset.order }))
      .sort((a, b) => (any ? b.score - a.score : 0) || a.order - b.order);
    const top = scored[0]?.score || 0;
    scored.forEach(({ c, score }, i) => {
      grid.appendChild(c);
      c.classList.toggle("is-match", any && score > 0 && score >= top * 0.6 && i < 3);
    });
    if (animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      cards.forEach((c) => {
        const a = first.get(c), b = c.getBoundingClientRect();
        const dx = a.left - b.left, dy = a.top - b.top;
        if (dx || dy) c.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.2,.8,.2,1)" });
      });
    }
    root.querySelectorAll("[data-question]").forEach((fs) => {
      fs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(answers[fs.dataset.question] === JSON.parse(b.dataset.tags) || JSON.stringify(answers[fs.dataset.question]) === b.dataset.tags)));
    });
    const rule = adviceRules.find((r) => weights[r.when] > 0);
    advice.hidden = !rule;
    if (rule) advice.innerHTML = `${rule.text} <a href="${rule.href}">Перейти</a>`;
    reset.hidden = !any;
  }

  root.addEventListener("click", (e) => {
    const b = e.target.closest(".dilemma-option");
    if (!b) return;
    answers[b.closest("[data-question]").dataset.question] = JSON.parse(b.dataset.tags);
    sessionStorage.setItem(KEY, JSON.stringify(answers));
    window.pfSound?.play("bid_place", 0.4);
    apply(true);
  });
  reset.addEventListener("click", () => {
    Object.keys(answers).forEach((k) => delete answers[k]);
    sessionStorage.removeItem(KEY);
    apply(true);
  });
  apply(false);
})();
