import { createHmac } from "node:crypto";

// Block a historical example that was published in early project notes.
const retiredHash = "0ed4c516fef5f76ac74edbf6260f7c90b6e02c0cc74e899620b21d3d9214441c";

export function gateConfigured() {
  const hash = process.env.JOBPILOT_ACCESS_PASSWORD_HASH;
  return !!hash && /^[a-f0-9]{64}$/.test(hash) && hash !== retiredHash;
}

export function gateToken() {
  const hash = process.env.JOBPILOT_ACCESS_PASSWORD_HASH || "";
  return "v2." + createHmac("sha256", process.env.JOBPILOT_SESSION_SECRET || "")
    .update("gate-v2:" + hash).digest("hex");
}
