import { connectDB, disconnectDb } from '../config/db.js';
import { User } from '../models/User.js';
import { hashPassword } from '../utils/password.js';

const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD || '';

async function run() {
  if (!email || password.length < 12 || Buffer.byteLength(password) > 72) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12 to 72 characters) in .env');
  }

  await connectDB();

  await User.findOneAndUpdate(
    { email },
    {
      $set: { role: 'admin', passwordHash: await hashPassword(password) },
      $setOnInsert: { name: 'Admin' },
    },
    { upsert: true },
  );

  console.log(`Admin ready: ${email}`);
}

run()
  .catch((err) => {
    console.error('Could not create the admin:', err.message);
    process.exitCode = 1;
  })
  .finally(disconnectDb);