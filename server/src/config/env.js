function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return value;
}

const jwtSecret = required('JWT_SECRET');
if (jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters');
}


export const env = {
  port: Number(process.env.PORT) || 4000,
  mongoUrl: required('MONGO_URL'),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  jwtSecret,
  adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || '',
  groqApiKey: process.env.GROQ_API_KEY || '', // without it, AI features are off
  redisUrl: process.env.REDIS_URL || '', // only needed to run two or more servers
  aiEveryBall: process.env.AI_COMMENTARY === 'every-ball', // needs a paid Groq plan
};