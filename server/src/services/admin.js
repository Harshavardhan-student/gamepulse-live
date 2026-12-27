import { User } from '../models/User.js';
import { hashPassword } from '../utils/password.js';

// Creates the admin, or updates the role and password if the user exists.
export async function ensureAdmin(email, password) {
  if (!email || password.length < 12 || Buffer.byteLength(password) > 72) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12 to 72 characters)');
  }

  await User.findOneAndUpdate(
    { email },
    {
      $set: { role: 'admin', passwordHash: await hashPassword(password) },
      $setOnInsert: { name: 'Admin' },
    },
    { upsert: true },
  );
}
