import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDB(){
    await mongoose.connect(env.mongoUrl,{serverSelectionTimeoutMS: 5000});
    console.log('MongoDB connected');
}

export async function disconnectDb() {
  await mongoose.disconnect();
}