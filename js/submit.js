/* Форма добавления проекта: генерация JSON и заявка на GitHub */

const REPO = "Karishka-sr/minecraft-mods";
const ISSUE_URL = `https://github.com/${REPO}/issues/new`;

const $ = (s) => document.querySelector(s);

function slugify(s) {
  return String(s || "project")
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "project";
}

function buildProject() {
  const val = (id) => $(id).value.trim();
  const title = val("#f-title");
  const author = val("#f-author");
  const type = $("#f-type").value;
  const category = $("#f-category").value;
  const mcVersion = val("#f-mc");
  const version = val("#f-ver") || "1.0";
  const icon = val("#f-icon") || "📦";
  const downloadUrl = val("#f-url");
  const description = val("#f-desc");
  const contact = val("#f-contact");

  const p = {
    id: slugify(title) + "-" + Math.floor(Date.now() / 1000).toString(36),
    title,
    author,
    type,
    category,
    mcVersion,
    version,
    downloadUrl,
    description,
    contact: contact || undefined,
    icon,
    sample: false,
  };
  if (!p.contact) delete p.contact;
  return p;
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

function toast(msg) {
  let t = $("#toastSubmit");
  if (!t) {
    t = document.createElement("div");
    t.id = "toastSubmit";
    t.className = "toast";
    document.body.appendChild(t);
  }
  t.textContent = msg;
  requestAnimationFrame(() => t.classList.add("show"));
  setTimeout(() => t.classList.remove("show"), 3200);
}

function makeIssueBody(p) {
  const lines = [];
  lines.push(`🚀 **Новая заявка на публикацию:** ${p.title}`);
  lines.push("");
  lines.push(`- **Автор:** ${p.author}`);
  lines.push(`- **Тип:** ${p.type}`);
  lines.push(`- **Тема:** ${p.category}`);
  lines.push(`- **Minecraft:** ${p.mcVersion} · **Версия проекта:** ${p.version}`);
  if (p.downloadUrl) lines.push(`- **Скачать:** ${p.downloadUrl}`);
  if (p.contact) lines.push(`- **Контакты:** ${p.contact}`);
  lines.push("");
  lines.push("**Данные для каталога (JSON):**");
  lines.push("```json");
  lines.push(JSON.stringify(p, null, 2));
  lines.push("```");
  return lines.join("\n");
}

function submitIssue(p) {
  const title = `Проект: ${p.title}`;
  const body = makeIssueBody(p);
  const url = `${ISSUE_URL}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  if (url.length > 7000) {
    toast("Описание слишком длинное — скопируй JSON и вставь его в заявку вручную.");
  } else {
    window.open(url, "_blank", "noopener");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const out = $("#output");
  let current = null;

  $("#gen").addEventListener("click", () => {
    if (!validate()) return;
    current = buildProject();
    out.textContent = JSON.stringify(current, null, 2);
    out.classList.add("show");
    $("#copy").disabled = false;
    submitIssue(current);
    toast("Откроется страница GitHub — нажми «Submit new issue»");
  });

  $("#copy").addEventListener("click", async () => {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(current, null, 2));
      toast("JSON скопирован в буфер обмена");
    } catch (e) {
      out.select();
      document.execCommand("copy");
      toast("JSON скопирован (выдели и скопируй)");
    }
  });

  $("#reset").addEventListener("click", () => {
    $("#submit-form").reset();
    out.textContent = "";
    out.classList.remove("show");
    $("#copy").disabled = true;
    current = null;
  });
});