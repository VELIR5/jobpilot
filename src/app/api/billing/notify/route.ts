import { readLimited } from "@/infrastructure/api";
import { acceptNotification } from "@/infrastructure/payments";

export async function POST(request: Request) {
  const failure = () => new Response("failure", { status: 400 });
  try {
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/x-www-form-urlencoded") return failure();
    const data = await readLimited(request, 65536);
    if (!data) return failure();
    const fields: Record<string, string> = Object.create(null);
    for (const [key, value] of new URLSearchParams(data.toString("utf8"))) {
      if (!/^[a-zA-Z0-9_]+$/.test(key) || key in fields) return failure();
      fields[key] = value;
    }
    return acceptNotification(fields) ? new Response("success") : failure();
  } catch {
    return new Response("failure", { status: 503 });
  }
}
