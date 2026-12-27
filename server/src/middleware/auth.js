import { User } from '../models/User.js';
import { readToken } from '../utils/token.js';
import { HttpError } from './errors.js';

export async function requireAuth(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw new HttpError(401, 'Please log in');
  }

  let userId;
  try {
    userId = readToken(token);
  } catch {
    throw new HttpError(401, 'Your session is invalid or has expired');
  }

  const user = await User.findById(userId);
  if (!user) throw new HttpError(401, 'Please log in');

  req.user = user;
  next();
}

// Use after requireAuth.
export function requireRole(role) {
  return (req, res, next) => {
    if (req.user.role !== role) {
      throw new HttpError(403, 'You do not have permission to do this');
    }
    next();
  };
}