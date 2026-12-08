import { getParks } from "./ExternalServices.mjs";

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
const IMAGE_FALLBACK = "./park-placeholder.svg";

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
    this.root.addEventListener("click", (event) => this.handleClick(event));
    this.root.addEventListener("submit", (event) => this.handleSubmit(event));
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
    const form = event.target.closest("[data-park-search]");
    if (!form) {
      return;
    }

    event.preventDefault();
    const formData = new this.browserWindow.FormData(form);
    const params = new URLSearchParams();
    for (const key of ["search", "state", "activity"]) {
      const value = String(formData.get(key) || "").trim();
      if (value) {
        params.set(key, value);
      }
    }

    const query = params.toString();
    this.navigate(`discover${query ? `?${query}` : ""}`);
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
      const parkCode = query.get("park");
      const park = this.parkCache.get((parkCode || "").toLowerCase());
      const parkName = park ? getParkName(park) : "";
      return `
        <section class="page-section">
          <p class="eyebrow">Make it a trip</p>
          <h1>Trips</h1>
          <p>${
            parkName
              ? `You’re ready to start planning a trip to ${this.escapeHTML(parkName)}. Trip planning tools are coming soon.`
              : "Your trip planning tools are coming soon."
          }</p>
        </section>
      `;
    }

    return `
      <section class="page-section">
        <p class="eyebrow">Get ready to go</p>
        <h1>Packing</h1>
        <p>Your park packing lists are coming soon.</p>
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
    } catch (error) {
      this.showLoadError(container, error, "Park details could not be loaded.");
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
    const raw = this.browserWindow.localStorage.getItem(FAVORITES_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (
      !Array.isArray(parsed) ||
      parsed.some((code) => typeof code !== "string" || !/^[a-z0-9-]{1,20}$/i.test(code))
    ) {
      throw new Error("Saved favorites have an invalid format.");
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
      this.browserWindow.localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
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
