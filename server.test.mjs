import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { getParks, getWeather } from "./ExternalServices.mjs";
import { createAppServer } from "./server.mjs";
import { getLocalStorage, setLocalStorage } from "./Storage.mjs";

const activeServers = new Set();

async function startServer(options) {
  const server = createAppServer(options);
  activeServers.add(server);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    server,
  };
}

afterEach(async () => {
  await Promise.all(
    [...activeServers].map(
      (server) =>
        new Promise((resolve, reject) => {
          server.close((error) => {
            activeServers.delete(server);
            if (error) {
              reject(error);
            } else {
              resolve();
            }
          });
        }),
    ),
  );
});

test("parks endpoint proxies approved filters and keeps the NPS key server-side", async () => {
  let upstreamUrl;
  const { baseUrl } = await startServer({
    apiKey: "server-only-secret",
    fetchImpl: async (url) => {
      upstreamUrl = new URL(url);
      return Response.json({
        data: [{ parkCode: "yell", fullName: "Yellowstone National Park" }],
        total: "1",
      });
    },
  });

  const response = await fetch(
    `${baseUrl}/api/parks?q=Yellowstone&stateCode=WY&limit=3&api_key=ignored`,
  );
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.data[0].parkCode, "yell");
  assert.equal(upstreamUrl.searchParams.get("api_key"), "server-only-secret");
  assert.equal(upstreamUrl.searchParams.get("q"), "Yellowstone");
  assert.equal(upstreamUrl.searchParams.get("stateCode"), "WY");
  assert.equal(upstreamUrl.searchParams.get("limit"), "3");
  assert.equal(upstreamUrl.searchParams.has("api_key"), true);
  assert.equal(JSON.stringify(result).includes("server-only-secret"), false);
});

test("parks endpoint reports missing configuration without contacting NPS", async () => {
  let requestMade = false;
  const { baseUrl } = await startServer({
    apiKey: "",
    fetchImpl: async () => {
      requestMade = true;
      throw new Error("NPS must not be called");
    },
  });

  const response = await fetch(`${baseUrl}/api/parks`);
  const result = await response.json();

  assert.equal(response.status, 503);
  assert.match(result.error, /NPS_API_KEY/);
  assert.equal(requestMade, false);
});

test("parks endpoint validates filters and rejects non-GET requests", async () => {
  const { baseUrl } = await startServer({
    apiKey: "test-key",
    fetchImpl: async () => {
      throw new Error("Invalid requests must not reach NPS");
    },
  });

  const invalid = await fetch(`${baseUrl}/api/parks?limit=500`);
  assert.equal(invalid.status, 400);
  assert.match((await invalid.json()).error, /limit/);

  const method = await fetch(`${baseUrl}/api/parks`, { method: "POST" });
  assert.equal(method.status, 405);
  assert.equal(method.headers.get("allow"), "GET");
});

test("parks endpoint returns safe errors for NPS failures and invalid data", async () => {
  const failedServer = await startServer({
    apiKey: "test-key",
    fetchImpl: async () => new Response("private upstream body", { status: 401 }),
  });
  const failedResponse = await fetch(`${failedServer.baseUrl}/api/parks`);
  assert.equal(failedResponse.status, 502);
  assert.doesNotMatch(await failedResponse.text(), /private upstream body|test-key/);

  const invalidServer = await startServer({
    apiKey: "test-key",
    fetchImpl: async () => Response.json({ error: "unexpected" }),
  });
  const invalidResponse = await fetch(`${invalidServer.baseUrl}/api/parks`);
  assert.equal(invalidResponse.status, 502);
  assert.match((await invalidResponse.json()).error, /unexpected parks response/);
});

test("app serves its shell and a local JavaScript module", async () => {
  const { baseUrl } = await startServer();

  const html = await fetch(`${baseUrl}/`);
  assert.equal(html.status, 200);
  assert.match(await html.text(), /id="app"/);

  const module = await fetch(`${baseUrl}/AppRouter.mjs`);
  assert.equal(module.status, 200);
  assert.match(module.headers.get("content-type"), /javascript/);

  const hidden = await fetch(`${baseUrl}/.gitignore`);
  assert.equal(hidden.status, 404);
});

