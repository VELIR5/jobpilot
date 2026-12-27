import "./runtime-env";
import { refreshJobCatalog } from "../src/infrastructure/job-catalog";

async function refresh() {
  const { errors, ...summary } = await refreshJobCatalog();
  console.log(JSON.stringify({ ...summary, errorCount: errors.length }, null, 2));
  if (summary.status === "failed" || summary.status === "partial") process.exitCode = 1;
}
void refresh().catch(() => {
  console.error("Catalog refresh failed. Check the source configuration and runtime.");
  process.exitCode = 1;
});
