import AppRouter from "./AppRouter.mjs";

export { AppRouter };
export default AppRouter;

export function initRouter(root) {
  const router = new AppRouter(root);
  router.start();
  return router;
}
