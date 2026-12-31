import { readLimited } from "./request-body";
export { readLimited } from "./request-body";
import { requireUser, type Account } from "./auth";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function problem(error: string, status: number) {
  return json({ error }, status);
}

export function authenticated(handler: (request: Request, user: Account) => Response | Promise<Response>, options: { customBody?: boolean } = {}) {
  return async (request: Request) => {
    try {
      const user = await requireUser();
      if (!["GET", "HEAD"].includes(request.method) && !options.customBody) {
        const bytes = await readLimited(request, 128 * 1024);
        if (bytes === null && request.body) return problem("请求内容过大", 413);
        if (bytes) request = new Request(request.url, {
          method: request.method, headers: request.headers, body: new Uint8Array(bytes),
        });
      }
      return await handler(request, user);
    } catch (error) {
      if (error instanceof Error && error.message === "UNAUTHENTICATED") return problem("登录已过期，请重新登录", 401);
      return problem("服务暂时不可用，请稍后重试", 503);
    }
  };
}
