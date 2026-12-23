const STORE_KEY = "community_messages_v1";
const CACHE_KEY_URL = "https://noel-arcade-internal.local/api/community-messages-v1";

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function getStore(env) {
  return env?.COMMUNITY_KV || env?.STATS_KV || null;
}

function authorize(context) {
  const configuredPassword = context.env?.ADMIN_PASSWORD;
  if (!configuredPassword || typeof configuredPassword !== "string" || configuredPassword.trim().length < 4) {
    return {
      ok: false,
      status: 503,
      error: "Cloudflare Pages の環境変数 ADMIN_PASSWORD が未設定です。設定後にログインできます。",
    };
  }

  const authHeader = context.request.headers.get("Authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token || token !== configuredPassword.trim()) {
    return {
      ok: false,
      status: 401,
      error: "パスワードが正しくありません。",
    };
  }

  return { ok: true };
}

async function loadData(env) {
  const kv = getStore(env);
  if (kv) {
    try {
      const stored = await kv.get(STORE_KEY, "json");
      if (stored && typeof stored === "object") {
        return {
          comments: Array.isArray(stored.comments) ? stored.comments : [],
          ideas: Array.isArray(stored.ideas) ? stored.ideas : [],
        };
      }
    } catch {
      // Fallback
    }
  }

  if (typeof caches !== "undefined" && caches.default) {
    try {
      const cached = await caches.default.match(CACHE_KEY_URL);
      if (cached) {
        const stored = await cached.json();
        return {
          comments: Array.isArray(stored.comments) ? stored.comments : [],
          ideas: Array.isArray(stored.ideas) ? stored.ideas : [],
        };
      }
    } catch {
      // Fallback
    }
  }

  return { comments: [], ideas: [] };
}

async function saveData(env, data) {
  const kv = getStore(env);
  if (kv) {
    try {
      await kv.put(STORE_KEY, JSON.stringify(data));
    } catch {
      // Ignore
    }
  }

  if (typeof caches !== "undefined" && caches.default) {
    try {
      await caches.default.put(
        CACHE_KEY_URL,
        new Response(JSON.stringify(data), {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=31536000",
          },
        }),
      );
    } catch {
      // Ignore
    }
  }
}

export async function onRequestGet(context) {
  const auth = authorize(context);
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, auth.status);
  }

  const data = await loadData(context.env);
  return jsonResponse({
    hasPersistentStore: Boolean(getStore(context.env)),
    pendingComments: data.comments.filter((c) => c.status !== "approved"),
    approvedComments: data.comments.filter((c) => c.status === "approved"),
    ideas: data.ideas,
  });
}

export async function onRequestPost(context) {
  const auth = authorize(context);
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, auth.status);
  }

  let body;
  try {
    body = await context.request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }

  const action = body?.action;
  const id = typeof body?.id === "string" ? body.id : "";
  const kind = body?.kind === "idea" ? "idea" : "comment";

  if (!id || !["approve", "unpublish", "delete"].includes(action)) {
    return jsonResponse({ error: "Invalid moderation action" }, 400);
  }

  const data = await loadData(context.env);

  if (kind === "idea") {
    if (action === "delete") {
      data.ideas = data.ideas.filter((item) => item.id !== id);
    }
  } else {
    if (action === "delete") {
      data.comments = data.comments.filter((item) => item.id !== id);
    } else if (action === "approve") {
      data.comments = data.comments.map((item) =>
        item.id === id ? { ...item, status: "approved" } : item,
      );
    } else if (action === "unpublish") {
      data.comments = data.comments.map((item) =>
        item.id === id ? { ...item, status: "pending" } : item,
      );
    }
  }

  await saveData(context.env, data);

  return jsonResponse({
    ok: true,
    hasPersistentStore: Boolean(getStore(context.env)),
    pendingComments: data.comments.filter((c) => c.status !== "approved"),
    approvedComments: data.comments.filter((c) => c.status === "approved"),
    ideas: data.ideas,
  });
}
