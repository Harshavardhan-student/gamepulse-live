import { ipKeyGenerator, rateLimit } from 'express-rate-limit';

// 10 wrong passwords per email and network every 15 minutes.
export const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    return `${ipKeyGenerator(req.ip)}|${email}`;
  },
  message: { error: 'Too many attempts. Try again in 15 minutes' },
});
