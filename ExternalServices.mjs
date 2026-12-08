const NPS_PARKS_URL = "https://developer.nps.gov/api/v1/parks";
const OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast";

const CURRENT_WEATHER_FIELDS = [
  "temperature_2m",
  "relative_humidity_2m",
  "apparent_temperature",
  "is_day",
  "precipitation",
  "weather_code",
  "wind_speed_10m",
];

async function requestJson(serviceName, url, fetchImpl) {
  if (typeof fetchImpl !== "function") {
    throw new Error("A fetch implementation is required.");
  }

  let response;
  try {
    response = await fetchImpl(url);
  } catch (error) {
    throw new Error(`${serviceName} request failed: ${error.message}`, {
      cause: error,
    });
  }

  if (!response.ok) {
    throw new Error(
      `${serviceName} request failed (${response.status} ${response.statusText}).`,
    );
  }

  try {
    return await response.json();
  } catch (error) {
    throw new Error(`${serviceName} returned invalid JSON.`, {
      cause: error,
    });
  }
}

function appendParams(searchParams, params) {
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) {
      continue;
    }

    searchParams.set(key, Array.isArray(value) ? value.join(",") : String(value));
  }
}

export async function getParks({
  apiKey,
  filters = {},
  fetchImpl = globalThis.fetch,
} = {}) {
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw new Error("An NPS API key is required to request parks.");
  }

  const url = new URL(NPS_PARKS_URL);
  url.searchParams.set("api_key", apiKey.trim());
  appendParams(url.searchParams, filters);

  const result = await requestJson("NPS parks API", url, fetchImpl);
  if (!result || !Array.isArray(result.data)) {
    throw new Error("NPS parks API response did not contain a parks data array.");
  }

  return result.data;
}

export async function getWeather({
  latitude,
  longitude,
  current = CURRENT_WEATHER_FIELDS,
  daily,
  forecastDays = 7,
  timezone = "auto",
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw new Error("Weather latitude must be a number between -90 and 90.");
  }

  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new Error("Weather longitude must be a number between -180 and 180.");
  }

  if (!Number.isInteger(forecastDays) || forecastDays < 1 || forecastDays > 16) {
    throw new Error("Weather forecast days must be an integer between 1 and 16.");
  }

  if (!Array.isArray(current) || current.length === 0) {
    throw new Error("At least one current weather field must be requested.");
  }

  const params = {
    latitude,
    longitude,
    current: current.join(","),
    timezone,
    forecast_days: forecastDays,
  };
  if (daily?.length) {
    params.daily = daily.join(",");
  }

  const url = new URL(OPEN_METEO_URL);
  appendParams(url.searchParams, params);

  const result = await requestJson("Open-Meteo", url, fetchImpl);
  if (!result || typeof result.current !== "object" || result.current === null) {
    throw new Error("Open-Meteo response did not contain current weather data.");
  }

  return result;
}
