/* Каталог проектов Minecraft: моды, карты, датапаки и др. */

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
    const res = await fetch("./projects.json", { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    state.projects = await res.json();
  } catch (e) {
    console.error(e);
    $("#projects").innerHTML =
      '<div class="empty"><div class="big">💥</div><h3>Не удалось загрузить каталог</h3><p>Попробуй обновить страницу чуть позже.</p></div>';
    return;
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

function cardHTML(p) {
  const type = p.type || "mod";
  const sampleBadge = p.sample ? `<span class="badge sample">пример</span>` : "";
  return `
  <article class="card" data-id="${esc(p.id)}" tabindex="0">
    <div class="card-head">
      <div class="card-grid-bg"></div>
      <span class="emoji">${esc(p.icon || "📦")}</span>
    </div>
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
  return `
  <article class="card" data-id="${esc(p.id)}" tabindex="0">
    <div class="card-body" style="flex-direction:row; align-items:center; gap:16px;">
      <div style="font-size:34px; flex-shrink:0;">${esc(p.icon || "📦")}</div>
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

  count.textContent = state.projects.length;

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

function openModal(p) {
  if (!p) return;
  const type = p.type || "mod";
  const sampleBadge = p.sample ? `<span class="badge sample">пример</span>` : "";
  const canDownload = !p.sample && p.downloadUrl;

  $("#modal").innerHTML = `
    <div class="modal">
      <div class="modal-head">
        <button class="modal-close" id="modal-close">✕</button>
        <span>${esc(p.icon || "📦")}</span>
      </div>
      <div class="modal-body">
        <div class="modal-top">
          <h3 class="modal-title">${esc(p.title)}</h3>
          ${sampleBadge}
        </div>
        <div class="modal-tags">
          <span class="tag">📂 <b>${CATEGORIES[p.category] || "Другое"}</b></span>
          <span class="tag">🗂️ <b>${TYPE_LABEL[type] || "мод"}</b></span>
          <span class="tag">⛏️ <b>${esc(p.mcVersion || "—")}</b></span>
          <span class="tag">🏷️ v<b>${esc(p.version || "—")}</b></span>
          <span class="tag">👤 <b>${esc(p.author || "—")}</b></span>
        </div>
        <p class="modal-desc">${esc(p.description)}</p>
        <div class="modal-actions">
          <button class="btn btn-download" id="modal-dl" ${canDownload ? "" : "disabled"}>⬇ Скачать</button>
          <button class="btn btn-ghost" id="modal-close2">Закрыть</button>
        </div>
        ${p.sample ? '<p class="modal-note">ℹ️ Это демо-запись каталога. Примеры можно удалить или заменить на настоящие проекты.</p>' : ""}
      </div>
    </div>`;

  const backdrop = $("#modal");
  backdrop.classList.add("open");
  document.body.style.overflow = "hidden";

  const close = () => {
    backdrop.classList.remove("open");
    document.body.style.overflow = "";
  };
  $("#modal-close").addEventListener("click", close);
  $("#modal-close2").addEventListener("click", close);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) close();
  });
  $("#modal-dl").addEventListener("click", () => downloadProject(p));
  document.addEventListener("keydown", function onKey(e) {
    if (e.key === "Escape") {
      close();
      document.removeEventListener("keydown", onKey);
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