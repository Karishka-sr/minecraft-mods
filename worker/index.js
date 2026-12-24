// MC Mods & Maps API — Cloudflare Worker (KV-backed catalog, uploads, reviews)

const KEYS = {
  projects: "projects",
  reviews: (projectId) => `reviews:${projectId}`,
  file: (key) => `file:${key}`,
  meta: (key) => `meta:${key}`,
  tgChats: "tg:chats",
  tgMsgs: (chatId) => `tg:msgs:${chatId}`,
  tgComments: (chatId, msgId) => `tg:comments:${chatId}:${msgId}`,
  vkPosts: "vk:posts",
  vkComments: (postId) => `vk:comments:${postId}`,
  users: "users",
  avatar: (uid) => `avatar:${uid}`,
};

const MAX_UPLOAD = 25 * 1024 * 1024; // KV value limit
const MAX_PROJECTS = 2000;
const TYPES = ["mod", "map", "datapack", "texturepack", "shader", "other"];
const CATEGORIES = ["survival", "creative", "weapons", "tech", "magic", "adventure", "minigames", "other"];

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
  });
}

function clean(v, max) {
  return String(v ?? "").trim().slice(0, max);
}

function cleanUid(v) {
  const s = String(v ?? "").trim();
  return /^\d{3,20}$/.test(s) ? s : "";
}

async function readArray(env, key) {
  const raw = await env.MC.get(key);
  if (!raw) return [];
  try {
    const a = JSON.parse(raw);
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function newId() {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}

const TRANSLIT = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z",
  и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
  с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sch",
  ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

function slugify(s) {
  const translit = String(s || "")
    .toLowerCase()
    .split("")
    .map((c) => (c in TRANSLIT ? TRANSLIT[c] : c))
    .join("");
  return translit.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "p";
}

function extOf(name) {
  const m = String(name || "").toLowerCase().match(/\.[a-z0-9]{1,8}$/);
  return m ? m[0] : "";
}

function fileUrl(origin, key) {
  return `${origin}/api/file/${encodeURIComponent(key)}`;
}

async function listProjects(env) {
  const raw = await env.MC.get(KEYS.projects);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

async function handleUpload(request, env, origin) {
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ ok: false, error: "bad_form" }, 400);
  }
  const file = form.get("file");
  if (!file || typeof file === "string") return json({ ok: false, error: "no_file" }, 400);

  const size = file.size || 0;
  if (size <= 0) return json({ ok: false, error: "empty_file" }, 400);
  if (size > MAX_UPLOAD) return json({ ok: false, error: "too_big", limit: MAX_UPLOAD }, 413);

  const name = clean(file.name || "file", 200);
  const type = clean(file.type || "", 120) || "application/octet-stream";
  const key = (crypto.randomUUID().replace(/-/g, "") + extOf(name)).toLowerCase();

  const bytes = await file.arrayBuffer();
  await Promise.all([
    env.MC.put(KEYS.file(key), bytes),
    env.MC.put(KEYS.meta(key), JSON.stringify({ name, type, size, created: Date.now() })),
  ]);

  return json({ ok: true, key, url: fileUrl(origin, key), name, size }, 201);
}

