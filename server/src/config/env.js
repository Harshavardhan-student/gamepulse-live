function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return value;
}

export const env = {
  port: Number(process.env.PORT) || 4000,
  mongoUrl: required('MONGO_URL'),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
};  