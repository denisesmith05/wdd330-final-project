const ROUTES = [
  { path: "home", label: "Home" },
  { path: "discover", label: "Discover" },
  { path: "park-details", label: "Park Details" },
  { path: "trips", label: "Trips" },
  { path: "packing", label: "Packing" },
  { path: "favorites", label: "Favorites" },
];

export class AppRouter {
  constructor(root, browserWindow = globalThis.window) {
    if (!root) {
      throw new Error("Application root element was not found.");
    }

    this.root = root;
    this.browserWindow = browserWindow;
    this.routes = ROUTES;
  }

  start() {
    this.render();
    this.browserWindow.addEventListener("hashchange", () => this.render());
    this.root.addEventListener("click", (event) => {
      const toggle = event.target.closest("[data-nav-toggle]");
      if (!toggle) {
        return;
      }

      const navigation = this.root.querySelector("#primary-navigation");
      const isExpanded = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!isExpanded));
      navigation.hidden = isExpanded;
    });

    if (!this.browserWindow.location.hash) {
      this.navigate("home", false);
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
    const routePath = path.split("/")[0];
    const route = this.routes.find((item) => item.path === routePath);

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
          ${route ? this.renderPage(route, path) : this.renderNotFound(path)}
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
  }

  renderPage(route, path) {
    const detailId = path.split("/")[1];
    const title = route.label;
    const description =
      route.path === "park-details"
        ? detailId
          ? `Details for park "${this.escapeHTML(detailId)}".`
          : "Select a park to view its details."
        : `${title} page`;

    return `
      <section>
        <h1>${title}</h1>
        <p>${description}</p>
      </section>
    `;
  }

  renderNotFound(path) {
    const escapedPath = this.escapeHTML(path);

    return `
      <section>
        <p class="eyebrow">TrailMark</p>
        <h1>Page Not Found</h1>
        <p>No application page exists for "${escapedPath}".</p>
        <a href="#/home">Return home</a>
      </section>
    `;
  }

  escapeHTML(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  }
}

export default AppRouter;
