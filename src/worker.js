import adminHtml from "./admin.html";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    switch (url.pathname) {
      case "/api/embed":
        return embed(request, env);
      case "/gifs.json":
        return curatedGifs(request, env);
      case "/embeddings.json":
        return mergedEmbeddings(request, env);
      case "/admin":
        return withAuth(request, () =>
          new Response(adminHtml, { headers: { "content-type": "text/html" } })
        );
      case "/admin/login":
        return login(request);
      case "/api/admin/bank":
        return withAuth(request, () => adminBank(request, env));
      case "/api/admin/whack":
        return withAuth(request, () => whack(request, env));
      case "/api/admin/add":
        return withAuth(request, () => addGif(request, env));
      default:
        return env.ASSETS.fetch(request);
    }
  },
};

// ---------- auth (hardcoded shared password at the user's explicit request) ----------

const PASSWORD = "hunter2";
const COOKIE = "bing_pass";

function authed(request) {
  const cookies = request.headers.get("cookie") || "";
  return cookies.split(/;\s*/).includes(`${COOKIE}=${PASSWORD}`);
}

function withAuth(request, handler) {
  if (authed(request)) return handler();
  if (request.headers.get("accept")?.includes("text/html")) {
    return new Response(LOGIN_PAGE, {
      status: 401,
      headers: { "content-type": "text/html" },
    });
  }
  return Response.json({ error: "unauthorized" }, { status: 401 });
}

async function login(request) {
  if (request.method !== "POST") return Response.redirect(new URL("/admin", request.url), 302);
  const form = await request.formData().catch(() => null);
  if (form?.get("password") === PASSWORD) {
    return new Response(null, {
      status: 302,
      headers: {
        location: "/admin",
        "set-cookie": `${COOKIE}=${PASSWORD}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`,
      },
    });
  }
  return new Response(LOGIN_PAGE.replace("<!--err-->", "<p class='err'>Wrong password.</p>"), {
    status: 401,
    headers: { "content-type": "text/html" },
  });
}

