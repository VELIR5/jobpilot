export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startCatalogScheduler } = await import("@/infrastructure/catalog-scheduler");
    startCatalogScheduler();
    if (process.env.NEXT_PHASE !== "phase-production-build") {
      const { drainCleanup } = await import("@/infrastructure/privacy");
      const clean = () => void drainCleanup().catch(() => console.error("File cleanup pending"));
      clean();
      setInterval(clean, 3600_000).unref();
    }
  }
}
