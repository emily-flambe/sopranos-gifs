import adminHtml from "./admin.html";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    switch (url.pathname) {
      case "/api/embed":
        return embed(request, env);
      case "/gifs.json":
        return curatedGifs(request, env);
      case "/admin":
        return withAuth(request, () =>
          new Response(adminHtml, { headers: { "content-type": "text/html" } })
        );
      case "/api/admin/bank":
        return withAuth(request, () => adminBank(request, env));
      case "/api/admin/curate":
        return withAuth(request, () => curate(request, env));
      default:
        return env.ASSETS.fetch(request);
    }
  },
};

// The user explicitly opted for a hardcoded shared password on this toy app.
const PASSWORD = "hunter2";

function withAuth(request, handler) {
  const header = request.headers.get("authorization") || "";
  const [scheme, encoded] = header.split(" ");
  if (scheme === "Basic" && encoded) {
    const password = atob(encoded).split(":").slice(1).join(":");
    if (password === PASSWORD) return handler();
  }
  return new Response("Whaddya want, a password? Yeah. Exactly that.", {
    status: 401,
    headers: { "www-authenticate": 'Basic realm="Bada Bing back office"' },
  });
}

async function getExcluded(env) {
  return new Set((await env.CURATION.get("excluded", "json")) || []);
}

async function curatedGifs(request, env) {
  const [assetResp, excluded] = await Promise.all([
    env.ASSETS.fetch(request),
    getExcluded(env),
  ]);
  if (!assetResp.ok || excluded.size === 0) return assetResp;
  const gifs = await assetResp.json();
  return Response.json(
    gifs.filter((g) => !excluded.has(g.id)),
    { headers: { "cache-control": "no-store" } }
  );
}

async function adminBank(request, env) {
  const assetResp = await env.ASSETS.fetch(new Request(new URL("/gifs.json", request.url)));
  const gifs = await assetResp.json();
  const excluded = await getExcluded(env);
  return Response.json({
    gifs: gifs.map((g) => ({ ...g, excluded: excluded.has(g.id) })),
  });
}

async function curate(request, env) {
  if (request.method !== "POST") {
    return Response.json({ error: "POST only" }, { status: 405 });
  }
  const { id, action } = await request.json().catch(() => ({}));
  if (typeof id !== "string" || !["exclude", "restore"].includes(action)) {
    return Response.json({ error: "bad input" }, { status: 400 });
  }
  const excluded = await getExcluded(env);
  if (action === "exclude") excluded.add(id);
  else excluded.delete(id);
  await env.CURATION.put("excluded", JSON.stringify([...excluded]));
  return Response.json({ ok: true, excludedCount: excluded.size });
}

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
