// Hidden studio: a two-octave keyboard on the Up&Down synth voices.
(function () {
  const FIRST = 60, LAST = 84;
  const LOWER = "zsxdcvgbhnjm,";
  const UPPER = "q2w3er5t6y7ui";
  const BLACK = new Set([1, 3, 6, 8, 10]);
  let dialog, voice = "rhodes";
  const held = new Set();

  function build() {
    dialog = document.createElement("dialog");
    dialog.className = "studio";
    dialog.setAttribute("aria-label", "Студия");
    const keys = [];
    for (let m = FIRST; m <= LAST; m++) {
      const black = BLACK.has(m % 12);
      keys.push(`<button type="button" class="key${black ? " key--black" : ""}" data-midi="${m}" aria-label="нота ${m}"></button>`);
    }
    dialog.innerHTML = `
      <div class="studio-head">
        <strong>Студия</strong>
        <div class="studio-voices" role="group" aria-label="Инструмент">
          <button type="button" class="tool" data-voice="rhodes" aria-pressed="true">Rhodes</button>
          <button type="button" class="tool" data-voice="bell" aria-pressed="false">Колокольчики</button>
        </div>
        <button type="button" class="tool" data-close aria-label="Закрыть">×</button>
      </div>
      <div class="keyboard">${keys.join("")}</div>
      <p class="studio-note">Звук рассчитывается теми же формулами, что в студии Up&amp;Down. Клавиши Z–M и Q–I на клавиатуре тоже играют.</p>`;
    document.body.appendChild(dialog);

    const press = (el) => {
      if (!el) return;
      window.pfSound.note(Number(el.dataset.midi), voice, 0.8);
      el.classList.add("is-down");
      setTimeout(() => el.classList.remove("is-down"), 160);
    };
    dialog.querySelector(".keyboard").addEventListener("pointerdown", (e) => {
      const k = e.target.closest(".key");
      if (k) { e.preventDefault(); press(k); }
    });
    dialog.querySelector(".keyboard").addEventListener("pointerover", (e) => {
      if (e.buttons === 1) press(e.target.closest(".key"));
    });
    dialog.addEventListener("click", (e) => {
      const v = e.target.closest("[data-voice]");
      if (v) {
        voice = v.dataset.voice;
        dialog.querySelectorAll("[data-voice]").forEach((b) => b.setAttribute("aria-pressed", String(b === v)));
      }
      if (e.target.closest("[data-close]") || e.target === dialog) dialog.close();
    });
    dialog.addEventListener("keydown", (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      let i = LOWER.indexOf(k), midi = -1;
      if (i >= 0) midi = FIRST + i;
      else if ((i = UPPER.indexOf(k)) >= 0) midi = FIRST + 12 + i;
      if (midi < FIRST || midi > LAST || held.has(k)) return;
      held.add(k);
      press(dialog.querySelector(`[data-midi="${midi}"]`));
    });
    dialog.addEventListener("keyup", (e) => held.delete(e.key.toLowerCase()));
  }

  window.pfStudio = {
    open() {
      if (!dialog) build();
      if (!dialog.open) dialog.showModal();
      window.pfSound.play("exact_south", 0.45, true);
    },
  };
})();
