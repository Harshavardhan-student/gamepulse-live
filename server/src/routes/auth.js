import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { loginLimit } from '../middleware/rateLimit.js';
import { HttpError } from '../middleware/errors.js';
import { User, toPublicUser } from '../models/User.js';
import { checkPassword, hashPassword } from '../utils/password.js';
import { createToken } from '../utils/token.js';

export const authRouter = Router();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function readCredentials(body) {
  const email = readText(body?.email).toLowerCase();
  const password = typeof body?.password === 'string' ? body.password : '';
  return { email, password };
}

authRouter.post('/signup', async (req, res) => {
  const { email, password } = readCredentials(req.body);
  const name = readText(req.body?.name);

  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new HttpError(400, 'Enter a valid email');
  }
  if (!name || name.length > 50) {
    throw new HttpError(400, 'Name must be 1 to 50 characters');
  }
  // bcrypt only reads the first 72 bytes of a password.
  if (password.length < 6 || Buffer.byteLength(password) > 72) {
    throw new HttpError(400, 'Password must be 6 to 72 characters');
  }

  const passwordHash = await hashPassword(password);

  let user;
  try {
    // The role is set here and never read from the request.
    user = await User.create({ email, name, passwordHash, role: 'fan' });
  } catch (err) {
    if (err.code === 11000) {
      throw new HttpError(409, 'This email is already registered');
    }
    throw err;
  }

  res.status(201).json({ token: createToken(user), user: toPublicUser(user) });
});

authRouter.post('/login', loginLimit, async (req, res) => {
  const { email, password } = readCredentials(req.body);

  const user = await User.findOne({ email }).select('+passwordHash');
  const passwordOk = await checkPassword(password, user?.passwordHash);

  if (!user || !passwordOk) {
    throw new HttpError(401, 'Wrong email or password');
  }

  res.json({ token: createToken(user), user: toPublicUser(user) });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: toPublicUser(req.user) });
});