test("browser parks service calls the same-origin proxy and returns park data", async () => {
  let requestedUrl;
  const parks = await getParks({
    filters: { q: "Yosemite", stateCode: "CA", limit: 2 },
    fetchImpl: async (url) => {
      requestedUrl = new URL(url);
      return Response.json({
        data: [{ parkCode: "yose", fullName: "Yosemite National Park" }],
      });
    },
  });

  assert.equal(requestedUrl.pathname, "/api/parks");
  assert.equal(requestedUrl.searchParams.get("q"), "Yosemite");
  assert.equal(requestedUrl.searchParams.get("stateCode"), "CA");
  assert.equal(requestedUrl.searchParams.has("api_key"), false);
  assert.equal(parks[0].parkCode, "yose");
});

test("parks and weather services reject HTTP errors and missing data", async () => {
  await assert.rejects(
    getParks({
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: "NPS_API_KEY is missing" }), {
          status: 503,
          statusText: "Service Unavailable",
          headers: { "Content-Type": "application/json" },
        }),
    }),
    /NPS_API_KEY is missing/,
  );

  await assert.rejects(
    getParks({
      fetchImpl: async () => Response.json({}),
    }),
    /parks data array/,
  );

  await assert.rejects(getWeather({ latitude: 91, longitude: 0 }), /latitude/);
  await assert.rejects(
    getWeather({
      latitude: 40,
      longitude: -110,
      fetchImpl: async () => Response.json({}),
    }),
    /current weather data/,
  );
});

test("weather service returns forecast data from Open-Meteo", async () => {
  let requestedUrl;
  const weather = await getWeather({
    latitude: 40.7,
    longitude: -111.9,
    daily: ["temperature_2m_max"],
    fetchImpl: async (url) => {
      requestedUrl = new URL(url);
      return Response.json({
        latitude: 40.7,
        longitude: -111.9,
        current: { temperature_2m: 18 },
        daily: { time: ["2026-12-07"], temperature_2m_max: [20] },
      });
    },
  });

  assert.equal(requestedUrl.hostname, "api.open-meteo.com");
  assert.equal(requestedUrl.searchParams.get("latitude"), "40.7");
  assert.equal(requestedUrl.searchParams.get("longitude"), "-111.9");
  assert.equal(requestedUrl.searchParams.get("daily"), "temperature_2m_max");
  assert.equal(requestedUrl.searchParams.get("temperature_unit"), "fahrenheit");
  assert.equal(weather.current.temperature_2m, 18);
});

test("weather service requests current conditions and daily forecast by default", async () => {
  let requestedUrl;
  await getWeather({
    latitude: 40,
    longitude: -110,
    fetchImpl: async (url) => {
      requestedUrl = new URL(url);
      return Response.json({
        current: { temperature_2m: 55 },
        daily: { time: ["2026-12-07"] },
      });
    },
  });

  assert.match(requestedUrl.searchParams.get("current"), /apparent_temperature/);
  assert.match(requestedUrl.searchParams.get("daily"), /temperature_2m_max/);
  assert.match(requestedUrl.searchParams.get("daily"), /precipitation_sum/);
  assert.equal(requestedUrl.searchParams.get("precipitation_unit"), "inch");
  assert.equal(requestedUrl.searchParams.get("wind_speed_unit"), "mph");
});

test("local storage helpers round-trip values and fall back for invalid JSON", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const trip = { name: "Desert weekend", parkCode: "zion" };
  const favorites = ["zion", "grca"];

  assert.deepEqual(getLocalStorage("missing", [], storage), []);
  setLocalStorage("trip", trip, storage);
  setLocalStorage("favorites", favorites, storage);
  assert.deepEqual(getLocalStorage("trip", null, storage), trip);
  assert.deepEqual(getLocalStorage("favorites", [], storage), favorites);

  values.set("broken", "{not-json");
  assert.deepEqual(getLocalStorage("broken", { recovered: true }, storage), {
    recovered: true,
  });
});

test("parks endpoint reports upstream rate limits clearly", async () => {
  const { baseUrl } = await startServer({
    apiKey: "test-key",
    fetchImpl: async () => new Response("limited", { status: 429 }),
  });

  const response = await fetch(`${baseUrl}/api/parks`);
  assert.equal(response.status, 429);
  assert.match((await response.json()).error, /rate limit/i);
});
