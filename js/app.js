/* Каталог проектов Minecraft: моды, карты, датапаки и др. (API — Cloudflare Worker) */

const API = "https://mcmods-api.cesstudio.workers.dev";

const CATEGORIES = {
  all: "Все темы",
  survival: "🏕️ Выживание",
  creative: "🧱 Креатив",
  weapons: "⚔️ Оружие",
  tech: "⚙️ Техника",
  magic: "🔮 Магия",
  adventure: "🗺️ Приключения",
  minigames: "🎮 Мини-игры",
  other: "📦 Другое",
};

const TYPES = {
  all: "Все типы",
  mod: "Моды",
  map: "Карты",
  datapack: "Датапаки",
  texturepack: "Текстур-паки",
  shader: "Шейдеры",
  other: "Другое",
};

const TYPE_LABEL = {
  mod: "мод",
  map: "карта",
  datapack: "датапак",
  texturepack: "текстур-пак",
  shader: "шейдеры",
  other: "другое",
};

const state = {
  projects: [],
  search: "",
  category: "all",
  type: "all",
  view: "grid",
};

const $ = (sel) => document.querySelector(sel);

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

async function loadProjects() {
  try {
    const res = await fetch(API + "/api/projects", { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    state.projects = Array.isArray(data.projects) ? data.projects : [];
  } catch (e) {
    console.error("API failed, fallback:", e);
    try {
      const res = await fetch("./projects.json", { cache: "no-store" });
      state.projects = await res.json();
    } catch (e2) {
      state.projects = [];
    }
  }
  renderFilters();
  render();
}

function renderFilters() {
  const catBox = $("#cat-chips");
  catBox.innerHTML = Object.entries(CATEGORIES)
    .map(([k, v]) => `<button class="chip ${k === state.category ? "active" : ""}" data-cat="${k}">${v}</button>`)
    .join("");

  const typeBox = $("#type-chips");
  typeBox.innerHTML = Object.entries(TYPES)
    .map(([k, v]) => `<button class="chip ${k === state.type ? "active" : ""}" data-type="${k}">${v}</button>`)
    .join("");

  catBox.querySelectorAll(".chip").forEach((b) =>
    b.addEventListener("click", () => {
      state.category = b.dataset.cat;
      renderFilters();
      render();
    })
  );
  typeBox.querySelectorAll(".chip").forEach((b) =>
    b.addEventListener("click", () => {
      state.type = b.dataset.type;
      renderFilters();
      render();
    })
  );
}

function filtered() {
  const q = state.search.trim().toLowerCase();
  return state.projects.filter((p) => {
    const catOk = state.category === "all" || p.category === state.category;
    const typeOk = state.type === "all" || (p.type || "mod") === state.type;
    if (!catOk || !typeOk) return false;
    if (!q) return true;
    const hay = [p.title, p.author, p.description, p.mcVersion, p.version].join(" ").toLowerCase();
    return hay.includes(q);
  });
}

function coverHTML(p) {
  const shot = Array.isArray(p.screenshots) && p.screenshots[0];
  if (shot) {
    return `<div class="card-head has-cover" style="background-image:url('${esc(shot)}')">
      <div class="card-cover-shade"></div>
    </div>`;
  }
  return `<div class="card-head">
      <div class="card-grid-bg"></div>
      <span class="emoji">${esc(p.icon || "📦")}</span>
    </div>`;
}

function cardHTML(p) {
  const type = p.type || "mod";
  const sampleBadge = p.sample ? `<span class="badge sample">пример</span>` : "";
  return `
  <article class="card" data-id="${esc(p.id)}" tabindex="0">
    ${coverHTML(p)}
    <div class="card-body">
      <div class="card-top">
        <span class="card-cat">${CATEGORIES[p.category] || "Другое"}</span>
        <span class="badge ${type}">${TYPE_LABEL[type] || "мод"}</span>
      </div>
      <h3 class="card-title">${esc(p.title)}</h3>
      <p class="card-desc">${esc(p.description)}</p>
      <div class="card-meta">
        <span>⛏️ ${esc(p.mcVersion || "?")}</span>
        <span>🏷️ v${esc(p.version || "—")}</span>
      </div>
      <div class="card-footer">
        <span class="author">от <b>${esc(p.author || "—")}</b> ${sampleBadge}</span>
        <button class="btn btn-download btn-tiny" data-act="download">Скачать</button>
      </div>
    </div>
  </article>`;
}

function rowHTML(p) {
  const type = p.type || "mod";
  const sampleBadge = p.sample ? `<span class="badge sample">пример</span>` : "";
  const shot = Array.isArray(p.screenshots) && p.screenshots[0];
  const iconHtml = shot
    ? `<img src="${esc(shot)}" alt="" style="width:64px;height:64px;object-fit:cover;border-radius:8px;flex-shrink:0;" />`
    : `<div style="font-size:34px; flex-shrink:0;">${esc(p.icon || "📦")}</div>`;
  return `
  <article class="card" data-id="${esc(p.id)}" tabindex="0">
    <div class="card-body" style="flex-direction:row; align-items:center; gap:16px;">
      ${iconHtml}
      <div style="flex:1; min-width:0;">
        <div class="card-top">
          <span class="card-cat">${CATEGORIES[p.category] || "Другое"} · <span class="badge ${type}">${TYPE_LABEL[type] || "мод"}</span></span>
          <span style="display:inline-flex; gap:8px;">${sampleBadge}</span>
        </div>
        <h3 class="card-title" style="margin-top:4px;">${esc(p.title)}</h3>
        <p class="card-desc" style="-webkit-line-clamp:2;">${esc(p.description)}</p>
        <div class="card-meta" style="margin-top:6px;">
          <span>⛏️ ${esc(p.mcVersion || "?")}</span>
          <span>🏷️ v${esc(p.version || "—")}</span>
          <span>👤 ${esc(p.author || "—")}</span>
        </div>
      </div>
      <button class="btn btn-download btn-tiny" data-act="download" style="flex-shrink:0;">Скачать</button>
    </div>
  </article>`;
}

function render() {
  const list = filtered();
  const wrap = $("#projects");
  const count = $("#count");

  if (window.MCFX && MCFX.countTo) MCFX.countTo(count, state.projects.length);
  else count.textContent = state.projects.length;

  if (!list.length) {
    wrap.innerHTML =
      '<div class="empty"><div class="big">🕸️</div><h3>Ничего не найдено</h3><p>Попробуй изменить фильтры или поиск. А может, именно твой проект заполнит эту пустоту?</p></div>';
    return;
  }

  wrap.className = "grid" + (state.view === "list" ? " grid-cards" : "");
  wrap.innerHTML = list.map(state.view === "list" ? rowHTML : cardHTML).join("");

  wrap.querySelectorAll(".card").forEach((card) => {
    const open = () => openModal(state.projects.find((p) => p.id === card.dataset.id));
    card.addEventListener("click", (e) => {
      if (e.target.closest("[data-act=download]")) return;
      open();
    });
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
    });
  });

  wrap.querySelectorAll("[data-act=download]").forEach((btn) =>
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      downloadProject(state.projects.find((p) => p.id === btn.closest(".card").dataset.id));
    })
  );
}

