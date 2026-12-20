import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  checkPassword,
  createSessionToken,
  verifySessionToken,
  SESSION_TTL_SECONDS,
} from "../src/lib/auth.ts";

const env = process.env as Record<string, string | undefined>;
const SECRET = "x".repeat(40);

beforeEach(() => {
  env.NODE_ENV = "test";
  env.SESSION_SECRET = SECRET;
  env.ADMIN_PASSWORD = "correct horse";
});

test("a fresh token verifies", () => {
  assert.equal(verifySessionToken(createSessionToken()), true);
});

test("tokens expire after the session lifetime", () => {
  const now = Date.now();
  const token = createSessionToken(now);
  assert.equal(verifySessionToken(token, now + (SESSION_TTL_SECONDS - 60) * 1000), true);
  assert.equal(verifySessionToken(token, now + (SESSION_TTL_SECONDS + 1) * 1000), false);
});

test("tampered, malformed and old-format tokens are rejected", () => {
  const [version, expires, sig] = createSessionToken().split(".");
  assert.equal(verifySessionToken(`${version}.${Number(expires) + 999999}.${sig}`), false);
  assert.equal(verifySessionToken(`${version}.${expires}.${"0".repeat(64)}`), false);
  assert.equal(verifySessionToken("admin.abc123"), false); // the previous never-expiring format
  assert.equal(verifySessionToken(""), false);
  assert.equal(verifySessionToken(undefined), false);
});

test("changing SESSION_SECRET or ADMIN_PASSWORD ends existing sessions", () => {
  const token = createSessionToken();
  env.SESSION_SECRET = "y".repeat(40);
  assert.equal(verifySessionToken(token), false);
  env.SESSION_SECRET = SECRET;
  env.ADMIN_PASSWORD = "new password";
  assert.equal(verifySessionToken(token), false);
});

test("production refuses to sign or accept sessions without a strong secret", () => {
  const token = createSessionToken();
  env.NODE_ENV = "production";
  env.SESSION_SECRET = "";
  assert.throws(() => createSessionToken(), /SESSION_SECRET/);
  assert.equal(verifySessionToken(token), false);
  env.SESSION_SECRET = "insecure-default-secret-change-me"; // the old default, 33 chars
  assert.equal(verifySessionToken(token), false);
});

test("password check", () => {
  assert.equal(checkPassword("correct horse"), true);
  assert.equal(checkPassword("wrong"), false);
  env.ADMIN_PASSWORD = "";
  assert.equal(checkPassword(""), false);
});
