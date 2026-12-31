// The setup command, server and preflight must agree on this versioned format.
// https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt
export const gateFormat = /^scrypt-v1:([0-9a-f]{32}):([0-9a-f]{64})$/;
export const gateOptions = Object.freeze({ N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
