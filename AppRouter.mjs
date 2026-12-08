import { getParks, getWeather } from "./ExternalServices.mjs";
import { getLocalStorage, setLocalStorage } from "./Storage.mjs";

const ROUTES = [
  { path: "home", label: "Home" },
  { path: "discover", label: "Discover" },
  { path: "park-details", label: "Park Details" },
  { path: "trips", label: "Trips" },
  { path: "packing", label: "Packing" },
  { path: "favorites", label: "Favorites" },
];

const STATES = [
  ["", "All states"],
  ["AL", "Alabama"],
  ["AK", "Alaska"],
  ["AZ", "Arizona"],
  ["AR", "Arkansas"],
  ["CA", "California"],
  ["CO", "Colorado"],
  ["CT", "Connecticut"],
  ["DE", "Delaware"],
  ["FL", "Florida"],
  ["GA", "Georgia"],
  ["HI", "Hawaii"],
  ["ID", "Idaho"],
  ["IL", "Illinois"],
  ["IN", "Indiana"],
  ["IA", "Iowa"],
  ["KS", "Kansas"],
  ["KY", "Kentucky"],
  ["LA", "Louisiana"],
  ["ME", "Maine"],
  ["MD", "Maryland"],
  ["MA", "Massachusetts"],
  ["MI", "Michigan"],
  ["MN", "Minnesota"],
  ["MS", "Mississippi"],
  ["MO", "Missouri"],
  ["MT", "Montana"],
  ["NE", "Nebraska"],
  ["NV", "Nevada"],
  ["NH", "New Hampshire"],
  ["NJ", "New Jersey"],
  ["NM", "New Mexico"],
  ["NY", "New York"],
  ["NC", "North Carolina"],
  ["ND", "North Dakota"],
  ["OH", "Ohio"],
  ["OK", "Oklahoma"],
  ["OR", "Oregon"],
  ["PA", "Pennsylvania"],
  ["RI", "Rhode Island"],
  ["SC", "South Carolina"],
  ["SD", "South Dakota"],
  ["TN", "Tennessee"],
  ["TX", "Texas"],
  ["UT", "Utah"],
  ["VT", "Vermont"],
  ["VA", "Virginia"],
  ["WA", "Washington"],
  ["WV", "West Virginia"],
  ["WI", "Wisconsin"],
  ["WY", "Wyoming"],
];

const FEATURED_PARK_CODES = ["yell", "grca", "yose", "zion", "grte", "romo"];
const FAVORITES_KEY = "trailmark.favoriteParkCodes";
const TRIPS_KEY = "trailmark.trips";
const IMAGE_FALLBACK = "./park-placeholder.svg";
const TRIP_PREFERENCES = ["Hiking", "Camping", "Scenic driving", "Family"];
const DAILY_WEATHER_FIELDS = [
  "weather_code",
  "temperature_2m_max",
  "temperature_2m_min",
  "precipitation_sum",
];

function getParkName(park) {
  return park.fullName || park.name || "National park";
}

function getParkCode(park) {
  return String(park.parkCode || "");
}

function getParkLocation(park) {
  const states = park.states
    ? park.states
        .split(",")
        .map((state) => state.trim())
        .filter(Boolean)
        .join(", ")
    : "";
  return [park.designation, states].filter(Boolean).join(" · ") || "United States";
}

function getActivityNames(park) {
  return Array.isArray(park.activities)
    ? park.activities.map((activity) => activity?.name).filter(Boolean)
    : [];
}

function normalizeText(value) {
  return String(value || "").toLocaleLowerCase();
}

function getWeatherDescription(code) {
  const descriptions = new Map([
    [0, ["Clear sky", "☀️"]],
    [1, ["Mainly clear", "🌤️"]],
    [2, ["Partly cloudy", "⛅"]],
    [3, ["Overcast", "☁️"]],
    [45, ["Fog", "🌫️"]],
    [48, ["Depositing rime fog", "🌫️"]],
    [51, ["Light drizzle", "🌦️"]],
    [53, ["Moderate drizzle", "🌦️"]],
    [55, ["Dense drizzle", "🌧️"]],
    [56, ["Light freezing drizzle", "🌧️"]],
    [57, ["Dense freezing drizzle", "🌧️"]],
    [61, ["Slight rain", "🌧️"]],
    [63, ["Moderate rain", "🌧️"]],
    [65, ["Heavy rain", "🌧️"]],
    [66, ["Light freezing rain", "🌧️"]],
    [67, ["Heavy freezing rain", "🌧️"]],
    [71, ["Slight snow", "🌨️"]],
    [73, ["Moderate snow", "🌨️"]],
    [75, ["Heavy snow", "❄️"]],
    [77, ["Snow grains", "🌨️"]],
    [80, ["Slight rain showers", "🌦️"]],
    [81, ["Moderate rain showers", "🌧️"]],
    [82, ["Violent rain showers", "⛈️"]],
    [85, ["Slight snow showers", "🌨️"]],
    [86, ["Heavy snow showers", "❄️"]],
    [95, ["Thunderstorm", "⛈️"]],
    [96, ["Thunderstorm with slight hail", "⛈️"]],
    [99, ["Thunderstorm with heavy hail", "⛈️"]],
  ]);
  return descriptions.get(Number(code)) || ["Conditions unavailable", "🌡️"];
}

