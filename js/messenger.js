/* MineGram: чаты/группы/каналы + встроенная VK-лента (посты/фото/лайки). API — Cloudflare Worker */

const API = "https://mcmods-api.cesstudio.workers.dev";

const $ = (s) => document.querySelector(s);

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function timeStr(ts) {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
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
  toastTimer = setTimeout(() => t.classList.remove("show"), 2500);
}

/* ---------- Имя пользователя ---------- */
function myUid() {
  return (window.MCAuth && MCAuth.uid && MCAuth.uid()) || "";
}
function authorAva(uid) {
  if (!uid) return "";
  return `<span class="u-ava-sm" style="background-image:url('${API}/api/avatar?id=${encodeURIComponent(uid)}')"></span>`;
}
function authUser() {
  return (window.MCAuth && MCAuth.user) || null;
}
function getMe() {
  const u = authUser();
  if (u && u.nick) return u.nick;
  return localStorage.getItem("msng_name") || "";
}
function setMe(name) {
  const n = String(name || "").trim().slice(0, 40) || "Гость";
  localStorage.setItem("msng_name", n);
  paintMe();
  return n;
}
function paintMe() {
  const me = getMe() || "Гость";
  const u = authUser();
  const btn = $("#msng-name");
  if (btn) {
    if (u) {
      btn.innerHTML = (u.avatar ? `<img class="msng-ava" src="${esc(u.avatar)}" alt="" />` : "👤 ") + esc(me);
      btn.title = "Аккаунт Telegram: " + me;
    } else {
      btn.textContent = "👤 " + me;
      btn.title = "Нажми, чтобы сменить имя или войти через Telegram";
    }
  }
  const av = $("#vk-comp-avatar");
  if (av) av.textContent = me.charAt(0).toUpperCase();
}
function askName() {
  const u = authUser();
  if (u && u.nick) return u.nick;
  const cur = getMe();
  if (cur) return cur;
  const v = window.prompt("Как тебя зовут? (ник для чатов и постов)", "Гость");
  return setMe(v);
}
function changeName() {
  const u = authUser();
  if (u) {
    if (window.MCAuth) MCAuth.open();
    else toast("Ты вошёл как " + u.nick);
    return;
  }
  const v = window.prompt("Твоё имя в мессенджере:", getMe() || "Гость");
  if (v !== null) {
    setMe(v);
    toast("Имя: " + getMe());
  }
}

/* ==================== TELEGRAM ==================== */
const TG = {
  chats: [],
  msgs: {},
  filter: "all",
  search: "",
  current: null,
  timer: null,
  seen: JSON.parse(localStorage.getItem("tg_seen") || "{}"),
  comments: {},
  openComments: {},
  loaded: false,
};

const TG_TYPE_LABEL = { chat: "личный чат", group: "группа", channel: "канал" };

function tgIsMine(msg, chat) {
  const me = getMe();
  if (me && msg.author === me) return true;
  if (chat && chat.type === "chat") return msg.author === "Ты" || msg.author === "Я";
  return false;
}

function tgSaveSeen() {
  localStorage.setItem("tg_seen", JSON.stringify(TG.seen));
}

async function tgLoad() {
  if (TG.loaded) return;
  TG.loaded = true;
  try {
    const res = await fetch(API + "/api/tg/chats", { cache: "no-store" });
    const data = await res.json();
    TG.chats = Array.isArray(data.chats) ? data.chats : [];
    await Promise.all(
      TG.chats.map(async (c) => {
        try {
          const r = await fetch(API + "/api/tg/messages?chat=" + encodeURIComponent(c.id), { cache: "no-store" });
          const d = await r.json();
          TG.msgs[c.id] = Array.isArray(d.messages) ? d.messages : [];
        } catch {
          TG.msgs[c.id] = [];
        }
      })
    );
    tgRenderList();

    const deepChat = new URLSearchParams(location.search).get("chat");
    if (deepChat && TG.chats.some((c) => c.id === deepChat)) tgOpen(deepChat);
    const deepVk = new URLSearchParams(location.search).get("vk");
    if (deepVk) vkOpen(deepVk === "photos" ? "photos" : "feed");
  } catch (e) {
    TG.loaded = false;
    $("#tg-list").innerHTML = '<div class="tg-list-hint">Не удалось загрузить чаты. Обнови страницу.</div>';
    console.error(e);
  }
}