function downloadProject(p) {
  if (p.sample || !p.downloadUrl) {
    toast("Это пример проекта. Реальный файл появится, когда его зальют.");
    return;
  }
  window.open(p.downloadUrl, "_blank", "noopener");
}

function stars(rating) {
  const r = Math.max(1, Math.min(5, Math.round(Number(rating) || 5)));
  return "★".repeat(r) + "☆".repeat(5 - r);
}

function reviewHTML(rv) {
  const date = rv.createdAt ? new Date(rv.createdAt).toLocaleDateString("ru-RU") : "";
  return `
    <div class="review">
      <div class="review-head">
        <b>${esc(rv.author || "Аноним")}</b>
        <span class="review-stars" title="${rv.rating || 5}/5">${stars(rv.rating)}</span>
        <span class="review-date">${date}</span>
      </div>
      <p class="review-text">${esc(rv.text)}</p>
    </div>`;
}

function openModal(p) {
  if (!p) return;
  const type = p.type || "mod";
  const shots = Array.isArray(p.screenshots) ? p.screenshots.filter(Boolean) : [];
  const canDownload = !p.sample && !!p.downloadUrl;

  const gallery = shots.length
    ? `<div class="modal-gallery">
        ${shots.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img loading="lazy" src="${esc(u)}" alt="Скриншот" /></a>`).join("")}
      </div>`
    : `<div class="modal-gallery modal-gallery-empty">
        <span class="emoji">${esc(p.icon || "📦")}</span>
      </div>`;

  const backdrop = $("#modal");
  backdrop.innerHTML = `
    <div class="modal">
      <button class="modal-close" id="modal-close">✕</button>
      ${gallery}
      <div class="modal-body">
        <h2 class="modal-title">${esc(p.title)}</h2>
        <div class="modal-sub">
          <span>👤 <b>${esc(p.author || "—")}</b></span>
          <span class="badge ${type}">${TYPE_LABEL[type] || "мод"}</span>
          ${p.sample ? '<span class="badge sample">пример</span>' : ""}
        </div>

        <section class="modal-section">
          <h3 class="section-title">Описание</h3>
          <p class="modal-desc">${esc(p.description)}</p>
          <div class="modal-tags">
            <span class="tag">⛏️ Minecraft <b>${esc(p.mcVersion || "—")}</b></span>
            <span class="tag">🏷️ версия <b>${esc(p.version || "—")}</b></span>
            ${p.fileName ? `<span class="tag">📄 <b>${esc(p.fileName)}</b></span>` : ""}
          </div>
        </section>

        <section class="modal-section">
          <h3 class="section-title">Тема</h3>
          <div class="theme-pill">${CATEGORIES[p.category] || "📦 Другое"}</div>
        </section>

        <section class="modal-section">
          <h3 class="section-title">Скачивание</h3>
          <button class="btn btn-download btn-big" id="modal-dl" ${canDownload ? "" : "disabled"}>
            ⬇ Скачать${p.fileName ? " · " + esc(p.fileName) : ""}
          </button>
          ${p.sample ? '<p class="modal-note">ℹ️ Это демо-запись каталога. Реальные проекты появляются после загрузки через форму.</p>' : ""}
        </section>

        <section class="modal-section reviews">
          <h3 class="section-title">Отзывы <span class="reviews-count" id="reviews-count"></span></h3>
          <div id="reviews-list"><div class="review-hint">Загружаю отзывы…</div></div>

          <form class="review-form" id="review-form">
            <div class="review-form-row">
              <input type="text" id="rv-author" placeholder="Твой ник" maxlength="60" />
              <div class="star-picker" id="rv-stars" title="Оценка">
                <button type="button" data-star="1">★</button>
                <button type="button" data-star="2">★</button>
                <button type="button" data-star="3">★</button>
                <button type="button" data-star="4">★</button>
                <button type="button" data-star="5">★</button>
              </div>
            </div>
            <textarea id="rv-text" placeholder="Напиши отзыв о проекте…" maxlength="2000"></textarea>
            <button class="btn btn-ghost btn-tiny" type="submit" id="rv-send">Оставить отзыв</button>
          </form>
        </section>
      </div>
    </div>`;

  backdrop.classList.add("open");
  document.body.style.overflow = "hidden";

  const onKey = (e) => {
    if (e.key === "Escape") close();
  };
  const close = () => {
    if (backdrop.classList.contains("closing")) return;
    document.removeEventListener("keydown", onKey);
    backdrop.classList.add("closing");
    setTimeout(() => {
      backdrop.classList.remove("open", "closing");
      backdrop.innerHTML = "";
      document.body.style.overflow = "";
    }, 190);
  };
  $("#modal-close").addEventListener("click", close);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) close();
  });
  document.addEventListener("keydown", onKey);
  $("#modal-dl").addEventListener("click", () => downloadProject(p));

  loadReviews(p.id);
  setupReviewForm(p.id);
}

async function loadReviews(projectId) {
  const listEl = $("#reviews-list");
  const countEl = $("#reviews-count");
  if (!listEl) return;
  try {
    const res = await fetch(API + "/api/reviews?project=" + encodeURIComponent(projectId), { cache: "no-store" });
    const data = await res.json();
    const reviews = Array.isArray(data.reviews) ? data.reviews : [];
    countEl.textContent = reviews.length ? `(${reviews.length})` : "";
    listEl.innerHTML = reviews.length
      ? reviews.slice().reverse().map(reviewHTML).join("")
      : '<div class="review-hint">Пока нет отзывов. Будь первым!</div>';
  } catch (e) {
    listEl.innerHTML = '<div class="review-hint">Не удалось загрузить отзывы.</div>';
  }
}

function setupReviewForm(projectId) {
  let rating = 5;
  const starsEl = $("#rv-stars");
  if (!starsEl) return;
  const paint = () => {
    starsEl.querySelectorAll("button").forEach((b) => {
      b.classList.toggle("on", Number(b.dataset.star) <= rating);
    });
  };
  paint();
  starsEl.querySelectorAll("button").forEach((b) =>
    b.addEventListener("click", () => {
      rating = Number(b.dataset.star);
      paint();
    })
  );

  const form = $("#review-form");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const author = $("#rv-author").value.trim() || "Аноним";
    const text = $("#rv-text").value.trim();
    if (!text) {
      toast("Напиши текст отзыва");
      return;
    }
    const btn = $("#rv-send");
    btn.disabled = true;
    btn.textContent = "Отправляю…";
    try {
      const res = await fetch(API + "/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project: projectId, author, rating, text }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "error");
      $("#rv-text").value = "";
      await loadReviews(projectId);
      toast("Спасибо за отзыв!");
    } catch (err) {
      toast("Не получилось отправить отзыв");
      console.error(err);
    } finally {
      btn.disabled = false;
      btn.textContent = "Оставить отзыв";
    }
  });
}

let toastTimer;
function toast(msg) {
  let t = $("#toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "toast";
    t.className = "toast";
    document.body.appendChild(t);
  }
  t.textContent = msg;
  requestAnimationFrame(() => t.classList.add("show"));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

document.addEventListener("DOMContentLoaded", () => {
  const params = new URLSearchParams(location.search);
  if (params.get("cat") && CATEGORIES[params.get("cat")]) state.category = params.get("cat");
  if (params.get("type") && TYPES[params.get("type")]) state.type = params.get("type");

  window.MCFilter = {
    setType(t) {
      if (!TYPES[t]) return;
      state.type = t;
      renderFilters();
      render();
    },
    setCategory(c) {
      if (!CATEGORIES[c]) return;
      state.category = c;
      renderFilters();
      render();
    },
  };

  $("#search").addEventListener("input", (e) => {
    state.search = e.target.value;
    render();
  });

  document.querySelectorAll(".icon-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.view = btn.dataset.view;
      document.querySelectorAll(".icon-btn").forEach((b) => b.classList.toggle("active", b === btn));
      render();
    })
  );

  const yearEl = $("#year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  loadProjects();
});