export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/embed") {
      return embed(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};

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
