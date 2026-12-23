const REACTION_KEYS = ["silly", "addicting", "hard", "chill", "cleared"];
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function emptyCounts() {
  return { silly: 0, addicting: 0, hard: 0, chill: 0, cleared: 0 };
}

function getStore(env) {
  return env?.COMMUNITY_KV || env?.STATS_KV || null;
}

function cacheUrlFor(gameId) {
  return `https://noel-arcade-internal.local/api/reactions-v1/${gameId}`;
}

async function loadReactions(env, gameId) {
  const kv = getStore(env);
  if (kv) {
    try {
      const stored = await kv.get(`reactions:${gameId}`, "json");
      if (stored && typeof stored === "object") {
        return { ...emptyCounts(), ...stored };
      }
    } catch {
      // Fallback to cache
    }
  }

  if (typeof caches !== "undefined" && caches.default) {
    try {
      const cached = await caches.default.match(cacheUrlFor(gameId));
      if (cached) {
        const stored = await cached.json();
        return { ...emptyCounts(), ...stored };
      }
    } catch {
      // Fallback to empty
    }
  }

  return emptyCounts();
}

async function saveReactions(env, gameId, counts) {
  const kv = getStore(env);
  if (kv) {
    try {
      await kv.put(`reactions:${gameId}`, JSON.stringify(counts));
    } catch {
      // Ignore KV write errors
    }
  }

  if (typeof caches !== "undefined" && caches.default) {
    try {
      await caches.default.put(
        cacheUrlFor(gameId),
        new Response(JSON.stringify(counts), {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=31536000",
          },
        }),
      );
    } catch {
      // Ignore Cache write errors
    }
  }
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const gameId = (url.searchParams.get("gameId") || "").trim();
  if (!SLUG_RE.test(gameId)) {
    return jsonResponse({ error: "Invalid gameId" }, 400);
  }
  const counts = await loadReactions(context.env, gameId);
  return jsonResponse({ gameId, counts });
}

export async function onRequestPost(context) {
  let body;
  try {
    body = await context.request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }

  const gameId = typeof body?.gameId === "string" ? body.gameId.trim() : "";
  const type = typeof body?.type === "string" ? body.type.trim() : "";
  const delta = body?.delta === -1 ? -1 : 1;

  if (!SLUG_RE.test(gameId) || !REACTION_KEYS.includes(type)) {
    return jsonResponse({ error: "Invalid reaction payload" }, 400);
  }

  const counts = await loadReactions(context.env, gameId);
  counts[type] = Math.max(0, (Number(counts[type]) || 0) + delta);
  await saveReactions(context.env, gameId, counts);

  return jsonResponse({ gameId, counts });
}
