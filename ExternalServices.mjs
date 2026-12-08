const PARKS_ENDPOINT = "/api/parks";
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
const DAILY_WEATHER_FIELDS = [
  "weather_code",
  "temperature_2m_max",
  "temperature_2m_min",
  "precipitation_sum",
];

async function requestJson(serviceName, url, fetchImpl, options = {}) {
  if (typeof fetchImpl !== "function") {
    throw new Error("A fetch implementation is required.");
  }

  let response;
  try {
    response = await fetchImpl(url, options);
  } catch (error) {
    throw new Error(`${serviceName} request failed: ${error.message}`, {
      cause: error,
    });
  }

  if (!response.ok) {
    let detail = "";
    try {
      const body = await response.json();
      detail = typeof body?.error === "string" ? `: ${body.error}` : "";
    } catch {
      // Keep the HTTP status as the useful error when the response has no JSON body.
    }

    throw new Error(
      `${serviceName} request failed (${response.status} ${response.statusText})${detail}.`,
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
    if (value === undefined || value === null || value === "") {
      continue;
    }

    searchParams.set(key, Array.isArray(value) ? value.join(",") : String(value));
  }
}

export async function getParks({
  filters = {},
  fetchImpl = globalThis.fetch,
} = {}) {
  const url = new URL(PARKS_ENDPOINT, globalThis.location?.origin ?? "http://localhost");
  appendParams(url.searchParams, filters);

  const result = await requestJson(
    "NPS parks API",
    url,
    fetchImpl,
    url.origin === (globalThis.location?.origin ?? "http://localhost")
      ? {}
      : { mode: "cors" },
  );
  if (!result || !Array.isArray(result.data)) {
    throw new Error("NPS parks API response did not contain a parks data array.");
  }

  return result.data;
}

export async function getWeather({
  latitude,
  longitude,
  current = CURRENT_WEATHER_FIELDS,
  daily = DAILY_WEATHER_FIELDS,
  forecastDays = 7,
  timezone = "auto",
  temperatureUnit = "fahrenheit",
  precipitationUnit = "inch",
  windSpeedUnit = "mph",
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

  if (!Array.isArray(daily) || daily.length === 0) {
    throw new Error("At least one daily weather field must be requested.");
  }

  const params = {
    latitude,
    longitude,
    current: current.join(","),
    daily: daily.join(","),
    timezone,
    forecast_days: forecastDays,
    temperature_unit: temperatureUnit,
    precipitation_unit: precipitationUnit,
    wind_speed_unit: windSpeedUnit,
  };

  const url = new URL(OPEN_METEO_URL);
  appendParams(url.searchParams, params);

  const result = await requestJson("Open-Meteo", url, fetchImpl);
  if (!result || typeof result.current !== "object" || result.current === null) {
    throw new Error("Open-Meteo response did not contain current weather data.");
  }
  if (!result.daily || !Array.isArray(result.daily.time)) {
    throw new Error("Open-Meteo response did not contain daily forecast data.");
  }

  return result;
}
