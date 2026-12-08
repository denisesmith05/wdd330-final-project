import AppRouter from "./AppRouter.mjs";

function initializeApp() {
  const router = new AppRouter(document.querySelector("#app"));
  router.start();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeApp);
} else {
  initializeApp();
}
