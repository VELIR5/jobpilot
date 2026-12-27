// No repository credentials or application secrets required.
const repo = "VELIR5/jobpilot";
const origin = process.env.JOBPILOT_PUBLIC_URL || "https://job.vcrelay.com";
const expected = process.argv[2];
if (expected && !/^[0-9a-f]{40}$/.test(expected)) throw new Error("Supply the full release commit SHA");
async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: "error", cache: "no-store",
    headers: { "user-agent": "JobPilot-Release-Status", "Cache-Control": "no-cache" } });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.json();
}
try {
  const target = expected || (await get("https://api.github.com/repos/" + repo + "/git/ref/heads/master")).object.sha;
  const actual = await get(new URL("/api/health", origin));
  const reported = /^[0-9a-f]{40}$/.test(actual.releaseSha) ? actual.releaseSha : "unknown";
  const ok = actual.status === "ok" && target === reported;
  console.log(JSON.stringify({ target, reported, deployed: ok }));
  if (!ok) process.exitCode = 1;
} catch { console.error("Release status unavailable. Check host connectivity, HTTPS and GitHub API access."); process.exitCode = 2; }
