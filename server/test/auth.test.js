import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDb } from '../src/config/db.js';
import { requireAuth, requireRole } from '../src/middleware/auth.js';
import { errorHandler } from '../src/middleware/errors.js';
import { User } from '../src/models/User.js';

// Safety check: these tests delete users, so refuse any other database.
if (!process.env.MONGO_URL?.endsWith('/gamepulse_test')) {
  throw new Error('Tests must run on the gamepulse_test database');
}

const fan = { email: 'fan@example.com', password: 'cover-drive', name: 'Asha' };

let server;
let baseUrl;

before(async () => {
  await connectDB();
  await User.init(); // wait for the unique email index

  const app = express();
  app.get('/admin-only', requireAuth, requireRole('admin'), (req, res) => {
    res.json({ ok: true });
  });
  app.use(createApp());
  app.use(errorHandler);

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(() => User.deleteMany({}));

after(async () => {
  await User.deleteMany({});
  server.close();
  await disconnectDb();
});

async function call(method, path, { body, token } = {}) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

const signup = (body) => call('POST', '/api/auth/signup', { body });
const login = (body) => call('POST', '/api/auth/login', { body });

test('signup returns a token and a safe user object', async () => {
  const res = await signup(fan);
  assert.equal(res.status, 201);
  assert.ok(res.body.token);
  assert.deepEqual(Object.keys(res.body.user).sort(), ['email', 'id', 'name', 'role']);
});

test('the password is stored as a hash', async () => {
  await signup(fan);
  const user = await User.findOne({ email: fan.email }).select('+passwordHash');
  assert.notEqual(user.passwordHash, fan.password);
});

test('signup ignores a role sent by the user', async () => {
  const res = await signup({ ...fan, role: 'admin' });
  assert.equal(res.body.user.role, 'fan');
});

test('signup rejects bad input', async () => {
  assert.equal((await signup({ ...fan, email: 'nope' })).status, 400);
  assert.equal((await signup({ ...fan, password: '123' })).status, 400);
  assert.equal((await signup({ ...fan, name: ' ' })).status, 400);
  assert.equal((await call('POST', '/api/auth/signup')).status, 400);
});

test('two signups at the same moment create only one user', async () => {
  const results = await Promise.all([
    signup(fan),
    signup({ ...fan, email: 'FAN@example.com' }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  assert.equal(await User.countDocuments(), 1);
});

test('login works, and the token opens /me', async () => {
  await signup(fan);
  const res = await login({ email: 'Fan@Example.com', password: fan.password });
  assert.equal(res.status, 200);

  const me = await call('GET', '/api/auth/me', { token: res.body.token });
  assert.equal(me.body.user.email, fan.email);
});

test('a wrong password and an unknown email give the same answer', async () => {
  await signup(fan);
  const wrongPassword = await login({ ...fan, password: 'wrong-one' });
  const unknownEmail = await login({ ...fan, email: 'who@example.com' });
  assert.equal(wrongPassword.status, 401);
  assert.deepEqual(wrongPassword, unknownEmail);
});

test('login rejects a MongoDB query object', async () => {
  await signup(fan);
  const res = await login({ email: { $ne: null }, password: { $ne: null } });
  assert.equal(res.status, 401);
});

test('missing, forged and expired tokens are rejected', async () => {
  const { body } = await signup(fan);
  const subject = body.user.id;
  const forged = jwt.sign({}, 'some-other-secret', { subject });
  const expired = jwt.sign({}, process.env.JWT_SECRET, { subject, expiresIn: -10 });

  assert.equal((await call('GET', '/api/auth/me')).status, 401);
  assert.equal((await call('GET', '/api/auth/me', { token: forged })).status, 401);
  assert.equal((await call('GET', '/api/auth/me', { token: expired })).status, 401);
});

test('admin routes reject fans and accept admins', async () => {
  const { body } = await signup(fan);
  assert.equal((await call('GET', '/admin-only', { token: body.token })).status, 403);

  await User.updateOne({ email: fan.email }, { role: 'admin' });
  assert.equal((await call('GET', '/admin-only', { token: body.token })).status, 200);
});
test('too many wrong passwords block that email for a while', async () => {
  const user = { ...fan, email: 'guess@example.com' };
  await signup(user);
  for (let i = 0; i < 10; i += 1) {
    assert.equal((await login({ ...user, password: 'wrong-one' })).status, 401);
  }
  assert.equal((await login(user)).status, 429);

  const other = { ...fan, email: 'other@example.com' };
  await signup(other);
  assert.equal((await login(other)).status, 200);
});
