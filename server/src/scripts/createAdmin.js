import { connectDB, disconnectDb } from '../config/db.js';
import { env } from '../config/env.js';
import { ensureAdmin } from '../services/admin.js';

async function run() {
  await connectDB();
  await ensureAdmin(env.adminEmail, env.adminPassword);
  console.log(`Admin ready: ${env.adminEmail}`);
}

run()
  .catch((err) => {
    console.error('Could not create the admin:', err.message);
    process.exitCode = 1;
  })
  .finally(disconnectDb);
