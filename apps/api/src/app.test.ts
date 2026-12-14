import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "./app.js";

test("liveness endpoint responds without database dependency", async () => {
  const app = createApp({ databaseCheck: async () => { throw new Error("must not be called"); } });
  const response = await request(app).get("/api/v1/health/live");
  assert.equal(response.status, 200);
  assert.equal(response.body.status, "ok");
  assert.equal(response.body.service, "vaultly-api");
});

test("readiness endpoint reports database connectivity", async () => {
  const app = createApp({ databaseCheck: async () => undefined });
  const response = await request(app).get("/api/v1/health/ready");
  assert.equal(response.status, 200);
  assert.equal(response.body.dependencies.database, "connected");
});

test("readiness endpoint fails closed when database is unavailable", async () => {
  const app = createApp({ databaseCheck: async () => { throw new Error("db unavailable"); } });
  const response = await request(app).get("/api/v1/health/ready");
  assert.equal(response.status, 503);
  assert.equal(response.body.status, "not_ready");
});
