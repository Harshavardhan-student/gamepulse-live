import mongoose from 'mongoose';

export const ROLES = ['fan', 'admin'];

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 50 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: 'fan' },
  },
  { timestamps: true },
);

export const User = mongoose.model('User', userSchema);

// The only user fields we ever send to a client.
export function toPublicUser(user) {
  return {
    id: user._id.toString(),
    email: user.email,
    name: user.name,
    role: user.role,
  };
}