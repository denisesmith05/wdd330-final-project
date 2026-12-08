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
      <nav class="app-nav" aria-label="Primary">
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
      ${route ? this.renderPage(route, path) : this.renderNotFound(path)}
    `;
  }

  renderPage(route, path) {
    const detailId = path.split("/")[1];
    const title = route.label;
    const description =
      route.path === "park-details"
        ? detailId
          ? `Details for park "${detailId}".`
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
    const escapedPath = String(path)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");

    return `
      <section>
        <h1>Page Not Found</h1>
        <p>No application page exists for "${escapedPath}".</p>
        <a href="#/home">Return home</a>
      </section>
    `;
  }
}

export default AppRouter;
