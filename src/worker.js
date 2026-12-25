import { handleMunduProxy, handleLocalGame, addMunduLink } from "./mundu-jolastuak.js";
import { handleAtariaApi, handleNewsApi } from "./ataria.js";
import { DurableObject } from "cloudflare:workers";

function validRoom(v) {
  return typeof v === "string" && /^[a-zA-Z0-9_-]{12,80}$/.test(v);
}
function validSide(v) {
  return v === "host" || v === "guest";
}
function validGame(v) {
  return v === "pilota" || v === "zesta" || v === "artzain";
}
function safeName(v) {
  return String(v || "").replace(/[^\p{L}\p{N} _.-]/gu, "").slice(0, 24) || "JOKALARIA";
}
function sendJson(ws, obj) {
  try { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); } catch {}
}

// An iPhone only plays a video that is handed out in pieces, and the files of the web go out whole: the one on the cover is cut here.
async function sendInPieces(request, env) {
  const ask = new Headers(request.headers);
  ask.delete("Range"); ask.delete("If-Range");
  const whole = await env.ASSETS.fetch(new Request(request.url, { method: request.method, headers: ask }));
  const headers = new Headers(whole.headers);
  headers.set("Accept-Ranges", "bytes");

  const want = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") || "");
  const known = request.headers.get("If-Range");
  if (request.method !== "GET" || whole.status !== 200 || !want || !(want[1] || want[2]) || (known && known !== whole.headers.get("ETag"))) {
    return new Response(whole.body, { status: whole.status, headers });
  }

  const body = await whole.arrayBuffer(), size = body.byteLength;
  const from = want[1] ? +want[1] : Math.max(0, size - +want[2]);
  const to = want[1] && want[2] ? Math.min(+want[2], size - 1) : size - 1;
  if (from > to) return new Response(null, { status: 416, headers: { "Accept-Ranges": "bytes", "Content-Range": `bytes */${size}` } });
  headers.set("Content-Range", `bytes ${from}-${to}/${size}`);
  headers.set("Content-Length", String(to - from + 1));
  return new Response(body.slice(from, to + 1), { status: 206, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (/^\/media\/gau-beltza-azala(-txikia)?\.mp4$/.test(url.pathname)) return sendInPieces(request, env);
    if (url.pathname === "/klasiko" || url.pathname.startsWith("/klasiko/")) {
      const response = await env.ASSETS.fetch(request);
      if (!response.ok || !/text\/html/i.test(response.headers.get("content-type") || "")) return response;
      return new HTMLRewriter().on("head", {
        element(el) { el.append('<script defer src="/klasiko/bridge.js"></script>', {html:true}); }
      }).transform(response);
    }
    if (url.pathname.startsWith("/mundu-jolastuak/games/")) return handleLocalGame(request,env);
    if (url.pathname.startsWith("/mundu-jolastuak/original/")) return handleMunduProxy(request);
    if (url.pathname === "/" || url.pathname === "/index.html") return env.ASSETS.fetch(request);
    if(url.pathname==="/garena/api/news")return handleNewsApi(request);
if (url.pathname === "/ataria/api/catalog" || url.pathname === "/garena/api/catalog") {
      return handleAtariaApi(request);
    }

    if (["/ataria/api/click","/ataria/api/ranking","/garena/api/click","/garena/api/ranking"].includes(url.pathname)) {
      const stub = env.ATARIA_STATS.getByName("global");
      const target = new URL(request.url);
      target.hostname = "ataria-stats";
      target.pathname = target.pathname.replace(/^\/garena\//,"/ataria/");
      return stub.fetch(new Request(target, request));
    }

    if (url.pathname === "/health") {
      return new Response(JSON.stringify({ ok: true, service: "euskaraz-games-ws", ts: Date.now() }), {
        headers: { "content-type": "application/json", "cache-control": "no-store" }
      });
    }

    if (url.pathname === "/ws") {
      if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
        return new Response("WebSocket upgrade required", { status: 426 });
      }

      const room = url.searchParams.get("room") || "";
      const side = url.searchParams.get("side") || "";
      const game = url.searchParams.get("game") || "";

      if (!validRoom(room) || !validSide(side) || !validGame(game)) {
        return new Response("Bad room parameters", { status: 400 });
      }

      const stub = env.GAME_ROOM.getByName(room);
      return stub.fetch(request);
    }

    return env.ASSETS.fetch(request);
  }
};

export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
  }

  sockets() {
    return this.ctx.getWebSockets().map(ws => ({
      ws,
      a: ws.deserializeAttachment() || {}
    }));
  }

  notifyPairState() {
    const list = this.sockets();
    const host = list.find(x => x.a.side === "host");
    const guest = list.find(x => x.a.side === "guest");

    if (host && guest && host.a.game === guest.a.game) {
      sendJson(host.ws, { sys: "paired", peerName: guest.a.name, game: host.a.game });
      sendJson(guest.ws, { sys: "paired", peerName: host.a.name, game: guest.a.game });
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    const side = url.searchParams.get("side");
    const game = url.searchParams.get("game");
    const name = safeName(url.searchParams.get("name"));

    const current = this.sockets();

    // A room is locked to one game.
    const existingGame = current.find(x => x.a.game)?.a.game;
    if (existingGame && existingGame !== game) {
      return new Response("Room belongs to another game", { status: 409 });
    }

    // Reconnect: replace the old socket for the same side.
    for (const x of current) {
      if (x.a.side === side) {
        try { x.ws.close(4001, "replaced"); } catch {}
      }
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      side,
      game,
      name,
      joinedAt: Date.now()
    });

    sendJson(server, { sys: "ready", side, game });
    this.notifyPairState();

    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, message) {
    const me = ws.deserializeAttachment() || {};

    if (typeof message === "string") {
      // Small control messages handled at the room server.
      if (message.length < 256 && message.includes('"sys":"ping"')) {
        try {
          const p = JSON.parse(message);
          if (p?.sys === "ping") {
            sendJson(ws, { sys: "pong", t: p.t || 0, server: Date.now() });
            return;
          }
        } catch {}
      }
      if (message.length > 256 * 1024) {
        try { ws.close(1009, "message too large"); } catch {}
        return;
      }
    }

    // Fast relay to the opposite player only.
    for (const x of this.sockets()) {
      if (x.ws === ws) continue;
      if (x.a.side === me.side) continue;
      if (x.a.game !== me.game) continue;
      try {
        if (x.ws.readyState === 1) x.ws.send(message);
      } catch {}
    }
  }

  webSocketClose(ws, code, reason) {
    if (code === 4001) return; // transparent reconnect replacement
    const me = ws.deserializeAttachment() || {};
    for (const x of this.sockets()) {
      if (x.ws === ws || x.a.side === me.side || x.a.game !== me.game) continue;
      sendJson(x.ws, { sys: "peer_left", side: me.side, reason: String(reason || "") });
    }
  }

  webSocketError(ws) {
    try { ws.close(1011, "websocket error"); } catch {}
  }
}

