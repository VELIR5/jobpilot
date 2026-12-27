import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,scryptSync,timingSafeEqual} from "node:crypto";
import {cookies,headers} from "next/headers";
import {id,now,one,run} from "./db";

const COOKIE="jobpilot_session";
const secret=()=>process.env.JOBPILOT_SESSION_SECRET||"";
const digest=(value:string)=>createHash("sha256").update(value).digest("hex");

export function hashPassword(password:string,salt=randomBytes(16).toString("hex")){return {salt,hash:scryptSync(password,salt,32).toString("hex")}}
export function verifyPassword(password:string,user:{passwordHash:string;passwordSalt:string}){if(user.passwordSalt==="legacy-sha256")return timingSafeEqual(Buffer.from(digest(password)),Buffer.from(user.passwordHash));const actual=scryptSync(password,user.passwordSalt,32);return timingSafeEqual(actual,Buffer.from(user.passwordHash,"hex"))}
export function createUser(email:string,password:string,role="user"){const passwordData=hashPassword(password),userId=id();run("INSERT INTO users VALUES(?,?,?,?,?,?)",userId,email.toLowerCase(),passwordData.hash,passwordData.salt,role,now());return userId}
// OAuth login: identity comes from the provider, so there is no user-facing password. Reuse an existing
// account after successful OTP or provider verification.
export function findOrCreateOAuthUser(email: string) {
  const normalized = email.trim().toLowerCase();
  const existing = one<{ id: string }>("SELECT id FROM users WHERE email=?", normalized);
  const owner = normalized === process.env.JOBPILOT_OWNER_EMAIL?.trim().toLowerCase();
  if (existing) {
    if (owner) run("UPDATE users SET role='owner' WHERE id=? AND role<>'owner'", existing.id);
    return existing.id;
  }
  return createUser(normalized, randomBytes(24).toString("hex"), owner ? "owner" : "user");
}
function sign(userId:string){return createHmac("sha256",secret()).update(userId).digest("hex")}
const WEEK = 7 * 24 * 3600;
type Channel = "web" | "miniapp";
function issueSession(userId: string, channel: Channel) {
  if (!secret()) throw new Error("Missing session configuration");
  const token = randomBytes(32).toString("base64url");
  const at = Date.now();
  run("DELETE FROM sessions WHERE expiresAt<=?", at);
  run("INSERT INTO sessions(tokenHash,userId,channel,createdAt,expiresAt) VALUES(?,?,?,?,?)",
    sign("session:" + token), userId, channel, at, at + WEEK * 1000);
  return token;
}

export function sessionCookie(userId: string) {
  return { name: COOKIE, value: issueSession(userId, "web"), options: {
    httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production",
    maxAge: WEEK, path: "/",
  } };
}

export async function setSession(userId: string) {
  const jar = await cookies();
  const cookie = sessionCookie(userId);
  const previous = jar.get(COOKIE)?.value;
  if (previous) run("DELETE FROM sessions WHERE tokenHash=? AND channel='web'", sign("session:" + previous));
  jar.set(cookie.name, cookie.value, cookie.options);
}

export async function clearSession() {
  const jar = await cookies();
  const value = jar.get(COOKIE)?.value;
  if (value) run("DELETE FROM sessions WHERE tokenHash=? AND channel='web'", sign("session:" + value));
  jar.delete(COOKIE);
}

export type Account = { id: string; email: string; role: string };
function resolveSession(value: string, channel: Channel) {
  if (!secret() || !/^[\w-]{43}$/.test(value)) return null;
  return one<Account>(
    `SELECT u.id,u.email,u.role FROM sessions s JOIN users u ON u.id=s.userId
     WHERE s.tokenHash=? AND s.channel=? AND s.expiresAt>?`,
    sign("session:" + value), channel, Date.now(),
  ) ?? null;
}

export async function currentUser() {
  const auth = (await headers()).get("authorization");
  if (auth) return verifyBearerSession(auth.match(/^Bearer\s+(\S+)$/i)?.[1] || "");
  return resolveSession((await cookies()).get(COOKIE)?.value || "", "web");
}

export async function requireUser() {
  const user = await currentUser();
  if (!user) throw new Error("UNAUTHENTICATED");
  return user;
}

export function createBearerSession(userId: string) { return issueSession(userId, "miniapp"); }
export function verifyBearerSession(value: string) { return resolveSession(value, "miniapp"); }

export function createMiniappBindingToken(openid: string) {
  const payload = "bind." + openid + "." + (Date.now() + 600_000);
  return payload + "." + sign(payload);
}

export function verifyMiniappBindingToken(value: string) {
  const parts = value.split(".");
  const [kind, openid, expires, signature] = parts;
  if (!secret() || parts.length !== 4 || kind !== "bind" || !openid ||
      !/^\d{13}$/.test(expires) || Number(expires) <= Date.now() ||
      !/^[a-f0-9]{64}$/.test(signature)) return null;
  const expected = sign(parts.slice(0, 3).join("."));
  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected)) ? openid : null;
}

function encryptionKey(){return createHash("sha256").update(secret()).digest()}
export function encryptUserSecret(userId:string,key:string,value:string){const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",encryptionKey(),iv);cipher.setAAD(Buffer.from(`${userId}:${key}`));const ciphertext=Buffer.concat([cipher.update(value,"utf8"),cipher.final()]),tag=cipher.getAuthTag();run("INSERT INTO user_secrets VALUES(?,?,?,?,?,?) ON CONFLICT(userId,key) DO UPDATE SET ciphertext=excluded.ciphertext,iv=excluded.iv,tag=excluded.tag,updatedAt=excluded.updatedAt",userId,key,ciphertext.toString("base64"),iv.toString("base64"),tag.toString("base64"),now())}
export function decryptUserSecret(userId:string,key:string){const row=one<any>("SELECT * FROM user_secrets WHERE userId=? AND key=?",userId,key);if(!row)return null;const decipher=createDecipheriv("aes-256-gcm",encryptionKey(),Buffer.from(row.iv,"base64"));decipher.setAAD(Buffer.from(`${userId}:${key}`));decipher.setAuthTag(Buffer.from(row.tag,"base64"));return Buffer.concat([decipher.update(Buffer.from(row.ciphertext,"base64")),decipher.final()]).toString("utf8")}
