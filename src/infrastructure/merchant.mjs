import { createPrivateKey, createPublicKey } from "node:crypto";

const identifier = /^\d{12,24}$/;
function pem(value, label) {
  const text = value?.replace(/\\n/g, "\n").trim();
  if (!text || text.includes("-----")) return text;
  return "-----BEGIN " + label + "-----\n" + text + "\n-----END " + label + "-----";
}

// Used by preflight, pricing and checkout. Never surface parser errors or key material to users.
export function readMerchant(env = process.env) {
  const appId = env.ALIPAY_APP_ID?.trim(), seller = env.ALIPAY_SELLER_ID?.trim();
  const keyType = env.ALIPAY_KEY_TYPE || "PKCS8";
  if (!appId || !seller || !identifier.test(appId) || !identifier.test(seller) ||
      !["PKCS1", "PKCS8"].includes(keyType)) return null;
  const privateKey = pem(env.ALIPAY_PRIVATE_KEY, keyType === "PKCS1" ? "RSA PRIVATE KEY" : "PRIVATE KEY");
  const alipayPublicKey = pem(env.ALIPAY_PUBLIC_KEY, "PUBLIC KEY");
  if (!privateKey || !alipayPublicKey || !alipayPublicKey.startsWith("-----BEGIN PUBLIC KEY-----")) return null;
  try {
    const merchantKey = createPrivateKey(privateKey);
    const providerKey = createPublicKey(alipayPublicKey);
    if (![merchantKey, providerKey].every(key => key.asymmetricKeyType === "rsa" && key.asymmetricKeyDetails?.modulusLength >= 2048) ||
        createPublicKey(merchantKey).equals(providerKey)) return null;
    return {
      appId, seller, keyType,
      privateKey: merchantKey.export({ format: "pem", type: keyType.toLowerCase() }).toString(),
      alipayPublicKey: providerKey.export({ format: "pem", type: "spki" }).toString(),
    };
  } catch { return null; }
}

export function publicHttps(value) {
  try {
    const u = new URL(value);
    const hostname = u.hostname.toLowerCase().replace(/\.$/, "");
    return u.protocol === "https:" && !u.username && !u.password && hostname.includes(".") &&
      !/(^|\.)(localhost|example|invalid|test|example\.(com|net|org))$/.test(hostname) && !/^\d+\.\d+\.\d+\.\d+$/.test(hostname);
  } catch { return false; }
}

export function usableEmail(value) {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value || "") &&
    !/@example\.|\.(example|invalid|test)$/i.test(value);
}

export function salesPrice(value) {
  return typeof value === "string" && /^[1-9]\d{0,5}$/.test(value) && Number(value) <= 999900 ? Number(value) : null;
}