function getTripId(browserWindow) {
  return browserWindow.crypto?.randomUUID?.() ||
    `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export class AppRouter {
  constructor(root, browserWindow = globalThis.window) {
    if (!root) {
      throw new Error("Application root element was not found.");
    }

    this.root = root;
    this.browserWindow = browserWindow;
    this.routes = ROUTES;
    this.parkCache = new Map();
    this.renderVersion = 0;
    this.favoriteCodes = [];
    this.storageAvailable = true;
  }

  start() {
    this.render();
    this.browserWindow.addEventListener("hashchange", () => this.render());
    this.updateConnectionStatus();
    this.browserWindow.addEventListener("online", () => this.updateConnectionStatus());
    this.browserWindow.addEventListener("offline", () => this.updateConnectionStatus());
    this.root.addEventListener("click", (event) => this.handleClick(event));
    this.root.addEventListener("submit", (event) => this.handleSubmit(event));
    this.root.addEventListener("change", (event) => this.handleChange(event));
    this.root.addEventListener("error", (event) => {
      const image = event.target;
      if (
        image?.tagName === "IMG" &&
        image.hasAttribute("data-park-image") &&
        !image.dataset.fallbackApplied
      ) {
        image.dataset.fallbackApplied = "true";
        image.src = IMAGE_FALLBACK;
      }
    }, true);

    if (!this.browserWindow.location.hash) {
      this.navigate("home", false);
    }
  }

  handleClick(event) {
    const target = event.target;
    const toggle = target.closest("[data-nav-toggle]");
    if (toggle) {
      const navigation = this.root.querySelector("#primary-navigation");
      const isExpanded = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!isExpanded));
      navigation.hidden = isExpanded;
      return;
    }

    const favoriteButton = target.closest("[data-favorite-code]");
    if (favoriteButton) {
      event.preventDefault();
      this.toggleFavorite(favoriteButton.dataset.favoriteCode);
      return;
    }

    const retryWeatherButton = target.closest("[data-retry-weather]");
    if (retryWeatherButton) {
      const park = this.parkCache.get(
        retryWeatherButton.dataset.retryWeather.toLowerCase(),
      );
      if (park) {
        this.loadParkWeather(this.renderVersion, park);
      }
      return;
    }

    const editButton = target.closest("[data-edit-trip]");
    if (editButton) {
      this.navigate(`trips?edit=${encodeURIComponent(editButton.dataset.editTrip)}`);
      return;
    }

    const deleteButton = target.closest("[data-delete-trip]");
    if (deleteButton) {
      this.deleteTrip(deleteButton.dataset.deleteTrip);
      return;
    }

    const removeItemButton = target.closest("[data-remove-item]");
    if (removeItemButton) {
      this.removePackingItem(
        removeItemButton.dataset.tripId,
        removeItemButton.dataset.removeItem,
      );
      return;
    }

    if (target.closest('#primary-navigation a[href^="#/"]')) {
      const menu = this.root.querySelector("#primary-navigation");
      const menuButton = this.root.querySelector("[data-nav-toggle]");
      if (menu && menuButton && this.browserWindow.innerWidth <= 760) {
        menu.hidden = true;
        menuButton.setAttribute("aria-expanded", "false");
      }
    }
  }

  handleSubmit(event) {
    const form = event.target.closest(
      "[data-park-search], [data-trip-form], [data-packing-form]",
    );
    if (!form) {
      return;
    }

    event.preventDefault();
    const formData = new this.browserWindow.FormData(form);
    if (form.matches("[data-park-search]")) {
      const params = new URLSearchParams();
      for (const key of ["search", "state", "activity"]) {
        const value = String(formData.get(key) || "").trim();
        if (value) {
          params.set(key, value);
        }
      }

      const query = params.toString();
      this.navigate(`discover${query ? `?${query}` : ""}`);
      return;
    }
    if (form.matches("[data-trip-form]")) {
      this.saveTrip(form, formData);
      return;
    }
    this.savePackingItem(form, formData);
  }

  handleChange(event) {
    const target = event.target;
    if (target.matches("[data-packing-trip-select]")) {
      this.navigate(`packing?trip=${encodeURIComponent(target.value)}`);
      return;
    }
    if (target.matches("[data-packing-item]")) {
      this.togglePackingItem(
        target.dataset.tripId,
        target.dataset.packingItem,
        target.checked,
      );
    }
  }

  navigate(path, updateHash = true) {
    const normalizedPath = this.normalizePath(path);

    if (updateHash) {
      this.browserWindow.location.hash = `/${normalizedPath}`;
    } else {
      this.browserWindow.history.replaceState(
        null,
        "",
        `#/${normalizedPath}`,
      );
      this.render();
    }
  }

  normalizePath(path = "") {
    const normalized = String(path)
      .replace(/^#/, "")
      .replace(/^\/+/, "")
      .replace(/\/+$/, "");

    return normalized || "home";
  }

  getCurrentPath() {
    return this.normalizePath(this.browserWindow.location.hash);
  }

  render() {
    const path = this.getCurrentPath();
    const [pathName, queryString = ""] = path.split("?", 2);
    const [routePath] = pathName.split("/");
    const route = this.routes.find((item) => item.path === routePath);
    const query = new URLSearchParams(queryString);
    const version = ++this.renderVersion;

    try {
      this.favoriteCodes = this.readFavoriteCodes();
      this.storageAvailable = true;
    } catch {
      this.favoriteCodes = [];
      this.storageAvailable = false;
    }

    this.root.innerHTML = `
      <div class="app-shell">
        <header class="site-header">
          <div class="header-inner">
            <a class="brand" href="#/home" aria-label="TrailMark home">
              <svg class="brand-icon" viewBox="0 0 40 40" aria-hidden="true">
                <path d="M4 31 16 11l7 11 4-6 9 15H4Z" />
                <path d="m12 18 4-7 5 8M23 22l4-6 9 15" />
              </svg>
              <span>Trail<span class="brand-accent">Mark</span></span>
            </a>
            <button class="nav-toggle" type="button" data-nav-toggle
                    aria-controls="primary-navigation" aria-expanded="false">
              <span class="menu-icon" aria-hidden="true"></span>
              <span class="visually-hidden">Toggle navigation</span>
            </button>
            <nav id="primary-navigation" class="app-nav" aria-label="Primary" hidden>
              ${this.routes
                .map(
                  (item) => `
                    <a href="#/${item.path}"
                       ${routePath === item.path ? 'aria-current="page"' : ""}>
                      ${item.label}
                    </a>
                  `,
                )
                .join("")}
            </nav>
          </div>
        </header>
        <main class="content-container">
          ${route ? this.renderPage(route, query, pathName) : this.renderNotFound(path)}
          <p id="global-status" class="status-message" role="status" aria-live="polite"></p>
        </main>
        <footer class="site-footer">
          <div class="footer-inner">
            <a class="footer-brand" href="#/home">TrailMark</a>
            <p>Find your next great escape.</p>
            <small>&copy; ${new Date().getFullYear()} TrailMark</small>
          </div>
        </footer>
      </div>
    `;

    if (!route) {
      return;
    }

    if (routePath === "home") {
      this.loadFeatured(version);
    } else if (routePath === "discover") {
      this.loadSearchResults(version, query);
    } else if (routePath === "favorites") {
      this.loadFavorites(version);
    } else if (routePath === "park-details") {
      const parkCode = pathName.split("/")[1];
      if (parkCode) {
        this.loadParkDetails(version, parkCode);
      }
    } else if (routePath === "trips") {
      this.loadTrips(version, query);
    } else if (routePath === "packing") {
      this.loadPacking(query);
    }
  }

  renderPage(route, query, pathName) {
    if (route.path === "home") {
      return `
        <section class="home-hero">
          <p class="eyebrow">Find your next great escape</p>
          <h1>Make room for the outdoors.</h1>
          <p>Explore America’s national parks, find a place that inspires you, and start planning your next trip.</p>
          <a class="button" href="#/discover">Explore parks</a>
        </section>
        <section class="page-section" aria-labelledby="featured-heading">
          <div class="section-heading">
            <div>
              <p class="eyebrow">A few places to begin</p>
              <h2 id="featured-heading">Featured parks</h2>
            </div>
            <a class="text-link" href="#/discover">Discover all parks</a>
          </div>
          <div id="featured-parks" class="card-grid park-grid" aria-live="polite">
            <p class="status-message">Loading featured parks…</p>
          </div>
        </section>
      `;
    }

    if (route.path === "discover") {
      return `
        <section class="page-section" aria-labelledby="discover-heading">
          <p class="eyebrow">Find a place to explore</p>
          <h1 id="discover-heading">Discover national parks</h1>
          <p>Search by park name or keyword, then narrow your results by state or activity.</p>
          <form class="form search-form" data-park-search>
            <div class="form-group search-query">
              <label for="park-search">Park name or keyword</label>
              <input id="park-search" name="search" type="search"
                     placeholder="Try “Yosemite” or “waterfalls”"
                     value="${this.escapeHTML(query.get("search") || "")}">
            </div>
            <div class="form-group">
              <label for="park-state">State</label>
              <select id="park-state" name="state">
                ${STATES.map(
                  ([code, name]) => `
                    <option value="${code}" ${
                      query.get("state") === code ? "selected" : ""
                    }>${name}</option>
                  `,
                ).join("")}
              </select>
            </div>
            <div class="form-group">
              <label for="park-activity">Activity or keyword</label>
              <input id="park-activity" name="activity" type="search"
                     placeholder="Try hiking, camping, wildlife"
                     value="${this.escapeHTML(query.get("activity") || "")}">
            </div>
            <div class="search-actions">
              <button type="submit">Search parks</button>
              <a class="button button-secondary" href="#/discover">Clear filters</a>
            </div>
          </form>
          <div class="section-heading results-heading">
            <h2>Park results</h2>
          </div>
          <div id="search-results" class="card-grid park-grid" aria-live="polite">
            <p class="status-message">Loading parks…</p>
          </div>
        </section>
      `;
    }

    if (route.path === "park-details") {
      if (!pathName.split("/")[1]) {
        return `
          <section class="page-section">
            <p class="eyebrow">Find your next destination</p>
            <h1>Park details</h1>
            <p>Choose a park to see its activities, fees, accessibility information, and visitor details.</p>
            <a class="button" href="#/discover">Discover parks</a>
          </section>
        `;
      }

      return `
        <section id="park-detail" class="page-section">
          <p class="status-message">Loading park details…</p>
        </section>
      `;
    }

    if (route.path === "favorites") {
      return `
        <section class="page-section" aria-labelledby="favorites-heading">
          <p class="eyebrow">Your saved places</p>
          <h1 id="favorites-heading">Favorite parks</h1>
          <div id="favorite-parks" class="card-grid park-grid" aria-live="polite">
            <p class="status-message">Loading your favorites…</p>
          </div>
        </section>
      `;
    }

    if (route.path === "trips") {
      return `
        <section id="trips-page" class="page-section">
          <p class="eyebrow">Make it a trip</p>
          <h1 id="trips-heading">Plan a park trip</h1>
          <div class="status-message">Loading your trip planner…</div>
        </section>
      `;
    }

    return `
      <section id="packing-page" class="page-section">
        <p class="eyebrow">Get ready to go</p>
        <h1 id="packing-heading">Packing checklist</h1>
        <div class="status-message">Loading your packing lists…</div>
      </section>
    `;
  }

  async loadFeatured(version) {
    const container = this.root.querySelector("#featured-parks");
    try {
      const results = await getParks({
        filters: {
          parkCode: FEATURED_PARK_CODES.join(","),
          limit: FEATURED_PARK_CODES.length,
        },
      });
      if (version !== this.renderVersion) {
        return;
      }

      const parksByCode = new Map(
        results.map((park) => [getParkCode(park).toLowerCase(), park]),
      );
      const parks = FEATURED_PARK_CODES.map((code) =>
        parksByCode.get(code),
      ).filter(Boolean);
      this.cacheParks(parks);
      container.innerHTML = parks.length
        ? parks.map((park) => this.renderParkCard(park)).join("")
        : '<p class="status-message">Featured parks are unavailable right now. Try Discover to search all parks.</p>';
    } catch (error) {
      this.showLoadError(container, error, "Featured parks could not be loaded.");
    }
  }

  async loadSearchResults(version, query) {
    const container = this.root.querySelector("#search-results");
    const search = (query.get("search") || "").trim();
    const state = (query.get("state") || "").trim();
    const activity = (query.get("activity") || "").trim();
    const q = search || activity;
    const filters = { limit: 50 };
    if (q) {
      filters.q = q;
    }
    if (state) {
      filters.stateCode = state;
    }

    try {
      const parks = await getParks({ filters });
      if (version !== this.renderVersion) {
        return;
      }

      const filteredParks = parks.filter((park) => {
        const searchable = normalizeText(
          [
            getParkName(park),
            park.description,
            park.designation,
            park.states,
            ...getActivityNames(park),
          ].join(" "),
        );
        const matchesSearch =
          !search || search.toLocaleLowerCase().split(/\s+/).every((term) => searchable.includes(term));
        const matchesState =
          !state ||
          String(park.states || "")
            .split(",")
            .map((code) => code.trim().toUpperCase())
            .includes(state.toUpperCase());
        const matchesActivity =
          !activity ||
          getActivityNames(park).some((name) =>
            normalizeText(name).includes(normalizeText(activity)),
          );
        return matchesSearch && matchesState && matchesActivity;
      });

      this.cacheParks(filteredParks);
      container.innerHTML = filteredParks.length
        ? filteredParks.map((park) => this.renderParkCard(park)).join("")
        : '<p class="empty-state">No parks matched those filters. Try another name, state, or activity.</p>';
    } catch (error) {
      this.showLoadError(container, error, "Park search could not be completed.");
    }
  }

  async loadFavorites(version) {
    const container = this.root.querySelector("#favorite-parks");
    if (!this.storageAvailable) {
      container.innerHTML =
        '<p class="error-state">Favorites are unavailable because browser storage could not be read.</p>';
      return;
    }

    if (!this.favoriteCodes.length) {
      container.innerHTML =
        '<p class="empty-state">You haven’t saved any parks yet. Discover a park and choose “Add favorite” to keep it here.</p>';
      return;
    }

    try {
      const missingCodes = this.favoriteCodes.filter(
        (code) => !this.parkCache.has(code),
      );
      const fetchedParks = missingCodes.length
        ? await getParks({
            filters: {
              parkCode: missingCodes.join(","),
              limit: missingCodes.length,
            },
          })
        : [];
      if (version !== this.renderVersion) {
        return;
      }

      const parksByCode = new Map(
        [...this.parkCache.values(), ...fetchedParks].map((park) => [
          getParkCode(park).toLowerCase(),
          park,
        ]),
      );
      const parks = this.favoriteCodes
        .map((code) => parksByCode.get(code))
        .filter(Boolean);
      this.cacheParks(parks);
      container.innerHTML = parks.length
        ? parks.map((park) => this.renderParkCard(park)).join("")
        : '<p class="empty-state">Those parks are no longer available. Discover parks to add new favorites.</p>';
    } catch (error) {
      this.showLoadError(container, error, "Your favorite parks could not be loaded.");
    }
  }

  async loadParkDetails(version, rawCode) {
    const container = this.root.querySelector("#park-detail");
    let parkCode;
    try {
      parkCode = decodeURIComponent(rawCode).trim().toLowerCase();
    } catch {
      container.innerHTML = this.renderDetailError("That park link is invalid.");
      return;
    }

    if (!/^[a-z0-9-]{1,20}$/.test(parkCode)) {
      container.innerHTML = this.renderDetailError("That park link is invalid.");
      return;
    }

    try {
      const park =
        this.parkCache.get(parkCode) ||
        (await getParks({ filters: { parkCode, limit: 1 } }))[0];
      if (version !== this.renderVersion) {
        return;
      }
      if (!park) {
        container.innerHTML = this.renderDetailError("Park details could not be found.");
        return;
      }

      this.cacheParks([park]);
      container.innerHTML = this.renderParkDetails(park);
      this.loadParkWeather(version, park);
    } catch (error) {
      this.showLoadError(container, error, "Park details could not be loaded.");
    }
  }

  async loadParkWeather(version, park) {
    const container = this.root.querySelector("#park-weather");
    const latitude = Number(park.latitude);
    const longitude = Number(park.longitude);
    if (
      park.latitude === undefined ||
      park.latitude === null ||
      String(park.latitude).trim() === "" ||
      park.longitude === undefined ||
      park.longitude === null ||
      String(park.longitude).trim() === "" ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      container.innerHTML =
        '<p class="empty-state">Weather is unavailable because this park has no valid coordinates.</p>';
      return;
    }

    try {
      const weather = await getWeather({
        latitude,
        longitude,
        daily: DAILY_WEATHER_FIELDS,
      });
      if (version !== this.renderVersion || !container.isConnected) {
        return;
      }

      container.innerHTML = this.renderWeather(weather);
    } catch (error) {
      if (version !== this.renderVersion || !container.isConnected) {
        return;
      }
      const message =
        error instanceof Error ? error.message : "Weather could not be loaded.";
      container.innerHTML = `
        <p class="error-state">${this.escapeHTML(message)}</p>
        <button class="button-secondary" type="button" data-retry-weather="${this.escapeHTML(getParkCode(park))}">Try again</button>
      `;
    }
  }

  renderWeather(weather) {
    const current = weather.current;
    const [currentDescription, currentIcon] = getWeatherDescription(current.weather_code);
    const daily = weather.daily;
    const dates = Array.isArray(daily.time) ? daily.time : [];
    const forecasts = dates.map((date, index) => {
      const [description, icon] = getWeatherDescription(daily.weather_code?.[index]);
      const day = new Date(`${date}T12:00:00`);
      const formattedDate = Number.isNaN(day.getTime())
        ? date
        : new Intl.DateTimeFormat(undefined, {
            weekday: "short",
            month: "short",
            day: "numeric",
          }).format(day);
      return `
        <article class="forecast-day">
          <h3>${this.escapeHTML(formattedDate)}</h3>
          <p class="forecast-icon" aria-label="${this.escapeHTML(description)}">${icon}</p>
          <p>${this.escapeHTML(description)}</p>
          <p><strong>High</strong> ${this.formatWeatherNumber(daily.temperature_2m_max?.[index])}°F</p>
          <p><strong>Low</strong> ${this.formatWeatherNumber(daily.temperature_2m_min?.[index])}°F</p>
          <p><strong>Precipitation</strong> ${this.formatWeatherNumber(daily.precipitation_sum?.[index])} in</p>
        </article>
      `;
    }).join("");

    return `
      <div class="current-weather">
        <div class="weather-summary">
          <span class="weather-icon" role="img" aria-label="${this.escapeHTML(currentDescription)}">${currentIcon}</span>
          <div>
            <p class="eyebrow">Current conditions</p>
            <h3>${this.escapeHTML(currentDescription)}</h3>
          </div>
        </div>
        <dl class="weather-measures">
          <div><dt>Temperature</dt><dd>${this.formatWeatherNumber(current.temperature_2m)}°F</dd></div>
          <div><dt>Feels like</dt><dd>${this.formatWeatherNumber(current.apparent_temperature)}°F</dd></div>
          <div><dt>Humidity</dt><dd>${this.formatWeatherNumber(current.relative_humidity_2m)}%</dd></div>
          <div><dt>Wind</dt><dd>${this.formatWeatherNumber(current.wind_speed_10m)} mph</dd></div>
        </dl>
      </div>
      <div class="forecast-grid">${forecasts || '<p class="empty-state">No daily forecast is available.</p>'}</div>
    `;
  }

  formatWeatherNumber(value) {
    return value !== null &&
      value !== undefined &&
      value !== "" &&
      Number.isFinite(Number(value))
      ? String(Math.round(Number(value) * 10) / 10)
      : "—";
  }

  async loadTrips(version, query) {
    const container = this.root.querySelector("#trips-page");
    let parks = [...this.parkCache.values()];
    let loadError = "";
    try {
      const fetchedParks = await getParks({ filters: { limit: 50 } });
      if (version !== this.renderVersion) {
        return;
      }
      this.cacheParks(fetchedParks);
      parks = [...this.parkCache.values()];
    } catch (error) {
      loadError = error instanceof Error ? error.message : "Parks could not be loaded.";
    }

    if (version !== this.renderVersion) {
      return;
    }
    try {
      const trips = this.readTrips();
      const editTrip = trips.find((trip) => trip.id === query.get("edit"));
      container.innerHTML = this.renderTripsContent(
        parks,
        trips,
        editTrip,
        query.get("park") || "",
        loadError,
      );
    } catch (error) {
      container.innerHTML = `<p class="error-state">${this.escapeHTML(error.message)}</p>`;
    }
  }

  renderTripsContent(parks, trips, editTrip, requestedParkCode, loadError) {
    const selectedPark = editTrip?.parkCode || requestedParkCode;
    const availableParks = parks
      .filter((park) => getParkCode(park))
      .sort((a, b) => getParkName(a).localeCompare(getParkName(b)));
    const parkOptions = availableParks
      .map((park) => {
        const code = getParkCode(park);
        return `<option value="${this.escapeHTML(code)}" ${code.toLowerCase() === selectedPark.toLowerCase() ? "selected" : ""}>${this.escapeHTML(getParkName(park))}</option>`;
      })
      .join("") +
      (selectedPark &&
      !availableParks.some(
        (park) => getParkCode(park).toLowerCase() === selectedPark.toLowerCase(),
      )
        ? `<option value="${this.escapeHTML(selectedPark)}" selected>Saved park (${this.escapeHTML(selectedPark)})</option>`
        : "");
    const tripCards = trips.length
      ? trips.map((trip) => {
          const park = parks.find(
            (item) => getParkCode(item).toLowerCase() === trip.parkCode.toLowerCase(),
          );
          const preferences = trip.preferences.length
            ? trip.preferences.map((preference) => this.escapeHTML(preference)).join(", ")
            : "No preferences selected";
          return `
            <article class="card trip-card">
              <div class="card-body">
                <p class="park-location">${this.escapeHTML(park ? getParkName(park) : trip.parkCode)}</p>
                <h3>${this.escapeHTML(trip.name)}</h3>
                <p>${this.escapeHTML(trip.departureDate)} to ${this.escapeHTML(trip.returnDate)}</p>
                <p>${preferences}</p>
                ${trip.notes ? `<p>${this.escapeHTML(trip.notes)}</p>` : ""}
                <div class="card-actions">
                  <a class="button button-secondary" href="#/packing?trip=${encodeURIComponent(trip.id)}">Packing list</a>
                  <button class="button-quiet" type="button" data-edit-trip="${this.escapeHTML(trip.id)}">Edit</button>
                  <button class="button-danger" type="button" data-delete-trip="${this.escapeHTML(trip.id)}">Delete</button>
                </div>
              </div>
            </article>
          `;
        }).join("")
      : '<p class="empty-state">No trips saved yet. Use the form to plan your first park visit.</p>';

    return `
      <p>Save your destination, dates, and plans. Your trips stay in this browser.</p>
      ${loadError ? `<p class="form-help">Park list could not be refreshed: ${this.escapeHTML(loadError)}</p>` : ""}
      <form class="form trip-form" data-trip-form novalidate>
        <input type="hidden" name="id" value="${this.escapeHTML(editTrip?.id || "")}">
        <div id="trip-form-errors" class="form-errors" role="alert" aria-live="assertive"></div>
        <div class="form-group">
          <label for="trip-name">Trip name</label>
          <input id="trip-name" name="name" required maxlength="100" value="${this.escapeHTML(editTrip?.name || "")}" placeholder="A week in Yellowstone">
        </div>
        <div class="form-group">
          <label for="trip-park">Park</label>
          <select id="trip-park" name="parkCode" required>
            <option value="">Select a park</option>
            ${parkOptions}
          </select>
          ${parks.length ? "" : '<p class="form-help">No park choices are available. Try again when the park service is reachable.</p>'}
        </div>
        <div class="trip-date-fields">
          <div class="form-group">
            <label for="trip-departure">Departure date</label>
            <input id="trip-departure" name="departureDate" type="date" required value="${this.escapeHTML(editTrip?.departureDate || "")}">
          </div>
          <div class="form-group">
            <label for="trip-return">Return date</label>
            <input id="trip-return" name="returnDate" type="date" required value="${this.escapeHTML(editTrip?.returnDate || "")}">
          </div>
        </div>
        <fieldset class="preference-options">
          <legend>Trip preferences</legend>
          ${TRIP_PREFERENCES.map((preference) => `
            <label class="checkbox-label">
              <input type="checkbox" name="preferences" value="${this.escapeHTML(preference)}" ${editTrip?.preferences.includes(preference) ? "checked" : ""}>
              ${this.escapeHTML(preference)}
            </label>
          `).join("")}
        </fieldset>
        <div class="form-group">
          <label for="trip-notes">Notes</label>
          <textarea id="trip-notes" name="notes" maxlength="2000" placeholder="Reservations, reminders, or ideas">${this.escapeHTML(editTrip?.notes || "")}</textarea>
        </div>
        <div class="form-actions">
          <button type="submit">${editTrip ? "Update trip" : "Save trip"}</button>
          ${editTrip ? '<a class="button button-secondary" href="#/trips">Cancel editing</a>' : ""}
        </div>
      </form>
      <section class="page-section trip-list-section" aria-labelledby="saved-trips-heading">
        <h2 id="saved-trips-heading">Saved trips</h2>
        <div class="card-grid trip-grid">${tripCards}</div>
      </section>
    `;
  }

  readTrips() {
    const trips = getLocalStorage(TRIPS_KEY, [], this.browserWindow.localStorage);
    if (!Array.isArray(trips)) {
      return [];
    }

    const seenIds = new Set();
    return trips.flatMap((trip) => {
      if (
        !trip ||
        typeof trip.id !== "string" ||
        !trip.id ||
        seenIds.has(trip.id) ||
        typeof trip.name !== "string" ||
        typeof trip.parkCode !== "string"
      ) {
        return [];
      }

      seenIds.add(trip.id);
      const seenItems = new Set();
      const packingItems = Array.isArray(trip.packingItems)
        ? trip.packingItems.flatMap((item) => {
            if (
              !item ||
              typeof item.id !== "string" ||
              !item.id ||
              seenItems.has(item.id) ||
              typeof item.name !== "string" ||
              !item.name.trim()
            ) {
              return [];
            }
            seenItems.add(item.id);
            return [{
              id: item.id,
              name: item.name.trim(),
              packed: typeof item.packed === "boolean" ? item.packed : false,
            }];
          })
        : [];

      return [{
        id: trip.id,
        name: trip.name.trim() || "Untitled trip",
        parkCode: trip.parkCode,
        departureDate: typeof trip.departureDate === "string" ? trip.departureDate : "",
        returnDate: typeof trip.returnDate === "string" ? trip.returnDate : "",
        preferences: Array.isArray(trip.preferences)
          ? [...new Set(trip.preferences.filter((value) => typeof value === "string"))]
          : [],
        notes: typeof trip.notes === "string" ? trip.notes : "",
        packingItems,
      }];
    });
  }

  saveTrip(form, formData) {
    const name = String(formData.get("name") || "").trim();
    const parkCode = String(formData.get("parkCode") || "").trim();
    const departureDate = String(formData.get("departureDate") || "");
    const returnDate = String(formData.get("returnDate") || "");
    const errors = [];
    const invalidFields = [];
    if (!name) {
      errors.push("Enter a trip name.");
      invalidFields.push("name");
    }
    if (!parkCode) {
      errors.push("Select a park.");
      invalidFields.push("parkCode");
    }
    if (!departureDate) {
      errors.push("Choose a departure date.");
      invalidFields.push("departureDate");
    }
    if (!returnDate) {
      errors.push("Choose a return date.");
      invalidFields.push("returnDate");
    }
    if (
      departureDate &&
      returnDate &&
      (!Number.isFinite(Date.parse(departureDate)) ||
        !Number.isFinite(Date.parse(returnDate)) ||
        returnDate < departureDate)
    ) {
      errors.push("The return date must be the same as or later than the departure date.");
      invalidFields.push("returnDate");
    }
    if (errors.length) {
      for (const field of ["name", "parkCode", "departureDate", "returnDate"]) {
        form.elements.namedItem(field)?.setAttribute(
          "aria-invalid",
          String(invalidFields.includes(field)),
        );
      }
      form.querySelector("#trip-form-errors").innerHTML =
        `<ul>${errors.map((error) => `<li>${this.escapeHTML(error)}</li>`).join("")}</ul>`;
      return;
    }

    try {
      const trips = this.readTrips();
      const id = String(formData.get("id") || "") || getTripId(this.browserWindow);
      const current = trips.find((trip) => trip.id === id);
      const trip = {
        id,
        name,
        parkCode,
        departureDate,
        returnDate,
        preferences: formData.getAll("preferences").filter((value) =>
          TRIP_PREFERENCES.includes(String(value)),
        ),
        notes: String(formData.get("notes") || "").trim(),
        packingItems: current?.packingItems || [],
      };
      const updatedTrips = current
        ? trips.map((existing) => (existing.id === id ? trip : existing))
        : [...trips, trip];
      setLocalStorage(TRIPS_KEY, updatedTrips, this.browserWindow.localStorage);
      this.navigate("trips", false);
      this.setGlobalStatus(current ? "Trip updated." : "Trip saved.");
    } catch (error) {
      form.querySelector("#trip-form-errors").textContent =
        error instanceof Error ? error.message : "Trip could not be saved.";
    }
  }

  deleteTrip(tripId) {
    try {
      const trips = this.readTrips();
      const trip = trips.find((item) => item.id === tripId);
      if (!trip || !this.browserWindow.confirm(`Delete "${trip.name}" and its packing list?`)) {
        return;
      }
      setLocalStorage(
        TRIPS_KEY,
        trips.filter((item) => item.id !== tripId),
        this.browserWindow.localStorage,
      );
      this.render();
      this.setGlobalStatus("Trip deleted.");
    } catch (error) {
      this.setGlobalStatus(error instanceof Error ? error.message : "Trip could not be deleted.");
    }
  }

  loadPacking(query) {
    const container = this.root.querySelector("#packing-page");
    try {
      const trips = this.readTrips();
      const selectedTrip =
        trips.find((trip) => trip.id === query.get("trip")) || trips[0];
      container.innerHTML = this.renderPackingContent(trips, selectedTrip);
    } catch (error) {
      container.innerHTML = `<p class="error-state">${this.escapeHTML(error.message)}</p>`;
    }
  }

  renderPackingContent(trips, selectedTrip) {
    if (!trips.length) {
      return `
        <p class="empty-state">Create a trip before adding packing items.</p>
        <a class="button" href="#/trips">Plan a trip</a>
      `;
    }
    const tripOptions = trips.map((trip) => `
      <option value="${this.escapeHTML(trip.id)}" ${trip.id === selectedTrip.id ? "selected" : ""}>
        ${this.escapeHTML(trip.name)}
      </option>
    `).join("");
    const packedCount = selectedTrip.packingItems.filter((item) => item.packed).length;
    const items = selectedTrip.packingItems.length
      ? selectedTrip.packingItems.map((item) => `
          <li class="packing-item ${item.packed ? "is-packed" : ""}">
            <label class="checkbox-label">
              <input type="checkbox" data-packing-item="${this.escapeHTML(item.id)}"
                     data-trip-id="${this.escapeHTML(selectedTrip.id)}" ${item.packed ? "checked" : ""}>
              <span>${this.escapeHTML(item.name)}</span>
            </label>
            <button class="button-quiet" type="button" data-remove-item="${this.escapeHTML(item.id)}"
                    data-trip-id="${this.escapeHTML(selectedTrip.id)}" aria-label="Remove ${this.escapeHTML(item.name)}">Remove</button>
          </li>
        `).join("")
      : '<li class="empty-state">No items yet. Add something you need for this trip.</li>';
    return `
      <div class="form-group packing-trip-select">
        <label for="packing-trip">Select a trip</label>
        <select id="packing-trip" data-packing-trip-select>${tripOptions}</select>
      </div>
      <p class="packing-progress">${packedCount} of ${selectedTrip.packingItems.length} items packed</p>
      <form class="form packing-form" data-packing-form>
        <input type="hidden" name="tripId" value="${this.escapeHTML(selectedTrip.id)}">
        <div class="form-group">
          <label for="packing-item-name">New packing item</label>
          <input id="packing-item-name" name="item" maxlength="120" required placeholder="Add an item">
        </div>
        <button type="submit">Add item</button>
      </form>
      <ul class="packing-list">${items}</ul>
    `;
  }

  savePackingItem(form, formData) {
    const tripId = String(formData.get("tripId") || "");
    const name = String(formData.get("item") || "").trim();
    if (!name) {
      const input = form.querySelector("#packing-item-name");
      input.setAttribute("aria-invalid", "true");
      this.setGlobalStatus("Enter a packing item before adding it.");
      input.focus();
      return;
    }
    form.querySelector("#packing-item-name")?.removeAttribute("aria-invalid");
    this.updateTripPacking(tripId, (trip) => ({
      ...trip,
      packingItems: [
        ...trip.packingItems,
        { id: getTripId(this.browserWindow), name, packed: false },
      ],
    }));
  }

  togglePackingItem(tripId, itemId, packed) {
    this.updateTripPacking(tripId, (trip) => ({
      ...trip,
      packingItems: trip.packingItems.map((item) =>
        item.id === itemId ? { ...item, packed } : item,
      ),
    }));
  }

  removePackingItem(tripId, itemId) {
    this.updateTripPacking(tripId, (trip) => ({
      ...trip,
      packingItems: trip.packingItems.filter((item) => item.id !== itemId),
    }));
  }

  updateTripPacking(tripId, update) {
    try {
      const trips = this.readTrips();
      const updatedTrips = trips.map((trip) =>
        trip.id === tripId ? update(trip) : trip,
      );
      if (!updatedTrips.some((trip) => trip.id === tripId)) {
        throw new Error("The selected trip could not be found.");
      }
      setLocalStorage(TRIPS_KEY, updatedTrips, this.browserWindow.localStorage);
      const selected = this.root.querySelector("[data-packing-trip-select]")?.value || tripId;
      this.loadPacking(new URLSearchParams(`trip=${encodeURIComponent(selected)}`));
    } catch (error) {
      this.setGlobalStatus(error instanceof Error ? error.message : "Packing list could not be updated.");
    }
  }

  renderParkCard(park) {
    const code = getParkCode(park);
    const name = getParkName(park);
    const image = Array.isArray(park.images) ? park.images[0] : null;
    const imageUrl = this.safeImageUrl(image?.url);
    const alt = image?.altText || `${name} landscape`;
    const activities = getActivityNames(park).slice(0, 3);
    const isFavorite = this.favoriteCodes.includes(code.toLowerCase());

    return `
      <article class="card card-park">
        <a class="park-card-image" href="#/park-details/${encodeURIComponent(code)}"
           aria-label="View details for ${this.escapeHTML(name)}">
          <img data-park-image src="${this.escapeHTML(imageUrl)}"
               alt="${this.escapeHTML(alt)}" loading="lazy" decoding="async">
        </a>
        <div class="card-body">
          <p class="park-location">${this.escapeHTML(getParkLocation(park))}</p>
          <h3><a href="#/park-details/${encodeURIComponent(code)}">${this.escapeHTML(name)}</a></h3>
          <p class="park-description">${this.escapeHTML(
            park.description || "Explore this national park and plan your visit.",
          )}</p>
          ${
            activities.length
              ? `<ul class="activity-list">${activities
                  .map((activity) => `<li>${this.escapeHTML(activity)}</li>`)
                  .join("")}</ul>`
              : ""
          }
          <div class="card-actions">
            <a class="button button-secondary" href="#/park-details/${encodeURIComponent(code)}">Details</a>
            <button class="button-quiet favorite-button" type="button"
                    data-favorite-code="${this.escapeHTML(code)}"
                    aria-pressed="${isFavorite}">
              ${isFavorite ? "Remove favorite" : "Add favorite"}
            </button>
          </div>
        </div>
      </article>
    `;
  }

  renderParkDetails(park) {
    const code = getParkCode(park);
    const name = getParkName(park);
    const image = Array.isArray(park.images) ? park.images[0] : null;
    const isFavorite = this.favoriteCodes.includes(code.toLowerCase());
    const activities = getActivityNames(park);
    const fees = Array.isArray(park.entranceFees) ? park.entranceFees : [];
    const parkUrl = this.safeExternalUrl(park.url);

    return `
      <article class="park-detail">
        <div class="detail-hero">
          <img data-park-image src="${this.escapeHTML(this.safeImageUrl(image?.url))}"
               alt="${this.escapeHTML(image?.altText || `${name} landscape`)}"
               loading="eager" decoding="async">
          <div class="detail-hero-content">
            <p class="eyebrow">${this.escapeHTML(getParkLocation(park))}</p>
            <h1>${this.escapeHTML(name)}</h1>
          </div>
        </div>
        <div class="detail-content">
          <section class="detail-section" aria-labelledby="about-park">
            <h2 id="about-park">About the park</h2>
            <p>${this.escapeHTML(park.description || "A park description is not available yet.")}</p>
            <p>${this.escapeHTML(park.directionsInfo || "Directions are not available yet.")}</p>
            ${
              park.directionsUrl
                ? `<a class="text-link" href="${this.escapeHTML(this.safeExternalUrl(park.directionsUrl))}" target="_blank" rel="noopener noreferrer">Get directions</a>`
                : ""
            }
          </section>
          <section class="detail-section weather-section" aria-labelledby="weather-heading">
            <h2 id="weather-heading">Park weather</h2>
            <div id="park-weather" aria-live="polite">
                <p class="status-message">Loading current conditions and the 7-day forecast…</p>
            </div>
          </section>
          <div class="detail-grid">
            <section class="card detail-section" aria-labelledby="activities-heading">
              <div class="card-body">
                <h2 id="activities-heading">Activities</h2>
                ${
                  activities.length
                    ? `<ul class="detail-list">${activities
                        .map((activity) => `<li>${this.escapeHTML(activity)}</li>`)
                        .join("")}</ul>`
                    : "<p>Activity information is not available yet.</p>"
                }
              </div>
            </section>
            <section class="card detail-section" aria-labelledby="fees-heading">
              <div class="card-body">
                <h2 id="fees-heading">Entrance fees</h2>
                ${
                  fees.length
                    ? `<ul class="detail-list">${fees
                        .map(
                          (fee) => `
                            <li>
                              <strong>${this.escapeHTML(fee.title || "Entrance fee")}</strong>
                              <span>${this.escapeHTML(fee.cost ? `$${fee.cost}` : "Fee details unavailable")}</span>
                              ${
                                fee.description
                                  ? `<p>${this.escapeHTML(fee.description)}</p>`
                                  : ""
                              }
                            </li>
                          `,
                        )
                        .join("")}</ul>`
                    : "<p>Entrance fee information is not available yet.</p>"
                }
              </div>
            </section>
          </div>
          <section class="detail-section" aria-labelledby="accessibility-heading">
            <h2 id="accessibility-heading">Accessibility</h2>
            <p>${this.escapeHTML(
              park.accessibilityInformation ||
                "Accessibility information is not available yet. Check the official park website before your visit.",
            )}</p>
          </section>
          <div class="detail-actions">
            <button class="favorite-button" type="button"
                    data-favorite-code="${this.escapeHTML(code)}"
                    aria-pressed="${isFavorite}">
              ${isFavorite ? "Remove favorite" : "Add favorite"}
            </button>
            <a class="button button-secondary" href="#/trips?park=${encodeURIComponent(code)}">Plan trip</a>
            ${
              parkUrl
                ? `<a class="text-link" href="${this.escapeHTML(parkUrl)}" target="_blank" rel="noopener noreferrer">Visit official NPS website</a>`
                : '<p class="form-help">The official NPS website link is not available.</p>'
            }
          </div>
        </div>
      </article>
    `;
  }

  renderDetailError(message) {
    return `
      <p class="eyebrow">Park details</p>
      <h1>Park unavailable</h1>
      <p class="error-state">${this.escapeHTML(message)}</p>
      <a class="button button-secondary" href="#/discover">Find a park</a>
    `;
  }

  renderNotFound(path) {
    return `
      <section class="page-section">
        <p class="eyebrow">TrailMark</p>
        <h1>Page Not Found</h1>
        <p>No application page exists for "${this.escapeHTML(path)}".</p>
        <a class="button button-secondary" href="#/home">Return home</a>
      </section>
    `;
  }

  cacheParks(parks) {
    for (const park of parks) {
      const code = getParkCode(park).toLowerCase();
      if (code) {
        this.parkCache.set(code, park);
      }
    }
  }

  readFavoriteCodes() {
    const missing = {};
    const parsed = getLocalStorage(
      FAVORITES_KEY,
      missing,
      this.browserWindow.localStorage,
    );
    if (parsed === missing) {
      return [];
    }
    if (
      !Array.isArray(parsed) ||
      parsed.some((code) => typeof code !== "string" || !/^[a-z0-9-]{1,20}$/i.test(code))
    ) {
      return [];
    }
    return [...new Set(parsed.map((code) => code.toLowerCase()))];
  }

  toggleFavorite(parkCode) {
    const code = String(parkCode || "").toLowerCase();
    if (!/^[a-z0-9-]{1,20}$/.test(code)) {
      this.setGlobalStatus("This park cannot be saved as a favorite.");
      return;
    }

    try {
      const favorites = this.readFavoriteCodes();
      const next = favorites.includes(code)
        ? favorites.filter((favorite) => favorite !== code)
        : [...favorites, code];
      setLocalStorage(FAVORITES_KEY, next, this.browserWindow.localStorage);
      this.render();
    } catch {
      this.setGlobalStatus("Your browser could not save this favorite. Check storage permissions and try again.");
    }
  }

  showLoadError(container, error, fallbackMessage) {
    if (!container || !container.isConnected) {
      return;
    }
    const message = error instanceof Error ? error.message : fallbackMessage;
    container.innerHTML = `
      <p class="error-state">${this.escapeHTML(message || fallbackMessage)}</p>
      <button class="button-secondary" type="button" data-retry>Try again</button>
    `;
    container.querySelector("[data-retry]")?.addEventListener("click", () => this.render());
  }

  setGlobalStatus(message) {
    const status = this.root.querySelector("#global-status");
    if (status) {
      status.textContent = message;
    }
  }

  updateConnectionStatus() {
    const isOffline = this.browserWindow.navigator?.onLine === false;
    this.setGlobalStatus(
      isOffline
        ? "You are offline. Saved trips and favorites remain available, but live park and weather requests may fail."
        : "",
    );
  }

  safeImageUrl(value) {
    return this.safeExternalUrl(value) || IMAGE_FALLBACK;
  }

  safeExternalUrl(value) {
    if (!value) {
      return "";
    }
    try {
      const url = new URL(value);
      return url.protocol === "https:" ? url.href : "";
    } catch {
      return "";
    }
  }

  escapeHTML(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }
}

export default AppRouter;
