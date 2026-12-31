export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE === "phase-production-build" || process.env.NODE_ENV === "test") return;
    const { startRuntime } = await import("./infrastructure/start-runtime");
    await startRuntime();
  }
}
