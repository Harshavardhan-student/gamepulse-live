import mongoose from 'mongoose';

export const MAX_CHAT_LENGTH = 300;

const chatMessageSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true },
    text: { type: String, required: true, maxlength: MAX_CHAT_LENGTH },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

chatMessageSchema.index({ matchId: 1, _id: -1 });

export const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);

export function toChatView(message) {
  return {
    id: message._id.toString(),
    userId: message.userId.toString(),
    name: message.name,
    text: message.text,
    createdAt: message.createdAt,
  };
}
