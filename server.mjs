import { access, readFile } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const APP_DIRECTORY = fileURLToPath(new URL(".", import.meta.url));
const NPS_PARKS_URL = "https://developer.nps.gov/api/v1/parks";
const MAX_LIMIT = 50;
const ALLOWED_FILTERS = new Set(["q", "stateCode", "parkCode", "limit", "start"]);
const CONTENT_TYPES = new Map([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".js", "text/javascript; charset=utf-8"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".webp", "image/webp"],
]);

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(data));
}

function getNpsFilters(searchParams) {
  const filters = new URLSearchParams();
  for (const [key, value] of searchParams) {
    if (ALLOWED_FILTERS.has(key) && value.trim()) {
      filters.set(key, value.trim());
    }
  }

  const limit = Number(filters.get("limit") ?? 12);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new Error(`limit must be an integer between 1 and ${MAX_LIMIT}.`);
  }
  filters.set("limit", String(limit));

  const start = Number(filters.get("start") ?? 0);
  if (!Number.isInteger(start) || start < 0) {
    throw new Error("start must be a non-negative integer.");
  }
  filters.set("start", String(start));

  for (const key of ["q", "stateCode", "parkCode"]) {
    const value = filters.get(key);
    if (value && value.length > 100) {
      throw new Error(`${key} must be 100 characters or fewer.`);
    }
  }

  if (filters.has("stateCode") && !/^[a-zA-Z, ]+$/.test(filters.get("stateCode"))) {
    throw new Error("stateCode contains unsupported characters.");
  }
  if (filters.has("parkCode") && !/^[a-zA-Z0-9, -]+$/.test(filters.get("parkCode"))) {
    throw new Error("parkCode contains unsupported characters.");
  }

  return filters;
}

async function handleParksApi(request, response, searchParams, {
  apiKey,
  fetchImpl,
}) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    sendJson(response, 405, { error: "Only GET requests are supported." });
    return;
  }

  if (!apiKey) {
    sendJson(response, 503, {
      error: "The NPS service is not configured. Set the NPS_API_KEY environment variable.",
    });
    return;
  }

  let filters;
  try {
    filters = getNpsFilters(searchParams);
  } catch (error) {
    sendJson(response, 400, { error: error.message });
    return;
  }

  const npsUrl = new URL(NPS_PARKS_URL);
  npsUrl.searchParams.set("api_key", apiKey);
  for (const [key, value] of filters) {
    npsUrl.searchParams.set(key, value);
  }

  let npsResponse;
  try {
    npsResponse = await fetchImpl(npsUrl, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    sendJson(response, 502, {
      error: "Unable to reach the National Park Service. Please try again.",
    });
    return;
  }

  if (!npsResponse.ok) {
    if (npsResponse.status === 429) {
      sendJson(response, 429, {
        error: "The park service rate limit has been reached. Please wait and try again.",
      });
      return;
    }
    if (npsResponse.status === 401 || npsResponse.status === 403) {
      sendJson(response, 502, {
        error: "The park service rejected its configured credentials.",
      });
      return;
    }
    sendJson(response, 502, {
      error: `National Park Service request failed (${npsResponse.status}).`,
    });
    return;
  }

  let data;
  try {
    data = await npsResponse.json();
  } catch {
    sendJson(response, 502, {
      error: "National Park Service returned invalid JSON.",
    });
    return;
  }

  if (!data || !Array.isArray(data.data)) {
    sendJson(response, 502, {
      error: "National Park Service returned an unexpected parks response.",
    });
    return;
  }

  sendJson(response, 200, data);
}

async function handleStaticFile(request, response, pathname, publicDirectory) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end();
    return;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    response.writeHead(400);
    response.end("Invalid URL path");
    return;
  }

  if (decodedPath.split("/").some((segment) => segment.startsWith("."))) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }

  const relativePath = decodedPath === "/" ? "index.html" : decodedPath.slice(1);
  const filePath = resolve(publicDirectory, relativePath);
  if (!filePath.startsWith(`${resolve(publicDirectory)}${sep}`)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  try {
    await access(filePath);
    const content = request.method === "HEAD" ? null : await readFile(filePath);
    response.writeHead(200, {
      "Cache-Control": "no-cache",
      "Content-Type": CONTENT_TYPES.get(extname(filePath)) ?? "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    });
    if (request.method === "HEAD") {
      response.end();
    } else {
      response.end(content);
    }
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
  }
}

export function createAppServer({
  apiKey = process.env.NPS_API_KEY,
  fetchImpl = globalThis.fetch,
  publicDirectory = APP_DIRECTORY,
} = {}) {
  return createHttpServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");

    const requestUrl = new URL(request.url, "http://localhost");
    if (requestUrl.pathname === "/api/parks") {
      await handleParksApi(request, response, requestUrl.searchParams, {
        apiKey,
        fetchImpl,
      });
      return;
    }

    await handleStaticFile(request, response, requestUrl.pathname, publicDirectory);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be a valid TCP port.");
  }

  const server = createAppServer();
  server.listen(port, "0.0.0.0", () => {
    console.log(`TrailMark server listening on port ${port}`);
  });
}
