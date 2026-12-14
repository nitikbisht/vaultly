import test from "node:test";
import assert from "node:assert/strict";
import { createOpaqueToken, hashToken } from "../src/utils/tokens.js";

test("opaque tokens are URL-safe and have 256 bits of randomness", () => {
  const token = createOpaqueToken();
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
});

test("token hashes are deterministic and do not equal the raw token", () => {
  const token = createOpaqueToken();
  assert.equal(hashToken(token), hashToken(token));
  assert.notEqual(hashToken(token), token);
  assert.match(hashToken(token), /^[a-f0-9]{64}$/);
});
