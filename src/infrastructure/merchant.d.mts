export function readMerchant(env?: NodeJS.ProcessEnv): {
  appId: string; seller: string; keyType: "PKCS1" | "PKCS8";
  privateKey: string; alipayPublicKey: string;
} | null;
export function publicHttps(value?: string): boolean;
export function usableEmail(value?: string): boolean;
export function salesPrice(value?: string): number | null;
