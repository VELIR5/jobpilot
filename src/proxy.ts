import {NextRequest,NextResponse} from "next/server";
import { validGateToken } from "@/infrastructure/gate";

export function proxy(request:NextRequest){
  const {pathname}=request.nextUrl;
  const authPath=pathname.replace(/\/+$/,"");
  const isSignIn=authPath==="/invite"||authPath==="/api/invite"||authPath.startsWith("/api/oauth/");
  const isApi=pathname.startsWith("/api/");
  // Mini-program clients cannot carry the browser-only gate/session cookies. The session exchange
  // endpoint is public by design, while other bearer API requests are only allowed past this cheap
  // edge presence check. Protected routes validate the channel, session record and expiry.
  const isHealthCheck=pathname==="/api/health";
  const isMiniappSession=authPath==="/api/miniapp/session";
  const hasBearer=isApi&&/^Bearer\s+\S+$/i.test(request.headers.get("authorization")||"");
  const publicPaths = ["/privacy", "/terms", "/plans", "/welcome", "/icon.svg", "/robots.txt", "/api/billing/notify"];
  if (publicPaths.includes(pathname)) return NextResponse.next();
  if (pathname.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    const maxBytes = pathname === "/api/resume" ? 5 * 1024 * 1024 + 65536 :
      pathname === "/api/opportunities/backup" ? 10 * 1024 * 1024 : 128 * 1024;
    if (Number(request.headers.get("content-length")) > maxBytes)
      return Response.json({ error: "请求内容过大" }, { status: 413 });
    const origin = request.headers.get("origin");
    let expected = request.nextUrl.origin;
    try {
      if (process.env.JOBPILOT_PUBLIC_URL) expected = new URL(process.env.JOBPILOT_PUBLIC_URL).origin;
    } catch { return Response.json({ error: "站点地址配置错误" }, { status: 503 }); }
    // WeChat does not authenticate with browser cookies. A stray authorization
    // header must never exempt a cookie-setting endpoint from the origin check.
    const mobile = isMiniappSession || (hasBearer && !isSignIn && authPath !== "/api/gate");
    if (!mobile && (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== expected)))
      return Response.json({ error: "请求来源不受信任" }, { status: 403 });
  }
  if (pathname === "/gate" || pathname === "/api/gate") return NextResponse.next();
  if (pathname === "/" && !request.cookies.has("jobpilot_session"))
    return NextResponse.redirect(new URL("/welcome", request.url));
  if(isHealthCheck||isMiniappSession||(hasBearer&&!isSignIn))return NextResponse.next();
  // Layer 1 — site access gate.
  if(process.env.JOBPILOT_PUBLIC_SIGNUP !== "1" && !validGateToken(request.cookies.get("jobpilot_gate")?.value || "")){
    if(isApi)return Response.json({error:"需要访问密码"},{status:401});
    const url=request.nextUrl.clone();url.pathname="/gate";url.search="";url.searchParams.set("next",pathname+request.nextUrl.search);return NextResponse.redirect(url);
  }
  // Gated through. Sign-in surfaces don't require a session.
  if(isSignIn)return NextResponse.next();
  // Layer 2 — identity.
  if(!request.cookies.has("jobpilot_session")){
    if(isApi)return Response.json({error:"请先登录"},{status:401});
    const url=request.nextUrl.clone();url.pathname="/invite";url.search="";url.searchParams.set("next",pathname+request.nextUrl.search);return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config={matcher:["/((?!_next/static|_next/image|favicon.ico).*)"]};
