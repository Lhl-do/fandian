/* 饭点 · 静态版本地接口
 * 纯静态托管时没有 Node 服务，这里在浏览器里复刻 /api/config、/api/places、/api/route 的演示数据行为。
 * 线上真实高德数据需要服务端持有 Key，静态版不包含该能力。
 */
import { mockPlaces } from "./mock-data.js";

const realFetch = window.fetch.bind(window);

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function clamp(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

function optionalNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function parseLngLat(value) {
  if (!value) return null;
  const parts = String(value).split(",").map(Number);
  if (parts.length !== 2 || !parts.every(Number.isFinite)) return null;
  return { lng: parts[0], lat: parts[1] };
}

function haversine(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
}

function configBody() {
  return {
    ok: true,
    mode: "mock",
    hasAmapKey: false,
    amapJsKey: null,
    amapSecurityJsCode: null,
    defaultCenter: null,
  };
}

function placesBody(params) {
  const lng = optionalNumber(params.get("lng"));
  const lat = optionalNumber(params.get("lat"));
  if (lng === null || lat === null) return [400, { ok: false, error: "lng 与 lat 必填" }];
  try {
    const result = mockPlaces({
      lng,
      lat,
      radius: clamp(params.get("radius"), 100, 50000, 2000),
      keyword: String(params.get("keyword") || "").trim(),
      page: Math.round(clamp(params.get("page"), 1, 100, 1)),
      limit: Math.round(clamp(params.get("limit"), 1, 50, 30)),
    });
    return [200, { ok: true, ...result }];
  } catch (err) {
    return [400, { ok: false, error: String(err && err.message ? err.message : err) }];
  }
}

function routeBody(params) {
  const from = parseLngLat(params.get("from"));
  const to = parseLngLat(params.get("to"));
  if (!from || !to) return [400, { ok: false, error: "from 与 to 需为 lng,lat" }];
  const mode = params.get("mode") === "driving" ? "driving" : "walking";
  const distance = haversine(from, to);
  const speed = mode === "walking" ? 1.25 : 7;
  return [
    200,
    {
      ok: true,
      mode,
      distance,
      duration: Math.max(1, Math.round(distance / speed)),
      path: [
        [from.lng, from.lat],
        [to.lng, to.lat],
      ],
      source: "mock",
    },
  ];
}

function handleApi(pathname, params) {
  if (pathname === "/api/health") return [200, { ok: true, mode: "mock", uptime: 0 }];
  if (pathname === "/api/config") return [200, configBody()];
  if (pathname === "/api/places") return placesBody(params);
  if (pathname === "/api/route") return routeBody(params);
  return [404, { ok: false, error: "unknown api: " + pathname }];
}

window.fetch = async function fetchWithLocalApi(input, init) {
  const rawUrl = typeof input === "string" ? input : input && input.url ? input.url : String(input);
  let url = null;
  try {
    url = new URL(rawUrl, window.location.href);
  } catch {
    return realFetch(input, init);
  }

  if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/")) {
    return realFetch(input, init);
  }

  const [status, body] = handleApi(url.pathname, url.searchParams);
  return json(body, status);
};
