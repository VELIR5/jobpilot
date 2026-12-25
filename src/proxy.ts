import {NextRequest,NextResponse} from "next/server";
import {createHmac,timingSafeEqual} from "node:crypto";

// Verify the shared gate before allowing email-only sign-in. Protected routes
// additionally verify the per-user session through currentUser().
function validGate(request:NextRequest){
  const secret=process.env.JOBPILOT_SESSION_SECRET;
  const value=request.cookies.get("jobpilot_gate")?.value;
  if(!secret||!value)return false;
  const expected=`ok.${createHmac("sha256",secret).update("gate-ok").digest("hex")}`;
  const actualBytes=Buffer.from(value),expectedBytes=Buffer.from(expected);
  return actualBytes.length===expectedBytes.length&&timingSafeEqual(actualBytes,expectedBytes);
}
export function proxy(request:NextRequest){
  const {pathname}=request.nextUrl;
  const authPath=pathname.replace(/\/+$/,"");
  const isSignIn=authPath==="/invite"||authPath==="/api/invite"||authPath.startsWith("/api/oauth/");
  const isApi=pathname.startsWith("/api/");
  // Mini-program clients cannot carry the browser-only gate/session cookies. The session exchange
  // endpoint is public by design, while other bearer API requests are only allowed past this cheap
  // edge presence check; currentUser() still verifies the HMAC before any protected route runs.
  const isHealthCheck=pathname==="/api/health";
  const isMiniappSession=pathname==="/api/miniapp/session";
  const hasBearer=isApi&&/^Bearer\s+\S+$/i.test(request.headers.get("authorization")||"");
  if(isHealthCheck||isMiniappSession||(hasBearer&&!isSignIn))return NextResponse.next();
  // Layer 1 — site access gate.
  if(!validGate(request)){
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

export const config={matcher:["/((?!gate|api/gate|_next/static|_next/image|favicon.ico).*)"]};