function tgRenderList() {
  const listEl = $("#tg-list");
  if (!listEl) return;
  const q = TG.search.trim().toLowerCase();
  const chats = TG.chats
    .filter((c) => (TG.filter === "all" || c.type === TG.filter) && (!q || c.name.toLowerCase().includes(q)))
    .map((c) => {
      const msgs = TG.msgs[c.id] || [];
      const last = msgs[msgs.length - 1];
      return { chat: c, msgs, last, ts: last ? last.ts : 0 };
    })
    .sort((a, b) => b.ts - a.ts);

  if (!chats.length) {
    listEl.innerHTML = '<div class="tg-list-hint">Ничего не найдено</div>';
    return;
  }

  listEl.innerHTML = chats
    .map(({ chat, msgs, last }) => {
      const seen = Number(TG.seen[chat.id]) || 0;
      const unread = msgs.filter((m) => m.ts > seen && !tgIsMine(m, chat)).length;
      let preview = "—";
      if (last) {
        const prefix = tgIsMine(last, chat) ? "Ты: " : chat.type !== "chat" ? last.author + ": " : "";
        preview = prefix + last.text;
      }
      const active = chat.id === TG.current ? " active" : "";
      return `
        <div class="tg-item${active}" data-id="${esc(chat.id)}">
          <div class="tg-avatar">${esc(chat.emoji || "💬")}</div>
          <div class="tg-item-main">
            <div class="tg-item-top">
              <span class="tg-item-name">${esc(chat.name)}</span>
              <span class="tg-item-time">${last ? timeStr(last.ts) : ""}</span>
            </div>
            <div class="tg-item-bottom">
              <span class="tg-item-preview">${esc(preview)}</span>
              ${unread ? `<span class="tg-unread">${unread}</span>` : ""}
            </div>
          </div>
        </div>`;
    })
    .join("");

  listEl.querySelectorAll(".tg-item").forEach((el) =>
    el.addEventListener("click", () => tgOpen(el.dataset.id))
  );
}

function tgChatById(id) {
  return TG.chats.find((c) => c.id === id);
}

function tgOpen(id) {
  const chat = tgChatById(id);
  if (!chat) return;
  if ($("#vk-pane")) $("#vk-pane").hidden = true;
  if ($("#tg-chat")) $("#tg-chat").hidden = false;
  tgMarkFolder(TG.filter);
  TG.current = id;
  TG.seen[id] = Date.now();
  tgSaveSeen();

  $("#tg-empty").hidden = true;
  $("#tg-chat-inner").hidden = false;
  $("#tg-app").classList.add("chat-open");

  $("#tg-avatar").textContent = chat.emoji || "💬";
  $("#tg-chat-name").textContent = chat.name;
  const members = chat.members ? ` · ${chat.members} участников` : "";
  $("#tg-chat-sub").textContent = (TG_TYPE_LABEL[chat.type] || "чат") + members;

  tgRenderMessages(true);
  tgRenderList();

  clearInterval(TG.timer);
  TG.timer = setInterval(tgPoll, 3000);
}

function tgCommentHTML(c) {
  return `<div class="tg-comment">
    <div class="tg-comment-head">
      ${authorAva(c.uid)}<span class="tg-comment-author">${esc(c.author)}</span>
      <span class="tg-comment-time">${timeStr(c.ts)}</span>
    </div>
    <div class="tg-comment-text">${esc(c.text)}</div>
  </div>`;
}

