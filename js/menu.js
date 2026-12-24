/* Меню со всеми вкладками + плавное скрытие шапки при скролле вниз */

(function () {
  const TYPES = [
    ["all", "Все типы"], ["mod", "🔧 Моды"], ["map", "🗺️ Карты"], ["datapack", "📜 Датапаки"],
    ["texturepack", "🎨 Текстур-паки"], ["shader", "✨ Шейдеры"], ["other", "📦 Другое"],
  ];
  const CATS = [
    ["all", "Все темы"], ["survival", "🏕️ Выживание"], ["creative", "🧱 Креатив"], ["weapons", "⚔️ Оружие"],
    ["tech", "⚙️ Техника"], ["magic", "🔮 Магия"], ["adventure", "🗺️ Приключения"], ["minigames", "🎮 Мини-игры"],
    ["other", "📦 Другое"],
  ];

  function buildOverlay() {
    const el = document.createElement("div");
    el.className = "menu-overlay";
    el.id = "menu-overlay";
    el.innerHTML = `
      <aside class="menu-panel" role="dialog" aria-label="Меню">
        <div class="menu-head">
          <span class="menu-title">☰ Меню</span>
          <button class="menu-close" id="menu-close" type="button" aria-label="Закрыть">✕</button>
        </div>
        <div class="menu-scroll">
          <div class="menu-section">
            <div class="menu-label">Разделы</div>
            <a class="menu-item" href="./">🏠 Каталог</a>
            <a class="menu-item" href="./messenger.html">💬 Мессенджер</a>
            <a class="menu-item" href="./submit.html">➕ Загрузить проект</a>
          </div>
          <div class="menu-section">
            <div class="menu-label">Типы проектов</div>
            ${TYPES.map(([k, v]) => `<a class="menu-item" data-type="${k}" href="./?type=${k}">${v}</a>`).join("")}
          </div>
          <div class="menu-section">
            <div class="menu-label">Темы</div>
            ${CATS.map(([k, v]) => `<a class="menu-item" data-cat="${k}" href="./?cat=${k}">${v}</a>`).join("")}
          </div>
        </div>
      </aside>`;
    document.body.appendChild(el);
    return el;
  }

  document.addEventListener("DOMContentLoaded", () => {
    const overlay = buildOverlay();
    const btn = document.getElementById("menu-btn");

    const open = () => {
      overlay.classList.add("open");
      if (btn) btn.setAttribute("aria-expanded", "true");
      document.body.style.overflow = "hidden";
    };
    const close = () => {
      overlay.classList.remove("open");
      if (btn) btn.setAttribute("aria-expanded", "false");
      document.body.style.overflow = "";
    };

    if (btn) btn.addEventListener("click", () => (overlay.classList.contains("open") ? close() : open()));
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
    overlay.querySelector("#menu-close").addEventListener("click", close);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

    overlay.querySelectorAll("[data-type],[data-cat]").forEach((a) =>
      a.addEventListener("click", (e) => {
        if (!window.MCFilter) return; // не на главной — пусть переходит по ссылке
        e.preventDefault();
        if (a.dataset.type !== undefined) window.MCFilter.setType(a.dataset.type);
        if (a.dataset.cat !== undefined) window.MCFilter.setCategory(a.dataset.cat);
        close();
        const controls = document.querySelector(".controls");
        if (controls) controls.scrollIntoView({ behavior: "smooth", block: "start" });
      })
    );
  });

  // Плавное скрытие шапки при скролле вниз и возврат при скролле вверх
  let lastY = window.scrollY;
  let hidden = false;
  window.addEventListener(
    "scroll",
    () => {
      const header = document.querySelector(".site-header");
      if (!header) return;
      const y = window.scrollY;
      const dy = y - lastY;
      if (!hidden && y > 90 && dy > 6) {
        header.classList.add("header-hidden");
        hidden = true;
      } else if (hidden && (dy < -6 || y <= 60)) {
        header.classList.remove("header-hidden");
        hidden = false;
      }
      lastY = y;
    },
    { passive: true }
  );
})();