const LOGIN_PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Admin</title><meta name="robots" content="noindex"><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#14100d;color:#efe6d8;font-family:Georgia,serif}
form{background:#201914;border:1px solid #3a2f24;border-radius:10px;padding:2rem;text-align:center}
h1{margin:0 0 1rem;font-weight:normal;letter-spacing:.05em;font-size:1.3rem}
input{font-family:inherit;font-size:1rem;padding:.6rem 1rem;border-radius:6px;border:1px solid #3a2f24;background:#14100d;color:#efe6d8;outline:none}
input:focus{border-color:#c9a227}
button{font-family:inherit;font-size:1rem;margin-left:.5rem;padding:.6rem 1.2rem;border:none;border-radius:6px;background:#b3202c;color:#fff;cursor:pointer}
.err{color:#b3202c}
</style></head><body>
<form method="POST" action="/admin/login">
<h1>Admin</h1>
<!--err-->
<input type="password" name="password" placeholder="password" autofocus autocomplete="current-password">
<button type="submit">Log in</button>
</form></body></html>`;

// ---------- curation state ----------

async function getExcluded(env) {
  return new Set((await env.CURATION.get("excluded", "json")) || []);
}

// map: id -> {gif fields..., vector}
async function getAdded(env) {
  return (await env.CURATION.get("added", "json")) || {};
}

async function bankGifs(env, requestUrl) {
  const resp = await env.ASSETS.fetch(new Request(new URL("/gifs.json", requestUrl)));
  return resp.json();
}

async function curatedGifs(request, env) {
  const [gifs, excluded, added] = await Promise.all([
    bankGifs(env, request.url),
    getExcluded(env),
    getAdded(env),
  ]);
  const live = gifs.filter((g) => !excluded.has(g.id));
  for (const [id, entry] of Object.entries(added)) {
    if (excluded.has(id) || live.some((g) => g.id === id)) continue;
    const { vector, ...gif } = entry;
    live.push(gif);
  }
  return Response.json(live, { headers: { "cache-control": "no-store" } });
}

async function mergedEmbeddings(request, env) {
  const [assetResp, added] = await Promise.all([
    env.ASSETS.fetch(request),
    getAdded(env),
  ]);
  const entries = Object.entries(added).filter(([, e]) => e.vector);
  if (!assetResp.ok || entries.length === 0) return assetResp;
  const emb = await assetResp.json();
  for (const [id, e] of entries) {
    if (emb.ids.includes(id)) continue;
    emb.ids.push(id);
    emb.vectors.push(e.vector);
  }
  return Response.json(emb, { headers: { "cache-control": "no-store" } });
}

async function adminBank(request, env) {
  const [gifs, excluded, added] = await Promise.all([
    bankGifs(env, request.url),
    getExcluded(env),
    getAdded(env),
  ]);
  const live = gifs.filter((g) => !excluded.has(g.id)).map((g) => ({ ...g, source: "bank" }));
  for (const [id, entry] of Object.entries(added)) {
    if (excluded.has(id) || live.some((g) => g.id === id)) continue;
    const { vector, ...gif } = entry;
    live.push({ ...gif, source: "added" });
  }
  return Response.json({ gifs: live });
}

// Permanent removal, no undo: excluded ids accumulate in KV forever and
// added entries are deleted outright.
async function whack(request, env) {
  if (request.method !== "POST") return Response.json({ error: "POST only" }, { status: 405 });
  const { id } = await request.json().catch(() => ({}));
  if (typeof id !== "string" || !id) return Response.json({ error: "bad input" }, { status: 400 });
  const [excluded, added] = await Promise.all([getExcluded(env), getAdded(env)]);
  excluded.add(id);
  delete added[id];
  await Promise.all([
    env.CURATION.put("excluded", JSON.stringify([...excluded])),
    env.CURATION.put("added", JSON.stringify(added)),
  ]);
  return Response.json({ ok: true });
}

// ---------- adding GIFs ----------

const GIPHY_KEY = "Gc7131jiJuvI7IdN0HZ1D7nh0ow5BU6g"; // giphy.com's own web-client key

function parseGiphyId(input) {
  const s = input.trim();
  if (/^[A-Za-z0-9]{8,}$/.test(s)) return s;
  const m =
    s.match(/giphy\.com\/(?:gifs|stickers|embed)\/(?:.*-)?([A-Za-z0-9]{8,})/) ||
    s.match(/giphy\.com\/media\/(?:v1\.[^/]+\/)?([A-Za-z0-9]{8,})/);
  return m ? m[1] : null;
}

async function addGif(request, env) {
  if (request.method !== "POST") return Response.json({ error: "POST only" }, { status: 405 });
  const body = await request.json().catch(() => ({}));
  const id = parseGiphyId(body.url || "");
  const caption = (body.caption || "").trim().slice(0, 400);
  if (!id) return Response.json({ error: "could not parse a Giphy URL or id" }, { status: 400 });

  const apiResp = await fetch(`https://api.giphy.com/v1/gifs/${id}?api_key=${GIPHY_KEY}`);
  if (!apiResp.ok) return Response.json({ error: `Giphy lookup failed (${apiResp.status})` }, { status: 502 });
  const data = (await apiResp.json()).data;
  if (!data?.id) return Response.json({ error: "GIF not found on Giphy" }, { status: 404 });

  const title = (data.title || "").trim() || "The Sopranos GIF";
  const slug = data.slug || "";
  const tags = slug.split("-").slice(0, -1).filter((w) => w && !/^\d+$/.test(w));
  const original = data.images?.original || {};

  const text = [caption, title, tags.join(" ")].filter(Boolean).join(" . ").slice(0, 500);
  const ai = await env.AI.run("@cf/baai/bge-small-en-v1.5", { text: [text] });
  const vector = ai.data[0].map((x) => Math.round(x * 1e4) / 1e4);

  const gif = {
    id: data.id,
    title,
    author: data.username || "",
    url: original.url || `https://media.giphy.com/media/${data.id}/giphy.gif`,
    width: parseInt(original.width || 480, 10),
    height: parseInt(original.height || 360, 10),
    tags,
    caption,
  };

  const [added, excluded] = await Promise.all([getAdded(env), getExcluded(env)]);
  excluded.delete(data.id); // adding un-whacks: an explicit re-add wins over an old whack
  added[data.id] = { ...gif, vector };
  await Promise.all([
    env.CURATION.put("added", JSON.stringify(added)),
    env.CURATION.put("excluded", JSON.stringify([...excluded])),
  ]);
  return Response.json({ ok: true, gif });
}

// ---------- embeddings API ----------

const MODEL = "@cf/baai/bge-small-en-v1.5";
// BGE asymmetric retrieval: queries get this prefix, documents don't.
const QUERY_PREFIX = "Represent this sentence for searching relevant passages: ";

async function embed(request, env) {
  let texts, mode;
  if (request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    texts = Array.isArray(body.texts) ? body.texts.slice(0, 25) : null;
    mode = body.mode === "doc" ? "doc" : "query";
  } else {
    const q = (new URL(request.url).searchParams.get("q") || "").trim();
    texts = q ? [q] : null;
    mode = "query";
  }
  if (!texts || !texts.every((t) => typeof t === "string" && t.length <= 500)) {
    return Response.json({ error: "bad input" }, { status: 400 });
  }
  const input = mode === "query" ? texts.map((t) => QUERY_PREFIX + t) : texts;
  const res = await env.AI.run(MODEL, { text: input });
  return Response.json(
    { vectors: res.data },
    { headers: { "cache-control": "public, max-age=604800" } }
  );
}
