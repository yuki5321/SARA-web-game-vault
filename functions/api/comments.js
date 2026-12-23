const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STORE_KEY = "community_messages_v1";
const CACHE_KEY_URL = "https://noel-arcade-internal.local/api/community-messages-v1";

// Block URLs, emails, phone numbers, and social IDs to prevent spam & child PII leaks
const BLOCKED_PATTERNS = [
  /https?:\/\//i,
  /www\./i,
  /\b[a-z0-9-]+\.(com|net|org|jp|co\.jp|xyz|info|biz|io|gg|me)\b/i,
  /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/,
  /\b0\d{1,4}[-\s]?\d{1,4}[-\s]?\d{3,4}\b/,
  /\d{10,12}/,
  /(line\s*id|ラインid|インスタ|instagram|discord\.gg|t\.me|tiktok)/i,
];

// Basic Japanese & English abuse / spam word filter
const NG_WORDS = [
  "死ね", "しね", "殺す", "ころす", "消えろ", "きえろ", "キモい", "きもい", "クズ", "くず", "ゴミ", "ごみ",
  "バカ", "ばか", "アホ死", "うざい", "ウザい", "氏ね", "シネ", "ファック", "ちんこ", "まんこ", "セックス",
  "fuck", "shit", "bitch", "asshole", "bastard", "porn", "casino", "viagra", "crypto",
];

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

function sanitizeText(text) {
  return String(text || "")
    .replace(/\r\n?/g, "\n")
    .replace(/[<>]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function checkSafety(text) {
  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(text)) {
      return "URL・メールアドレス・電話番号・SNS IDは投稿できません（安全のためブロックしました）。";
    }
  }
  const normalized = text.toLowerCase();
  for (const word of NG_WORDS) {
    if (normalized.includes(word.toLowerCase())) {
      return "不適切な表現が含まれている可能性があるため送信できませんでした。やさしく書き直してみてね。";
    }
  }
  return null;
}

async function isRateLimited(request) {
  if (typeof caches === "undefined" || !caches.default) return false;
  const ip = request.headers.get("CF-Connecting-IP") || "anon";
  const rateKey = `https://noel-arcade-internal.local/api/rate-limit/${encodeURIComponent(ip)}`;
  try {
    const existing = await caches.default.match(rateKey);
    if (existing) return true;
    await caches.default.put(
      rateKey,
      new Response("1", {
        headers: { "Cache-Control": "public, max-age=25" },
      }),
    );
  } catch {
    return false;
  }
  return false;
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const gameId = (url.searchParams.get("gameId") || "").trim();
  if (!SLUG_RE.test(gameId)) {
    return jsonResponse({ error: "Invalid gameId" }, 400);
  }

  const data = await loadData(context.env);
  const approved = data.comments
    .filter((item) => item.gameId === gameId && item.status === "approved")
    .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
    .slice(0, 50)
    .map(({ id, nickname, message, createdAt }) => ({
      id,
      nickname,
      message,
      createdAt,
    }));

  return jsonResponse({ gameId, comments: approved });
}

export async function onRequestPost(context) {
  let body;
  try {
    body = await context.request.json();
  } catch {
    return jsonResponse({ error: "リクエスト形式が正しくありません。" }, 400);
  }

  // Honeypot anti-bot field (must remain empty)
  if (typeof body?.website === "string" && body.website.trim().length > 0) {
    return jsonResponse({ ok: true, status: "pending" }, 200);
  }

  if (await isRateLimited(context.request)) {
    return jsonResponse({ error: "連続投稿は少し待ってから送ってね（約30秒後）。" }, 429);
  }

  const kind = body?.kind === "idea" ? "idea" : "comment";
  const gameId = typeof body?.gameId === "string" ? body.gameId.trim() : "";
  const nickname = sanitizeText(body?.nickname || "").slice(0, 20) || "ななし";
  const maxLen = kind === "idea" ? 160 : 120;
  const message = sanitizeText(body?.message || "");

  if (kind === "comment" && !SLUG_RE.test(gameId)) {
    return jsonResponse({ error: "ゲームIDが正しくありません。" }, 400);
  }

  if (message.length < 2) {
    return jsonResponse({ error: "2文字以上で入力してね。" }, 400);
  }

  if (message.length > maxLen) {
    return jsonResponse({ error: `${maxLen}文字以内で入力してね。` }, 400);
  }

  const safetyError = checkSafety(`${nickname} ${message}`);
  if (safetyError) {
    return jsonResponse({ error: safetyError }, 400);
  }

  const data = await loadData(context.env);
  const entry = {
    id: crypto.randomUUID(),
    nickname,
    message,
    createdAt: new Date().toISOString(),
    status: "pending",
    ...(kind === "comment" ? { gameId } : {}),
  };

  if (kind === "idea") {
    data.ideas.unshift(entry);
    data.ideas = data.ideas.slice(0, 200);
  } else {
    data.comments.unshift(entry);
    data.comments = data.comments.slice(0, 500);
  }

  await saveData(context.env, data);

  return jsonResponse({
    ok: true,
    status: "pending",
    hasPersistentStore: Boolean(getStore(context.env)),
  });
}