function tgRenderMessages(scrollToBottom) {
  const box = $("#tg-messages");
  const chat = tgChatById(TG.current);
  if (!box || !chat) return;
  const msgs = TG.msgs[chat.id] || [];
  if (!msgs.length) {
    box.innerHTML = '<div class="tg-empty" style="margin:auto">Пока нет сообщений — напиши первым!</div>';
    return;
  }
  const me = getMe();
  const isChannel = chat.type === "channel";
  const openSet = TG.openComments[chat.id];
  const cache = TG.comments[chat.id] || {};
  box.innerHTML = msgs
    .map((m) => {
      const mine = tgIsMine(m, chat);
      const showAuthor = !mine && chat.type !== "chat";
      const n = Number(m.comments) || 0;
      const open = isChannel && openSet && openSet.has(m.id);
      const list = cache[m.id];
      const commentsBlock = open
        ? `<div class="tg-comments" data-cbox="${esc(m.id)}">
             <div class="tg-comments-list">${
               list === undefined
                 ? '<div class="tg-comment-hint">Загружаю…</div>'
                 : list.length
                 ? list.map(tgCommentHTML).join("")
                 : '<div class="tg-comment-hint">Комментариев пока нет — напиши первый</div>'
             }</div>
             <form class="tg-comment-form" data-cmsg="${esc(m.id)}">
               <input type="text" placeholder="Написать комментарий…" maxlength="600" autocomplete="off" />
               <button type="submit" aria-label="Отправить">➤</button>
             </form>
           </div>`
        : "";
      const commentsBtn = isChannel
        ? `<button class="tg-msg-cbtn${open ? " on" : ""}" data-cmsg="${esc(m.id)}" type="button">💬 ${
            n ? "Комментарии (" + n + ")" : "Комментировать"
          }</button>`
        : "";
      return `
        <div class="tg-msg ${mine ? "mine" : "theirs"}">
          ${showAuthor ? `<div class="tg-msg-author">${esc(m.author)}</div>` : ""}
          <div class="tg-bubble">
            <div class="tg-text">${esc(m.text)}</div>
            <div class="tg-time">${mine && me ? "Ты · " : ""}${timeStr(m.ts)}</div>
          </div>
          ${commentsBtn}
        </div>${commentsBlock}`;
    })
    .join("");
  if (scrollToBottom) box.scrollTop = box.scrollHeight;
}

function tgRerenderKeepScroll() {
  const box = $("#tg-messages");
  const top = box ? box.scrollTop : 0;
  tgRenderMessages(false);
  if (box) box.scrollTop = top;
}

