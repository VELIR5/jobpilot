import { existsSync } from "node:fs";

// Standalone tsx commands do not inherit Next.js environment loading.
if (existsSync(".env")) process.loadEnvFile(".env");
