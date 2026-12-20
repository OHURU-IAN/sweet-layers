import crypto from "node:crypto";

export const SESSION_COOKIE_NAME = "cake_admin_session";

/** How long an admin session lasts. The cookie's maxAge uses the same value. */
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const TOKEN_VERSION = "v1";
const MIN_SECRET_LENGTH = 32;

let devSecret: string | undefined;

/**
 * The key used to sign session cookies. In production a missing or short
 * SESSION_SECRET is a configuration error: we refuse to sign or accept
 * sessions rather than fall back to a guessable default. In development a
 * random per-process secret is used, so sessions end when the server restarts.
 */
function getSecret(): string {
  const secret = process.env.SESSION_SECRET ?? "";
  if (secret.length >= MIN_SECRET_LENGTH) return secret;

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      `SESSION_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters in production.`,
    );
  }
  if (!devSecret) {
    devSecret = crypto.randomBytes(32).toString("hex");
    console.warn(
      "SESSION_SECRET is missing or too short; using a temporary development secret.",
    );
  }
  return devSecret;
}

function sha256(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

/**
 * Signs the expiry time together with a fingerprint of the admin password,
 * so changing ADMIN_PASSWORD (or SESSION_SECRET) logs out every session.
 */
function sign(expiresAt: number): string {
  const passwordFingerprint = sha256(process.env.ADMIN_PASSWORD ?? "").toString("hex");
  return crypto
    .createHmac("sha256", getSecret())
    .update(`${TOKEN_VERSION}.admin.${expiresAt}.${passwordFingerprint}`)
    .digest("hex");
}

/** Create the signed, expiring token stored in the session cookie. */
export function createSessionToken(now: number = Date.now()): string {
  const expiresAt = Math.floor(now / 1000) + SESSION_TTL_SECONDS;
  return `${TOKEN_VERSION}.${expiresAt}.${sign(expiresAt)}`;
}

/** Verify a token's signature (in constant time) and that it has not expired. */
export function verifySessionToken(
  token: string | undefined,
  now: number = Date.now(),
): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) return false;

  const [, expiresRaw, signature] = parts;
  if (!/^\d{1,12}$/.test(expiresRaw)) return false;
  const expiresAt = Number(expiresRaw);
  if (expiresAt <= Math.floor(now / 1000)) return false;

  let expected: string;
  try {
    expected = sign(expiresAt);
  } catch (error) {
    console.error(error);
    return false;
  }
  return crypto.timingSafeEqual(sha256(signature), sha256(expected));
}

/** Compare a submitted password against the configured admin password in constant time. */
export function checkPassword(submitted: string): boolean {
  const expected = process.env.ADMIN_PASSWORD ?? "";
  if (!expected) return false;
  return crypto.timingSafeEqual(sha256(submitted), sha256(expected));
}