async function tgToggleMsgComments(msgId) {
  const chatId = TG.current;
  if (!chatId) return;
  const set = TG.openComments[chatId] || (TG.openComments[chatId] = new Set());
  const opening = !set.has(msgId);
  if (opening) set.add(msgId);
  else set.delete(msgId);

  const cache = TG.comments[chatId] || (TG.comments[chatId] = {});
  if (opening && cache[msgId] === undefined) {
    tgRerenderKeepScroll();
    try {
      const res = await fetch(
        `${API}/api/tg/comments?chat=${encodeURIComponent(chatId)}&msg=${encodeURIComponent(msgId)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      cache[msgId] = Array.isArray(data.comments) ? data.comments : [];
    } catch {
      cache[msgId] = [];
    }
    if (TG.current === chatId) tgRerenderKeepScroll();
    return;
  }
  tgRerenderKeepScroll();
}

async function tgSendComment(form) {
  const chatId = TG.current;
  const msgId = form.dataset.cmsg;
  const input = form.querySelector("input");
  const text = input ? input.value.trim() : "";
  if (!chatId || !msgId || !text) return;
  const me = askName();
  input.disabled = true;
  try {
    const res = await fetch(API + "/api/tg/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat: chatId, msg: msgId, author: me, uid: myUid(), text }),
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "error");
    const cache = TG.comments[chatId] || (TG.comments[chatId] = {});
    (cache[msgId] = cache[msgId] || []).push(data.comment);
    const msg = (TG.msgs[chatId] || []).find((m) => m.id === msgId);
    if (msg) msg.comments = data.count;
    tgRerenderKeepScroll();
  } catch (e) {
    if (input) input.disabled = false;
    toast("Не удалось отправить комментарий");
    console.error(e);
  }
}

async function tgPoll() {
  if (!TG.current || document.visibilityState !== "visible") return;
  const chatId = TG.current;
  try {
    const res = await fetch(API + "/api/tg/messages?chat=" + encodeURIComponent(chatId), { cache: "no-store" });
    const data = await res.json();
    const fresh = Array.isArray(data.messages) ? data.messages : [];
    const old = TG.msgs[chatId] || [];
    const changed = fresh.length !== old.length || (fresh.length && old.length && fresh[fresh.length - 1].id !== old[old.length - 1].id);
    if (changed) {
      TG.msgs[chatId] = fresh;
      if (chatId === TG.current) {
        const box = $("#tg-messages");
        const nearBottom = box ? box.scrollHeight - box.scrollTop - box.clientHeight < 120 : true;
        tgRenderMessages(nearBottom);
      }
      tgRenderList();
    }
  } catch {}
}

async function tgSend(e) {
  e.preventDefault();
  const input = $("#tg-text");
  const text = input.value.trim();
  if (!text || !TG.current) return;
  const me = askName();
  input.value = "";
  try {
    const res = await fetch(API + "/api/tg/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat: TG.current, author: me, uid: myUid(), text }),
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "error");
    (TG.msgs[TG.current] = TG.msgs[TG.current] || []).push(data.message);
    tgRenderMessages(true);
    tgRenderList();
  } catch (err) {
    input.value = text;
    toast("Не удалось отправить сообщение");
    console.error(err);
  }
}

/* ==================== VK ==================== */
const VK = {
  posts: [],
  tab: "feed",
  file: null,
  loaded: false,
  comments: {},
  openComments: new Set(),
  liked: new Set(JSON.parse(localStorage.getItem("vk_liked") || "[]")),
};

function vkSaveLiked() {
  localStorage.setItem("vk_liked", JSON.stringify(Array.from(VK.liked)));
}

async function vkLoad() {
  if (VK.loaded) return;
  VK.loaded = true;
  try {
    const res = await fetch(API + "/api/vk/posts", { cache: "no-store" });
    const data = await res.json();
    VK.posts = Array.isArray(data.posts) ? data.posts : [];
    vkRender();
  } catch (e) {
    VK.loaded = false;
    $("#vk-feed").innerHTML = '<div class="vk-empty-card">Не удалось загрузить ленту. Обнови страницу.</div>';
    console.error(e);
  }
}

function vkCommentHTML(c) {
  return `<div class="vk-comment">
    <div class="vk-comment-head">
      ${authorAva(c.uid)}<span class="vk-comment-author">${esc(c.author)}</span>
      <span class="vk-comment-time">${timeStr(c.ts)}</span>
    </div>
    <div class="vk-comment-text">${esc(c.text)}</div>
  </div>`;
}

function vkPostHTML(p) {
  const liked = VK.liked.has(p.id);
  const letter = (p.author || "?").charAt(0).toUpperCase();
  const postAva = p.uid
    ? `<span class="u-ava-img" style="background-image:url('${API}/api/avatar?id=${encodeURIComponent(p.uid)}')"></span>`
    : esc(letter);
  const media = p.image
    ? `<div class="vk-post-media" data-full="${esc(p.image)}" data-cap="${esc(p.text || "")}" data-author="${esc(p.author || "")}">
         <img loading="lazy" src="${esc(p.image)}" alt="Фото" />
       </div>`
    : "";
  const body = p.image
    ? `<div class="vk-post-caption">${esc(p.text)}</div>`
    : `<div class="vk-post-text">${esc(p.text)}</div>`;
  const n = Number(p.comments) || 0;
  const open = VK.openComments.has(p.id);
  const list = VK.comments[p.id];
  const commentsHTML = open
    ? `<div class="vk-comments" data-cbox="${esc(p.id)}">
         <div class="vk-comments-list">${
           list === undefined
             ? '<div class="vk-comment-hint">Загружаю…</div>'
             : list.length
             ? list.map(vkCommentHTML).join("")
             : '<div class="vk-comment-hint">Комментариев пока нет — напиши первый</div>'
         }</div>
         <form class="vk-comment-form" data-cpost="${esc(p.id)}">
           <input type="text" placeholder="Написать комментарий…" maxlength="600" autocomplete="off" />
           <button type="submit">Отправить</button>
         </form>
       </div>`
    : "";
  return `
    <article class="vk-post" data-id="${esc(p.id)}">
      <div class="vk-post-head">
        <div class="vk-avatar">${postAva}</div>
        <div class="vk-post-head-text">
          <div class="vk-post-author">${esc(p.author)}</div>
          <div class="vk-post-time">${timeStr(p.ts)}${p.image ? " · фото" : ""}</div>
        </div>
      </div>
      ${media}
      ${body}
      <div class="vk-post-actions">
        <button class="vk-like${liked ? " on" : ""}" data-like="${esc(p.id)}" type="button">❤️ <span>${Number(p.likes) || 0}</span></button>
        <button class="vk-cbtn${open ? " on" : ""}" data-cbtn="${esc(p.id)}" type="button">💬 ${
          n ? "Комментарии (" + n + ")" : "Комментировать"
        }</button>
      </div>
      ${commentsHTML}
    </article>`;
}

async function vkToggleComments(postId) {
  if (VK.openComments.has(postId)) {
    VK.openComments.delete(postId);
    vkRender();
    return;
  }
  VK.openComments.add(postId);
  if (VK.comments[postId] === undefined) {
    vkRender();
    try {
      const res = await fetch(`${API}/api/vk/comments?post=${encodeURIComponent(postId)}`, { cache: "no-store" });
      const data = await res.json();
      VK.comments[postId] = Array.isArray(data.comments) ? data.comments : [];
    } catch {
      VK.comments[postId] = [];
    }
  }
  vkRender();
}

async function vkSendComment(form) {
  const postId = form.dataset.cpost;
  const input = form.querySelector("input");
  const text = input ? input.value.trim() : "";
  if (!postId || !text) return;
  const me = askName();
  input.disabled = true;
  try {
    const res = await fetch(API + "/api/vk/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ post: postId, author: me, uid: myUid(), text }),
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "error");
    (VK.comments[postId] = VK.comments[postId] || []).push(data.comment);
    const post = VK.posts.find((p) => p.id === postId);
    if (post) post.comments = data.count;
    vkRender();
  } catch (e) {
    if (input) input.disabled = false;
    toast("Не удалось отправить комментарий");
    console.error(e);
  }
}

function vkRender() {
  const feed = $("#vk-feed");
  const photos = $("#vk-photos");
  if (VK.tab === "feed") {
    feed.hidden = false;
    photos.hidden = true;
    feed.innerHTML = VK.posts.length
      ? VK.posts.map(vkPostHTML).join("")
      : '<div class="vk-empty-card">Постов пока нет — напиши первый!</div>';
  } else {
    feed.hidden = true;
    photos.hidden = false;
    const withImg = VK.posts.filter((p) => p.image);
    photos.innerHTML = withImg.length
      ? withImg
          .map(
            (p) => `
          <div class="vk-photo" data-full="${esc(p.image)}" data-cap="${esc(p.text || "")}" data-author="${esc(p.author || "")}">
            <img loading="lazy" src="${esc(p.image)}" alt="Фото" />
            <div class="vk-photo-cap">
              ${esc((p.text || "").slice(0, 80))}
              <div class="vk-photo-auth">${esc(p.author || "")}</div>
            </div>
          </div>`
          )
          .join("")
      : '<div class="vk-empty-card">Фотографий пока нет — прикрепи фото к посту в ленте.</div>';
  }
}

async function vkLike(id) {
  if (VK.liked.has(id)) {
    toast("Ты уже лайкнул этот пост");
    return;
  }
  try {
    const res = await fetch(API + "/api/vk/like", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "error");
    const post = VK.posts.find((p) => p.id === id);
    if (post) post.likes = data.likes;
    VK.liked.add(id);
    vkSaveLiked();
    vkRender();
  } catch (e) {
    toast("Не получилось поставить лайк");
    console.error(e);
  }
}

async function vkPublish() {
  const textEl = $("#vk-text");
  const text = textEl.value.trim();
  const file = VK.file;
  if (!text && !file) {
    toast("Напиши текст или прикрепи фото");
    return;
  }
  const me = askName();
  const btn = $("#vk-publish");
  btn.disabled = true;
  btn.textContent = "Публикую…";
  try {
    let image = "";
    if (file) {
      const fd = new FormData();
      fd.append("file", file);
      const up = await fetch(API + "/api/upload", { method: "POST", body: fd });
      const upData = await up.json();
      if (!upData.ok) throw new Error(upData.error || "upload_failed");
      image = upData.url;
    }
    const res = await fetch(API + "/api/vk/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ author: me, uid: myUid(), text, image }),
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "error");
    VK.posts.unshift(data.post);
    textEl.value = "";
    VK.file = null;
    $("#vk-file").value = "";
    const prev = $("#vk-preview");
    prev.hidden = true;
    prev.removeAttribute("src");
    vkRender();
    toast("Опубликовано!");
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (e) {
    toast("Не удалось опубликовать");
    console.error(e);
  } finally {
    btn.disabled = false;
    btn.textContent = "Опубликовать";
  }
}

/* ---------- Лайтбокс ---------- */
function openLightbox(src, cap, author) {
  const lb = $("#lightbox");
  $("#lightbox-img").src = src;
  $("#lightbox-cap").innerHTML = (author ? `<b>${esc(author)}</b><br>` : "") + esc(cap || "");
  lb.classList.add("open");
}
function closeLightbox() {
  $("#lightbox").classList.remove("open");
  $("#lightbox-img").removeAttribute("src");
}

/* ---------- Вкладка «Лента» внутри MineGram ---------- */
function tgMarkFolder(f) {
  ($("#tg-folders")?.querySelectorAll("button") || []).forEach((x) => x.classList.toggle("active", x.dataset.f === f));
}

function vkOpen(tab) {
  if (tab === "feed" || tab === "photos") VK.tab = tab;
  if ($("#tg-chat")) $("#tg-chat").hidden = true;
  if ($("#vk-pane")) $("#vk-pane").hidden = false;
  $("#tg-app").classList.add("chat-open");
  tgMarkFolder("feed");
  document.querySelectorAll(".vk-nav").forEach((x) => x.classList.toggle("active", x.dataset.tab === VK.tab));
  TG.current = null;
  clearInterval(TG.timer);
  tgRenderList();
  if (VK.loaded) vkRender();
  else vkLoad();
}

/* ---------- Инициализация ---------- */
function on(sel, ev, fn) {
  const el = $(sel);
  if (el) el.addEventListener(ev, fn);
}

document.addEventListener("DOMContentLoaded", () => {
  paintMe();

  if ($("#tg-chat")) $("#tg-chat").hidden = false;
  if ($("#vk-pane")) $("#vk-pane").hidden = true;
  on("#msng-name", "click", changeName);

  // Чаты MineGram
  on("#tg-search", "input", (e) => {
    TG.search = e.target.value;
    tgRenderList();
  });
  ($("#tg-folders")?.querySelectorAll("button") || []).forEach((b) =>
    b.addEventListener("click", () => {
      if (b.dataset.f === "feed") {
        vkOpen();
        return;
      }
      TG.filter = b.dataset.f;
      tgMarkFolder(TG.filter);
      if ($("#vk-pane")) $("#vk-pane").hidden = true;
      if ($("#tg-chat")) $("#tg-chat").hidden = false;
      $("#tg-app")?.classList.remove("chat-open");
      tgRenderList();
    })
  );
  on("#vk-back", "click", () => {
    $("#tg-app")?.classList.remove("chat-open");
    if ($("#vk-pane")) $("#vk-pane").hidden = true;
    if ($("#tg-chat")) $("#tg-chat").hidden = false;
    tgMarkFolder(TG.filter);
    tgRenderList();
  });
  on("#tg-form", "submit", tgSend);
  on("#tg-messages", "click", (e) => {
    const btn = e.target.closest(".tg-msg-cbtn");
    if (btn) tgToggleMsgComments(btn.dataset.cmsg);
  });
  on("#tg-messages", "submit", (e) => {
    if (e.target.classList.contains("tg-comment-form")) {
      e.preventDefault();
      tgSendComment(e.target);
    }
  });
  on("#tg-back", "click", () => {
    $("#tg-app")?.classList.remove("chat-open");
    TG.current = null;
    clearInterval(TG.timer);
    tgRenderList();
  });

  // Лента
  document.querySelectorAll(".vk-nav").forEach((b) =>
    b.addEventListener("click", () => {
      VK.tab = b.dataset.tab;
      document.querySelectorAll(".vk-nav").forEach((x) => x.classList.toggle("active", x === b));
      vkRender();
    })
  );
  on("#vk-feed", "click", (e) => {
    const likeBtn = e.target.closest("[data-like]");
    if (likeBtn) {
      if (window.MCFX && MCFX.burst) MCFX.burst(likeBtn, "❤️");
      vkLike(likeBtn.dataset.like);
      return;
    }
    const cbtn = e.target.closest("[data-cbtn]");
    if (cbtn) {
      vkToggleComments(cbtn.dataset.cbtn);
      return;
    }
    const media = e.target.closest(".vk-post-media");
    if (media) openLightbox(media.dataset.full, media.dataset.cap, media.dataset.author);
  });
  on("#vk-feed", "submit", (e) => {
    if (e.target.classList.contains("vk-comment-form")) {
      e.preventDefault();
      vkSendComment(e.target);
    }
  });
  on("#vk-photos", "click", (e) => {
    const card = e.target.closest(".vk-photo");
    if (card) openLightbox(card.dataset.full, card.dataset.cap, card.dataset.author);
  });
  on("#vk-file", "change", (e) => {
    const f = e.target.files[0] || null;
    VK.file = f;
    const prev = $("#vk-preview");
    if (!prev) return;
    if (f) {
      prev.src = URL.createObjectURL(f);
      prev.hidden = false;
    } else {
      prev.hidden = true;
      prev.removeAttribute("src");
    }
  });
  on("#vk-publish", "click", vkPublish);

  // Lightbox
  on("#lightbox-close", "click", closeLightbox);
  on("#lightbox", "click", (e) => {
    if (e.target === $("#lightbox")) closeLightbox();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeLightbox();
  });

  window.addEventListener("mc-auth", () => {
    paintMe();
    if (VK.loaded) vkRender();
  });

  tgLoad();
});