export class AtariaStats extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/ataria/api/click") {
      if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405 });
      let body;
      try { body = await request.json(); } catch { return new Response("Bad Request", { status: 400 }); }

      const itemUrl = String(body?.url || "").slice(0, 1200);
      const title = String(body?.title || "").slice(0, 180);
      const category = String(body?.category || "").slice(0, 40);
      const source = String(body?.source || "").slice(0, 80);
      if (!itemUrl.startsWith("https://") || !title) return new Response("Bad Request", { status: 400 });

      const key = "item:" + itemUrl;
      const current = (await this.ctx.storage.get(key)) || {
        url: itemUrl, title, category, source, count: 0, lastOpenedAt: null
      };
      current.title = title || current.title;
      current.category = category || current.category;
      current.source = source || current.source;
      current.count = Number(current.count || 0) + 1;
      current.lastOpenedAt = new Date().toISOString();
      const day = current.lastOpenedAt.slice(0,10);
      current.daily = current.daily && typeof current.daily === "object" ? current.daily : {};
      current.daily[day] = Number(current.daily[day] || 0) + 1;
      const days = Object.keys(current.daily).sort().reverse();
      for (const d of days.slice(14)) delete current.daily[d];
      await this.ctx.storage.put(key, current);

      return Response.json({ ok: true, count: current.count, today: current.daily[day] }, {
        headers: { "cache-control": "no-store" }
      });
    }

    if (url.pathname === "/ataria/api/ranking") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method Not Allowed", { status: 405, headers: { allow: "GET, HEAD" } });
      }
      const entries = await this.ctx.storage.list({ prefix: "item:" });
      const category = String(url.searchParams.get("category") || "").slice(0,40);
      const period = String(url.searchParams.get("period") || "");
      const day = new Date().toISOString().slice(0,10);
      const ranking = [...entries.values()]
        .filter(x => x && x.url && x.title && (!category || x.category === category))
        .map(x => ({...x, periodCount: period === "today" ? Number(x.daily?.[day] || 0) : Number(x.count || 0)}))
        .filter(x => period !== "today" || x.periodCount > 0)
        .sort((a,b) => (Number(b.periodCount||0)-Number(a.periodCount||0)) || String(b.lastOpenedAt||"").localeCompare(String(a.lastOpenedAt||"")))
        .slice(0, 20);
      const payload = JSON.stringify({ ranking, period: period || "all", category: category || null, generatedAt: new Date().toISOString() });
      return new Response(request.method === "HEAD" ? null : payload, {
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
      });
    }

    return new Response("Not Found", { status: 404 });
  }
}
