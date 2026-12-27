import "./runtime-env";
import { catalogSettings } from "../src/domain/job-catalog";
import { refreshJobCatalog } from "../src/infrastructure/job-catalog";

const intervalMs = catalogSettings().refreshIntervalMinutes * 60 * 1000;
let running = false;

async function refresh() {
  if (running) return;
  running = true;
  try {
    const result = await refreshJobCatalog();
    console.log(`[JobPilot] catalog ${result.status}: ${result.acceptedCount} accepted, ${result.expiredCount} expired`);
    if (result.errors.length) console.error("Failed sources:", result.errors.length);
  } catch {
    console.error("[JobPilot] catalog worker failed");
  } finally {
    running = false;
  }
}

void refresh();
const timer = setInterval(() => void refresh(), intervalMs);
const stop = () => {
  clearInterval(timer);
  // Let active requests finish so the refresh lease is released.
  process.exitCode = 0;
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
