/* Форма публикации проекта: загрузка файла + скриншотов на воркер и создание записи */

const API = "https://mcmods-api.cesstudio.workers.dev";

const ALLOWED_EXT = [
  ".jar", ".zip", ".mcworld", ".mcpack", ".mcaddon", ".mcmeta", ".mrpack",
  ".litematic", ".schematic", ".mcfunction", ".7z", ".rar", ".tar", ".gz",
];
const MAX_FILE = 25 * 1024 * 1024;
const MAX_SHOT = 5 * 1024 * 1024;

const $ = (s) => document.querySelector(s);

function fmtSize(b) {
  if (b < 1024) return b + " Б";
  if (b < 1024 * 1024) return (b / 1024).toFixed(1) + " КБ";
  return (b / 1024 / 1024).toFixed(1) + " МБ";
}

function extOf(name) {
  const m = String(name || "").toLowerCase().match(/\.[a-z0-9]+$/);
  return m ? m[0] : "";
}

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
  setTimeout(() => t.classList.remove("show"), 3200);
}

function setStatus(text, kind) {
  const el = $("#status");
  el.className = "upload-status show" + (kind ? " " + kind : "");
  el.innerHTML = text;
}

async function uploadFile(file) {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(API + "/api/upload", { method: "POST", body: fd });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || "upload_failed");
  return data; // { ok, key, url, name, size }
}

function validate() {
  const required = [["#f-title", "Название"], ["#f-author", "Ник"], ["#f-mc", "Версия Minecraft"], ["#f-desc", "Описание"]];
  for (const [sel, name] of required) {
    if (!$(sel).value.trim()) {
      toast("Заполни поле: " + name);
      $(sel).focus();
      return false;
    }
  }
  return true;
}

document.addEventListener("DOMContentLoaded", () => {
  const fileInput = $("#f-file");
  const shotsInput = $("#f-shots");

  // Ник из входа через Telegram подставляем в поле «Автор»
  const applyAuthNick = () => {
    const nick = window.MCAuth && MCAuth.nick && MCAuth.nick();
    const input = $("#f-author");
    if (nick && input && !input.value.trim()) input.value = nick;
    if (nick && input) input.placeholder = nick;
  };
  applyAuthNick();
  window.addEventListener("mc-auth", applyAuthNick);

  fileInput.addEventListener("change", () => {
    const f = fileInput.files[0];
    const out = $("#file-chosen");
    if (!f) { out.textContent = ""; return; }
    const ext = extOf(f.name);
    if (!ALLOWED_EXT.includes(ext)) {
      out.textContent = "❌ Неподдерживаемое расширение: " + ext;
      fileInput.value = "";
      return;
    }
    if (f.size > MAX_FILE) {
      out.textContent = "❌ Файл больше 25 МБ — укажи ссылку на него ниже.";
      fileInput.value = "";
      return;
    }
    out.textContent = "✅ " + f.name + " · " + fmtSize(f.size);
  });

  shotsInput.addEventListener("change", () => {
    const box = $("#shots-preview");
    box.innerHTML = "";
    const files = Array.from(shotsInput.files).slice(0, 6);
    for (const f of files) {
      if (f.size > MAX_SHOT) {
        toast("Скриншот " + f.name + " больше 5 МБ — пропущен");
        continue;
      }
      const img = document.createElement("img");
      img.src = URL.createObjectURL(f);
      img.alt = f.name;
      box.appendChild(img);
    }
  });

  $("#publish").addEventListener("click", async () => {
    if (!validate()) return;

    const file = fileInput.files[0];
    const externalUrl = $("#f-url").value.trim();
    if (!file && !externalUrl) {
      toast("Выбери файл проекта или укажи ссылку");
      return;
    }

    const btn = $("#publish");
    btn.disabled = true;
    btn.textContent = "Публикую…";

    try {
      let fileKey = "";
      let fileName = "";
      if (file) {
        setStatus("⏳ Загружаю файл " + file.name + " (" + fmtSize(file.size) + ")…");
        const up = await uploadFile(file);
        fileKey = up.key;
        fileName = up.name;
      }

      const shotFiles = Array.from(shotsInput.files).slice(0, 6).filter((f) => f.size <= MAX_SHOT);
      const screenshots = [];
      for (let i = 0; i < shotFiles.length; i++) {
        setStatus("⏳ Загружаю скриншоты (" + (i + 1) + "/" + shotFiles.length + ")…");
        const up = await uploadFile(shotFiles[i]);
        screenshots.push(up.url);
      }

      setStatus("⏳ Создаю проект…");
      const payload = {
        title: $("#f-title").value.trim(),
        author: $("#f-author").value.trim(),
        type: $("#f-type").value,
        category: $("#f-category").value,
        mcVersion: $("#f-mc").value.trim(),
        version: $("#f-ver").value.trim() || "1.0",
        description: $("#f-desc").value.trim(),
        icon: $("#f-icon").value.trim() || "📦",
        contact: $("#f-contact").value.trim(),
        fileKey,
        fileName,
        downloadUrl: externalUrl,
        screenshots,
      };

      const res = await fetch(API + "/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "create_failed");

      setStatus(
        '✅ Проект <b>«' + escapeHtml(data.project.title) + '»</b> опубликован! ' +
        '<a href="./">Открыть каталог →</a>',
        "ok"
      );
      toast("Проект опубликован!");
      if (window.MCFX && MCFX.confetti) MCFX.confetti();
      $("#submit-form").reset();
      $("#file-chosen").textContent = "";
      $("#shots-preview").innerHTML = "";
    } catch (err) {
      console.error(err);
      setStatus("❌ Ошибка публикации: " + escapeHtml(String(err.message || err)) + ". Попробуй ещё раз.", "err");
    } finally {
      btn.disabled = false;
      btn.textContent = "🚀 Опубликовать";
    }
  });

  $("#reset").addEventListener("click", () => {
    $("#submit-form").reset();
    $("#file-chosen").textContent = "";
    $("#shots-preview").innerHTML = "";
    $("#status").className = "upload-status";
    $("#status").innerHTML = "";
  });
});

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}