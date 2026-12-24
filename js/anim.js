/* MCFX — анимации интерфейса: появление блоков, волны клика, счётчики, частицы, переходы */

(function () {
  const reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const finePointer = !!(window.matchMedia && window.matchMedia("(pointer: fine)").matches);

  const FX = {};
  window.MCFX = FX;

  /* ---------- 1. Появление блоков (скролл / рендер) ---------- */
  const REVEAL_SEL = [
    ".card", ".chip", ".stat-chip", ".footer-col", ".step", ".submit-card",
    ".controls", ".modal-section", ".review", ".tg-item", ".vk-post", ".vk-photo",
    ".vk-composer", ".vk-empty-card", ".vk-comment", ".tg-comment", ".empty",
    ".hero h2", ".hero p", ".hero-badges", ".page-banner h2", ".page-banner p",
    ".howto", ".menu-item",
  ].join(",");

  const io =
    "IntersectionObserver" in window
      ? new IntersectionObserver(
          (entries) => {
            for (const e of entries) {
              if (!e.isIntersecting) continue;
              const el = e.target;
              io.unobserve(el);
              el.classList.add("fx-in");
              const delay = parseFloat(el.style.getPropertyValue("--fx-d")) || 0;
              setTimeout(() => fxCleanup(el), 700 + delay);
            }
          },
          { rootMargin: "0px 0px -6% 0px", threshold: 0.05 }
        )
      : null;

  function fxCleanup(el) {
    el.classList.remove("fx", "fx-card", "fx-in", "fx-slide-l", "fx-zoom");
    el.style.removeProperty("--fx-d");
  }

  function markInstant(el) {
    el.dataset.fxDone = "1";
    el.classList.add(el.classList.contains("card") ? "fx-card" : "fx", "fx-in");
  }

  function prep(el, delayMs) {
    el.dataset.fxDone = "1";
    el.classList.add(el.classList.contains("card") ? "fx-card" : "fx");
    if (el.matches(".tg-item, .menu-item")) el.classList.add("fx-slide-l");
    else if (el.matches(".vk-photo, .stat-chip, .empty .big")) el.classList.add("fx-zoom");
    if (delayMs) el.style.setProperty("--fx-d", delayMs + "ms");
    if (!io) {
      el.classList.add("fx-in");
      return;
    }
    io.observe(el);
    // Страховка: если наблюдатель не сработал для уже видимого блока — показать его
    setTimeout(() => {
      if (el.classList.contains("fx-in") || !el.isConnected) return;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.bottom > 0 && r.top < (window.innerHeight || 0)) {
        el.classList.add("fx-in");
        setTimeout(() => fxCleanup(el), 700 + delayMs);
      }
    }, 650);
  }

  function scan(root) {
    if (!root || root.nodeType !== 1 || reduce) return;
    const els = [];
    if (root.matches(REVEAL_SEL)) els.push(root);
    if (root.querySelectorAll) els.push.apply(els, root.querySelectorAll(REVEAL_SEL));
    if (!els.length) return;

    const hosts = new Set();
    els.forEach((el, i) => {
      if (el.dataset.fxDone) return;
      const host = el.parentElement;
      // Повторный рендер в тот же контейнер (поиск, лайк, поллинг) — без анимации, чтобы не мерцало
      const instant = host && host.dataset && host.dataset.fxReady === "1";
      if (host) hosts.add(host);
      if (instant) {
        markInstant(el);
        return;
      }
      const bulk = els.length >= 8;
      prep(el, bulk ? Math.min(i, 12) * 45 : Math.min(i, 4) * 40);
    });
    hosts.forEach((h) => {
      h.dataset.fxReady = "1";
    });
  }

  const mo = new MutationObserver((muts) => {
    for (const m of muts) {
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.classList && n.classList.contains("fx-ripple")) continue;
        scan(n);
      }
    }
  });

  /* ---------- 2. Волна от клика ---------- */
  const RIPPLE_SEL =
    ".btn, .chip, .icon-btn, .menu-btn, .vk-like, .vk-cbtn, .vk-publish, .vk-attach, .vk-nav, " +
    ".tg-folders button, .msng-name, .tg-msg-cbtn, .menu-item";

  document.addEventListener(
    "pointerdown",
    (e) => {
      if (reduce) return;
      const el = e.target.closest && e.target.closest(RIPPLE_SEL);
      if (!el) return;
      const r = el.getBoundingClientRect();
      const size = Math.max(r.width, r.height) * 1.7;
      const span = document.createElement("span");
      span.className = "fx-ripple";
      span.style.width = span.style.height = size + "px";
      span.style.left = e.clientX - r.left - size / 2 + "px";
      span.style.top = e.clientY - r.top - size / 2 + "px";
      el.appendChild(span);
      setTimeout(() => span.remove(), 640);
    },
    { passive: true }
  );

  /* ---------- 3. Анимированный счётчик ---------- */
  FX.countTo = function (el, to) {
    if (!el) return;
    const target = Number(to) || 0;
    const from = Number(el.dataset.fxVal !== undefined ? el.dataset.fxVal : el.textContent) || 0;
    el.dataset.fxVal = String(target);
    if (reduce || from === target) {
      el.textContent = String(target);
      return;
    }
    const t0 = performance.now();
    const dur = 700;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      el.textContent = String(Math.round(from + (target - from) * eased));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  /* ---------- 4. Частицы в hero + подсветка за курсором ---------- */
  function heroFX() {
    const hero = document.querySelector(".hero");
    if (!hero || reduce || hero.querySelector(".hero-fx")) return;
    const layer = document.createElement("div");
    layer.className = "hero-fx";
    layer.setAttribute("aria-hidden", "true");
    const glyphs = ["🧱", "▦", "✦", "◈", "▣", "🟩"];
    let html = "";
    for (let i = 0; i < 14; i++) {
      const left = (Math.random() * 96 + 2).toFixed(1);
      const size = (10 + Math.random() * 16).toFixed(0);
      const dur = (9 + Math.random() * 13).toFixed(1);
      const delay = (-Math.random() * dur).toFixed(1);
      const drift = (Math.random() * 80 - 40).toFixed(0);
      html += `<span style="left:${left}%;font-size:${size}px;animation-duration:${dur}s;animation-delay:${delay}s;--drift:${drift}px">${glyphs[i % glyphs.length]}</span>`;
    }
    layer.innerHTML = html;
    hero.appendChild(layer);

    if (finePointer) {
      hero.addEventListener("pointermove", (e) => {
        const r = hero.getBoundingClientRect();
        hero.style.setProperty("--mx", (((e.clientX - r.left) / r.width) * 100).toFixed(1) + "%");
        hero.style.setProperty("--my", (((e.clientY - r.top) / r.height) * 100).toFixed(1) + "%");
      });
    }
  }

  /* ---------- 5. Лёгкий наклон карточек за курсором ---------- */
  function tilt() {
    if (reduce || !finePointer) return;
    let cur = null;
    const reset = () => {
      if (!cur) return;
      cur.style.removeProperty("--rx");
      cur.style.removeProperty("--ry");
    };
    document.addEventListener("pointerover", (e) => {
      const c = e.target.closest && e.target.closest(".card");
      if (c === cur) return;
      reset();
      cur = c || null;
    });
    document.addEventListener(
      "pointermove",
      (e) => {
        if (!cur) return;
        const r = cur.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        cur.style.setProperty("--ry", (px * 6).toFixed(2) + "deg");
        cur.style.setProperty("--rx", (-py * 6).toFixed(2) + "deg");
      },
      { passive: true }
    );
    document.addEventListener("pointerout", (e) => {
      if (cur && !cur.contains(e.relatedTarget)) {
        reset();
        cur = null;
      }
    });
  }

  /* ---------- 6. Полоса прогресса скролла ---------- */
  function progressBar() {
    if (reduce || document.querySelector(".fx-progress")) return;
    const bar = document.createElement("div");
    bar.className = "fx-progress";
    bar.setAttribute("aria-hidden", "true");
    document.body.appendChild(bar);
    let raf = 0;
    const upd = () => {
      raf = 0;
      const h = document.documentElement.scrollHeight - window.innerHeight;
      const k = h > 20 ? Math.min(1, Math.max(0, window.scrollY / h)) : 0;
      bar.style.transform = "scaleX(" + k.toFixed(4) + ")";
      bar.style.opacity = k > 0.002 ? "1" : "0";
    };
    window.addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(upd); }, { passive: true });
    window.addEventListener("resize", upd);
    upd();
  }

  /* ---------- 7. Плавные переходы между страницами ---------- */
  function pageTransitions() {
    if (reduce) return;
    document.body.classList.add("fx-page-in");
    document.addEventListener("click", (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest && e.target.closest("a[href]");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const href = a.getAttribute("href");
      if (!href || href.startsWith("#")) return;
      let url;
      try {
        url = new URL(href, location.href);
      } catch {
        return;
      }
      if (url.origin !== location.origin) return;
      if (url.href === location.href) return;
      if (url.pathname === location.pathname && url.search === location.search && url.hash) return;
      e.preventDefault();
      document.body.classList.add("fx-leave");
      setTimeout(() => { location.href = url.href; }, 170);
    });
    window.addEventListener("pageshow", (e) => {
      if (e.persisted) document.body.classList.remove("fx-leave");
    });
  }

  /* ---------- 8. Всплеск эмодзи (лайк) ---------- */
  FX.burst = function (el, glyph) {
    if (!el || reduce) return;
    const r = el.getBoundingClientRect();
    const box = document.createElement("div");
    box.className = "fx-burst";
    box.setAttribute("aria-hidden", "true");
    box.style.left = r.left + r.width / 2 + "px";
    box.style.top = r.top + r.height / 2 + "px";
    for (let i = 0; i < 7; i++) {
      const s = document.createElement("span");
      const ang = ((-150 + Math.random() * 120) * Math.PI) / 180;
      const dist = 38 + Math.random() * 48;
      s.textContent = glyph || "❤️";
      s.style.setProperty("--dx", (Math.cos(ang) * dist).toFixed(1) + "px");
      s.style.setProperty("--dy", (Math.sin(ang) * dist).toFixed(1) + "px");
      s.style.setProperty("--rot", (Math.random() * 90 - 45).toFixed(0) + "deg");
      s.style.fontSize = (10 + Math.random() * 8).toFixed(0) + "px";
      s.style.animationDelay = i * 22 + "ms";
      box.appendChild(s);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 1100);
  };

  /* ---------- 9. Конфетти (успешная публикация) ---------- */
  FX.confetti = function (n) {
    if (reduce) return;
    const box = document.createElement("div");
    box.className = "fx-confetti";
    box.setAttribute("aria-hidden", "true");
    const colors = ["#46d97c", "#5aa9e6", "#e8a33d", "#b57edc", "#e25563", "#8bd54f"];
    const total = n || 46;
    for (let i = 0; i < total; i++) {
      const d = document.createElement("i");
      d.style.left = (Math.random() * 100).toFixed(1) + "%";
      d.style.background = colors[i % colors.length];
      d.style.animationDuration = (1.6 + Math.random() * 1.4).toFixed(2) + "s";
      d.style.animationDelay = (Math.random() * 0.25).toFixed(2) + "s";
      d.style.setProperty("--d", (Math.random() * 90 - 45).toFixed(0) + "px");
      d.style.width = (5 + Math.random() * 6).toFixed(0) + "px";
      d.style.height = (6 + Math.random() * 8).toFixed(0) + "px";
      box.appendChild(d);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 3800);
  };

  /* ---------- Запуск ---------- */
  function init() {
    heroFX();
    progressBar();
    pageTransitions();
    tilt();
    scan(document.body);
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
