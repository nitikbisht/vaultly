import test from "node:test";
import assert from "node:assert/strict";
import { createOpaqueToken, hashOpaqueToken } from "../src/utils/tokens.js";

test("opaque tokens are high-entropy URL-safe strings", () => {
  const token = createOpaqueToken();
  assert.match(token, /^[A-Za-z0-9_-]{40,}$/);
});

test("token hashes are deterministic and do not equal the original token", () => {
  const token = createOpaqueToken();
  const first = hashOpaqueToken(token);
  assert.equal(first, hashOpaqueToken(token));
  assert.notEqual(first, token);
  assert.match(first, /^[a-f0-9]{64}$/);
});
