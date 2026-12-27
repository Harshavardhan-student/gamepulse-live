import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export function createToken(user) {
  return jwt.sign({}, env.jwtSecret, {
    subject: user._id.toString(),
    expiresIn: '7d',
    algorithm: 'HS256',
  });
}

// Returns the user id, or throws if the token is invalid or expired.
export function readToken(token) {
  const payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
  return payload.sub;
}

