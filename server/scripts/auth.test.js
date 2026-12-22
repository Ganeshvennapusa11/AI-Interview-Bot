import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import User from "../src/models/User.js";
import { app } from "../src/server.js";

test("health, readiness, and authentication HTTP contracts", { timeout: 15000 }, async (t) => {
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-jwt-secret";
  // The test uses an in-memory user store instead of a production database.
  const users = new Map();
  let ready = false;
  const original = Object.getOwnPropertyDescriptor(mongoose.connection, "readyState");
  Object.defineProperty(mongoose.connection, "readyState", { configurable: true, get: () => ready ? 1 : 0 });
  t.after(() => {
    if (original) Object.defineProperty(mongoose.connection, "readyState", original);
    else delete mongoose.connection.readyState;
  });
  t.mock.method(User, "findOne", ({ email }) => Promise.resolve(users.get(email) || null));
  t.mock.method(User, "create", async (data) => {
    const user = new User(data);
    user.password = await bcrypt.hash(data.password, 4);
    users.set(data.email, user);
    return user;
  });
  for (const key of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "RESEND_API_KEY", "EMAIL_FROM"]) {
    const previous = process.env[key];
    delete process.env[key];
    t.after(() => { if (previous !== undefined) process.env[key] = previous; });
  }
  t.after(() => {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body) => fetch(base + path, {
    method: "POST",
    signal: AbortSignal.timeout(5000),
    headers: { "Content-Type": "application/json", Origin: "https://ai-interview-bot-xlmz.vercel.app" },
    body: JSON.stringify(body),
  });
  assert.equal((await fetch(base + "/health", { signal: AbortSignal.timeout(5000) })).status, 200);
  assert.equal((await fetch(base + "/ready", { signal: AbortSignal.timeout(5000) })).status, 503);
  const unavailable = await post("/api/user/login", {});
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).code, "DATABASE_NOT_READY");
  ready = true;
  assert.equal((await fetch(base + "/ready", { signal: AbortSignal.timeout(5000) })).status, 200);
  const credentials = { name: "Test User", email: "test@example.invalid", password: "TestPass!123" };
  const signup = await post("/api/user/register", credentials);
  assert.equal(signup.status, 201);
  assert.equal(signup.headers.get("access-control-allow-origin"), "https://ai-interview-bot-xlmz.vercel.app");
  const registered = await signup.json();
  assert.ok(jwt.verify(registered.token, process.env.JWT_SECRET));
  assert.equal(registered.user.password, undefined);
  assert.equal((await post("/api/user/register", credentials)).status, 409);
  const login = await post("/api/user/login", credentials);
  assert.equal(login.status, 200);
  assert.equal((await login.json()).user.email, credentials.email);
  assert.equal((await post("/api/user/login", { ...credentials, password: "wrong" })).status, 401);
  assert.equal((await post("/api/user/forgot-password", { email: credentials.email })).status, 503);
});
