// MC Mods & Maps API — Cloudflare Worker (KV-backed catalog, uploads, reviews)

const KEYS = {
  projects: "projects",
  reviews: (projectId) => `reviews:${projectId}`,
  file: (key) => `file:${key}`,
  meta: (key) => `meta:${key}`,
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
        return json({ ok: true, service: "mcmods-api", routes: ["/api/projects", "/api/upload", "/api/file/:key", "/api/reviews"] });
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

      return json({ ok: false, error: "not_found" }, 404);
    } catch (e) {
      return json({ ok: false, error: String((e && e.message) || e) }, 500);
    }
  },
};
