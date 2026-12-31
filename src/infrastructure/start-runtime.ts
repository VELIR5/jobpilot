import { startCatalogScheduler } from "./catalog-scheduler";
import { drainCleanup } from "./privacy";
import { maintainRuntime } from "./maintenance";

export async function startRuntime() {
  const runtime = globalThis as typeof globalThis & { jobpilotMaintenance?: NodeJS.Timeout };
  if (runtime.jobpilotMaintenance) return;
  startCatalogScheduler();
  let running = false;
  async function maintain() {
    if (running) return;
    running = true;
    try {
      maintainRuntime();
      await drainCleanup();
    } catch {
      console.error("[JobPilot] scheduled maintenance could not finish");
    } finally {
      running = false;
    }
  }
  runtime.jobpilotMaintenance = setInterval(() => void maintain(), 60_000);
  runtime.jobpilotMaintenance.unref();
  await maintain();
}