async function handleFile(env, key) {
  if (!key) return new Response("Not found", { status: 404, headers: CORS });
  const [data, metaRaw] = await Promise.all([
    env.MC.get(KEYS.file(key), "arrayBuffer"),
    env.MC.get(KEYS.meta(key)),
  ]);
  if (!data) return new Response("Not found", { status: 404, headers: CORS });

  let meta = {};
  try { meta = metaRaw ? JSON.parse(metaRaw) : {}; } catch {}
  const name = meta.name || key;
  const type = meta.type || "application/octet-stream";
  const inline = type.startsWith("image/") || type === "application/pdf";
  const disp = inline ? "inline" : "attachment";

  return new Response(data, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `${disp}; filename="download${extOf(name)}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Content-Length": String(data.byteLength),
      "Cache-Control": "public, max-age=86400",
      ...CORS,
    },
  });
}

async function handleCreateProject(request, env, origin) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }

  const title = clean(body.title, 120);
  const author = clean(body.author, 60);
  const description = clean(body.description, 6000);
  const type = TYPES.includes(body.type) ? body.type : "mod";
  const category = CATEGORIES.includes(body.category) ? body.category : "other";
  const mcVersion = clean(body.mcVersion, 40);
  const version = clean(body.version, 40) || "1.0";
  const icon = clean(body.icon, 8) || "📦";
  const contact = clean(body.contact, 120);

  if (!title || !author || !description) {
    return json({ ok: false, error: "missing_fields" }, 400);
  }

  const fileKey = clean(body.fileKey, 200);
  const externalUrl = clean(body.downloadUrl, 500);
  if (!fileKey && !externalUrl) return json({ ok: false, error: "no_file" }, 400);

  let downloadUrl = externalUrl;
  let fileName = clean(body.fileName, 200);
  if (fileKey) {
    const metaRaw = await env.MC.get(KEYS.meta(fileKey));
    if (!metaRaw) return json({ ok: false, error: "file_not_found" }, 400);
    downloadUrl = fileUrl(origin, fileKey);
    if (!fileName) {
      try { fileName = JSON.parse(metaRaw).name || ""; } catch {}
    }
  }

  const screenshots = Array.isArray(body.screenshots)
    ? body.screenshots
        .map((s) => clean(s, 600))
        .filter((s) => s.startsWith("http") || s.startsWith("/api/file/"))
        .slice(0, 6)
    : [];

  const list = await listProjects(env);
  if (list.length >= MAX_PROJECTS) return json({ ok: false, error: "catalog_full" }, 503);

  let id = clean(body.id, 80).replace(/[^a-zA-Z0-9-_]/g, "");
  if (!id) id = slugify(title) + "-" + Date.now().toString(36);
  if (list.some((p) => p.id === id)) id = id + "-" + Math.random().toString(36).slice(2, 6);

  const project = {
    id,
    title,
    author,
    type,
    category,
    mcVersion,
    version,
    description,
    icon,
    contact: contact || undefined,
    downloadUrl,
    fileKey: fileKey || undefined,
    fileName: fileName || undefined,
    screenshots,
    sample: false,
    createdAt: Date.now(),
  };
  if (!project.contact) delete project.contact;

  list.push(project);
  await env.MC.put(KEYS.projects, JSON.stringify(list));

  return json({ ok: true, project }, 201);
}

async function handleGetReviews(env, projectId) {
  if (!projectId) return json({ ok: false, error: "no_project" }, 400);
  const raw = await env.MC.get(KEYS.reviews(projectId));
  let reviews = [];
  try { reviews = raw ? JSON.parse(raw) : []; } catch {}
  return json({ ok: true, reviews: Array.isArray(reviews) ? reviews : [] });
}

async function handleAddReview(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }
  const project = clean(body.project, 100);
  const author = clean(body.author, 60) || "Аноним";
  const text = clean(body.text, 2000);
  const rating = Math.max(1, Math.min(5, Math.round(Number(body.rating) || 5)));

  if (!project || !text) return json({ ok: false, error: "missing_fields" }, 400);

  const projects = await listProjects(env);
  if (!projects.some((p) => p.id === project)) return json({ ok: false, error: "project_not_found" }, 404);

  const key = KEYS.reviews(project);
  let reviews = [];
  try { const raw = await env.MC.get(key); reviews = raw ? JSON.parse(raw) : []; } catch {}
  if (!Array.isArray(reviews)) reviews = [];

  const review = {
    id: crypto.randomUUID().replace(/-/g, "").slice(0, 16),
    author,
    rating,
    text,
    createdAt: Date.now(),
  };
  reviews.push(review);
  await env.MC.put(key, JSON.stringify(reviews));

  return json({ ok: true, review }, 201);
}

// ---------- Мессенджер: Telegram-стиль ----------
function tgDefaultChats() {
  return [
    { id: "saved", name: "Избранное", type: "chat", emoji: "📝" },
    { id: "friends", name: "Друзья", type: "chat", emoji: "👥" },
    { id: "survival", name: "Выживание", type: "group", emoji: "🏕️", members: 128 },
    { id: "mods", name: "Моды и сборки", type: "group", emoji: "⚙️", members: 342 },
    { id: "news", name: "Новости MC Mods", type: "channel", emoji: "📢", members: 1204 },
    { id: "updates", name: "Обновления сайта", type: "channel", emoji: "🚀", members: 815 },
  ];
}

function tgDefaultMessages() {
  const t = Date.now();
  return {
    saved: [
      { id: "s1", author: "Я", text: "Проверить новые моды для 1.20.1", ts: t - 86400000 },
    ],
    friends: [
      { id: "f1", author: "Alex", text: "Го играть вечером на сервере?", ts: t - 3600000 },
      { id: "f2", author: "Ты", text: "Давай! В 20:00 по МСК?", ts: t - 3500000 },
    ],
    survival: [
      { id: "g1", author: "KraftMaster", text: "Кто хочет строить город на выживании?", ts: t - 5400000 },
      { id: "g2", author: "MikooBuilds", text: "Я в деле, могу сделать стены и башни 🏰", ts: t - 5300000 },
      { id: "g3", author: "NightWalker", text: "Только не забудь фонари, а то мобы замучают 😅", ts: t - 5200000 },
    ],
    mods: [
      { id: "m1", author: "RedEngineer", text: "Вышла новая сборка модов — 60 модов, всё летает 💨", ts: t - 7200000 },
      { id: "m2", author: "GunSmith57", text: "Добавьте Firearms, с ним PvP намного интереснее", ts: t - 7100000 },
    ],
    news: [
      { id: "n1", author: "Админ", text: "📢 На сайт добавили раздел «Мессенджер» — общайтесь!", ts: t - 1800000 },
      { id: "n2", author: "Админ", text: "🔥 Ищем авторов карт и модов для каталога", ts: t - 1700000 },
    ],
    updates: [
      { id: "u1", author: "Админ", text: "🚀 Версия 2 сайта: загрузка файлов, отзывы и окно проекта", ts: t - 400000 },
    ],
  };
}

async function getTgChats(env) {
  const raw = await env.MC.get(KEYS.tgChats);
  if (raw) {
    try {
      const a = JSON.parse(raw);
      if (Array.isArray(a) && a.length) return a;
    } catch {}
  }
  const chats = tgDefaultChats();
  const msgs = tgDefaultMessages();
  await Promise.all([
    env.MC.put(KEYS.tgChats, JSON.stringify(chats)),
    ...Object.entries(msgs).map(([cid, arr]) => env.MC.put(KEYS.tgMsgs(cid), JSON.stringify(arr))),
  ]);
  return chats;
}

async function getTgMessages(env, chatId) {
  const raw = await env.MC.get(KEYS.tgMsgs(chatId));
  if (!raw) return [];
  try {
    const a = JSON.parse(raw);
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}

async function handleTgMessagesGet(env, chatId) {
  if (!chatId) return json({ ok: false, error: "no_chat" }, 400);
  const chats = await getTgChats(env);
  if (!chats.some((c) => c.id === chatId)) return json({ ok: false, error: "chat_not_found" }, 404);
  return json({ ok: true, messages: await getTgMessages(env, chatId) });
}

async function handleTgMessagesPost(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }
  const chatId = clean(body.chat, 40);
  const author = clean(body.author, 40) || "Гость";
  const text = clean(body.text, 2000);
  if (!chatId || !text) return json({ ok: false, error: "missing_fields" }, 400);
  const chats = await getTgChats(env);
  if (!chats.some((c) => c.id === chatId)) return json({ ok: false, error: "chat_not_found" }, 404);

  let msgs = await getTgMessages(env, chatId);
  const uid = cleanUid(body.uid);
  const message = {
    id: crypto.randomUUID().replace(/-/g, "").slice(0, 12),
    author,
    text,
    ts: Date.now(),
  };
  if (uid) message.uid = uid;
  msgs.push(message);
  if (msgs.length > 500) msgs = msgs.slice(-500);
  await env.MC.put(KEYS.tgMsgs(chatId), JSON.stringify(msgs));
  return json({ ok: true, message }, 201);
}

// ---------- Мессенджер: VK-стиль ----------
function svgPhoto(title, emoji, c1, c2) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/>` +
    `</linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/>` +
    `<text x="50%" y="46%" font-size="140" text-anchor="middle">${emoji}</text>` +
    `<text x="50%" y="63%" font-size="32" fill="#ffffff" font-family="Arial" text-anchor="middle">${title}</text>` +
    `</svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

function vkDefaultPosts() {
  const t = Date.now();
  return [
    {
      id: "vk1",
      author: "MikooBuilds",
      text: "Построил новый замок на выживании 🏰 Как вам? Строил 3 дня, внутри есть тайная комната 👀",
      image: svgPhoto("Замок на выживании", "🏰", "#2c3e50", "#4ca1af"),
      ts: t - 3600000,
      likes: 12,
    },
    {
      id: "vk2",
      author: "GunSmith57",
      text: "Ночные тесты нового оружия в шахте 🔫 Что думаете?",
      image: svgPhoto("Тесты оружия", "🔫", "#232526", "#414345"),
      ts: t - 7200000,
      likes: 8,
    },
    {
      id: "vk3",
      author: "WizardOfBlocks",
      text: "Просто скриншот заката над нашей базой. Ничего не добавлял, честно ✨",
      image: svgPhoto("Закат над базой", "🌅", "#ff7e5f", "#feb47b"),
      ts: t - 10800000,
      likes: 21,
    },
    {
      id: "vk4",
      author: "RedEngineer",
      text: "Собрал автоматическую ферму — 100% автоматизация, ни одного мода, только редстоун ⚙️",
      ts: t - 14400000,
      likes: 5,
    },
  ];
}

async function getVkPosts(env) {
  const raw = await env.MC.get(KEYS.vkPosts);
  if (raw) {
    try {
      const a = JSON.parse(raw);
      if (Array.isArray(a) && a.length) return a;
    } catch {}
  }
  const posts = vkDefaultPosts();
  await env.MC.put(KEYS.vkPosts, JSON.stringify(posts));
  return posts;
}

function isAllowedImage(s) {
  return s.startsWith("http://") || s.startsWith("https://") || s.startsWith("/api/file/") || s.startsWith("data:image/");
}

async function handleVkPostsPost(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }
  const author = clean(body.author, 40) || "Гость";
  const text = clean(body.text, 2000);
  let image = typeof body.image === "string" ? body.image.trim() : "";
  if (image.length > 200000 || (image && !isAllowedImage(image))) image = "";

  if (!text && !image) return json({ ok: false, error: "empty_post" }, 400);

  const posts = await getVkPosts(env);
  const uid = cleanUid(body.uid);
  const post = {
    id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    author,
    text,
    image: image || undefined,
    ts: Date.now(),
    likes: 0,
  };
  if (uid) post.uid = uid;
  if (!post.image) delete post.image;

  posts.unshift(post);
  if (posts.length > 200) posts.length = 200;
  await env.MC.put(KEYS.vkPosts, JSON.stringify(posts));
  return json({ ok: true, post }, 201);
}

async function handleVkLike(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }
  const id = clean(body.id, 60);
  if (!id) return json({ ok: false, error: "no_post" }, 400);
  const posts = await getVkPosts(env);
  const post = posts.find((p) => p.id === id);
  if (!post) return json({ ok: false, error: "post_not_found" }, 404);
  post.likes = (Number(post.likes) || 0) + 1;
  await env.MC.put(KEYS.vkPosts, JSON.stringify(posts));
  return json({ ok: true, likes: post.likes });
}

// ---------- Комментарии к постам ленты ----------
const MAX_COMMENT = 600;
const MAX_COMMENTS = 300;

async function handleVkCommentsGet(env, postId) {
  const id = clean(postId, 60);
  if (!id) return json({ ok: false, error: "no_post" }, 400);
  return json({ ok: true, comments: await readArray(env, KEYS.vkComments(id)) });
}

async function handleVkCommentPost(request, env) {
  const body = await readJson(request);
  if (!body) return json({ ok: false, error: "bad_json" }, 400);
  const postId = clean(body.post, 60);
  const author = clean(body.author, 40) || "Гость";
  const text = clean(body.text, MAX_COMMENT);
  if (!postId || !text) return json({ ok: false, error: "missing_fields" }, 400);

  const posts = await getVkPosts(env);
  const post = posts.find((p) => p.id === postId);
  if (!post) return json({ ok: false, error: "post_not_found" }, 404);

  const comments = await readArray(env, KEYS.vkComments(postId));
  const uid = cleanUid(body.uid);
  const comment = { id: newId(), author, text, ts: Date.now() };
  if (uid) comment.uid = uid;
  comments.push(comment);
  if (comments.length > MAX_COMMENTS) comments.splice(0, comments.length - MAX_COMMENTS);
  await env.MC.put(KEYS.vkComments(postId), JSON.stringify(comments));

  post.comments = comments.length;
  await env.MC.put(KEYS.vkPosts, JSON.stringify(posts));
  return json({ ok: true, comment, count: comments.length }, 201);
}

// ---------- Комментарии к сообщениям каналов ----------
async function handleTgCommentsGet(env, chatId, msgId) {
  const chat = clean(chatId, 40);
  const msg = clean(msgId, 40);
  if (!chat || !msg) return json({ ok: false, error: "missing_fields" }, 400);
  const chats = await getTgChats(env);
  if (!chats.some((c) => c.id === chat)) return json({ ok: false, error: "chat_not_found" }, 404);
  return json({ ok: true, comments: await readArray(env, KEYS.tgComments(chat, msg)) });
}

async function handleTgCommentPost(request, env) {
  const body = await readJson(request);
  if (!body) return json({ ok: false, error: "bad_json" }, 400);
  const chatId = clean(body.chat, 40);
  const msgId = clean(body.msg, 40);
  const author = clean(body.author, 40) || "Гость";
  const text = clean(body.text, MAX_COMMENT);
  if (!chatId || !msgId || !text) return json({ ok: false, error: "missing_fields" }, 400);

  const msgs = await getTgMessages(env, chatId);
  const msg = msgs.find((m) => m.id === msgId);
  if (!msg) return json({ ok: false, error: "message_not_found" }, 404);

  const comments = await readArray(env, KEYS.tgComments(chatId, msgId));
  const uid = cleanUid(body.uid);
  const comment = { id: newId(), author, text, ts: Date.now() };
  if (uid) comment.uid = uid;
  comments.push(comment);
  if (comments.length > MAX_COMMENTS) comments.splice(0, comments.length - MAX_COMMENTS);
  await env.MC.put(KEYS.tgComments(chatId, msgId), JSON.stringify(comments));

  msg.comments = comments.length;
  await env.MC.put(KEYS.tgMsgs(chatId), JSON.stringify(msgs));
  return json({ ok: true, comment, count: comments.length }, 201);
}

// ---------- Пользователи (вход через Telegram) ----------
async function handleUsersList(env) {
  const raw = await env.MC.get(KEYS.users);
  let list = [];
  try {
    list = raw ? JSON.parse(raw) : [];
  } catch {
    list = [];
  }
  if (!Array.isArray(list)) list = [];
  return json({
    ok: true,
    users: list.map((u) => ({
      id: String(u.id),
      nick: u.nick || "Игрок",
      username: u.username || "",
      hasAvatar: !!u.hasAvatar,
    })),
  });
}

async function handleAvatar(env, uid) {
  const id = cleanUid(uid);
  if (!id) return json({ ok: false, error: "no_user" }, 400);
  const data = await env.MC.get(KEYS.avatar(id));
  if (!data) return json({ ok: false, error: "no_avatar" }, 404);
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/.exec(data);
  if (!m) return json({ ok: false, error: "bad_avatar" }, 404);
  const bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  return new Response(bin, {
    status: 200,
    headers: {
      "Content-Type": m[1],
      "Cache-Control": "public, max-age=86400",
      ...CORS,
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = url.origin;
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }

    try {
      if (request.method === "GET" && path === "/") {
        return json({ ok: true, service: "mcmods-api", routes: ["/api/projects", "/api/upload", "/api/file/:key", "/api/reviews", "/api/tg/chats", "/api/tg/messages", "/api/tg/comments", "/api/vk/posts", "/api/vk/like", "/api/vk/comments", "/api/users", "/api/avatar"] });
      }

      if (request.method === "GET" && path === "/api/projects") {
        return json({ ok: true, projects: await listProjects(env) });
      }

      if (request.method === "POST" && path === "/api/projects") {
        return handleCreateProject(request, env, origin);
      }

      if (request.method === "POST" && path === "/api/upload") {
        return handleUpload(request, env, origin);
      }

      if (request.method === "GET" && path.startsWith("/api/file/")) {
        return handleFile(env, decodeURIComponent(path.slice("/api/file/".length)));
      }

      if (request.method === "GET" && path === "/api/reviews") {
        return handleGetReviews(env, url.searchParams.get("project"));
      }

      if (request.method === "POST" && path === "/api/reviews") {
        return handleAddReview(request, env);
      }

      if (request.method === "GET" && path === "/api/tg/chats") {
        return json({ ok: true, chats: await getTgChats(env) });
      }

      if (request.method === "GET" && path === "/api/tg/messages") {
        return handleTgMessagesGet(env, url.searchParams.get("chat"));
      }

      if (request.method === "POST" && path === "/api/tg/messages") {
        return handleTgMessagesPost(request, env);
      }

      if (request.method === "GET" && path === "/api/vk/posts") {
        return json({ ok: true, posts: await getVkPosts(env) });
      }

      if (request.method === "POST" && path === "/api/vk/posts") {
        return handleVkPostsPost(request, env);
      }

      if (request.method === "POST" && path === "/api/vk/like") {
        return handleVkLike(request, env);
      }

      if (request.method === "GET" && path === "/api/vk/comments") {
        return handleVkCommentsGet(env, url.searchParams.get("post"));
      }

      if (request.method === "POST" && path === "/api/vk/comments") {
        return handleVkCommentPost(request, env);
      }

      if (request.method === "GET" && path === "/api/users") {
        return handleUsersList(env);
      }

      if (request.method === "GET" && path === "/api/avatar") {
        return handleAvatar(env, url.searchParams.get("id"));
      }

      if (request.method === "GET" && path === "/api/tg/comments") {
        return handleTgCommentsGet(env, url.searchParams.get("chat"), url.searchParams.get("msg"));
      }

      if (request.method === "POST" && path === "/api/tg/comments") {
        return handleTgCommentPost(request, env);
      }

      return json({ ok: false, error: "not_found" }, 404);
    } catch (e) {
      return json({ ok: false, error: String((e && e.message) || e) }, 500);
    }
  },
};
