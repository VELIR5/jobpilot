import { services } from "@/domain/controls";
import { Login } from "@/components/Login";
import { operator } from "@/infrastructure/plans";

export const dynamic = "force-dynamic";
export default function InvitePage() {
  const env = process.env;
  return <Login delivery={services().delivery} emailReady={!!(env.RESEND_API_KEY && env.RESEND_FROM_ADDRESS && env.JOBPILOT_SESSION_SECRET)}
    googleReady={!!(env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET && env.JOBPILOT_PUBLIC_URL && env.JOBPILOT_SESSION_SECRET)}
    support={operator().email}/>;
}
