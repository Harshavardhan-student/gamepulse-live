import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { ChatMessage, MAX_CHAT_LENGTH, toChatView } from '../models/ChatMessage.js';
import { countSharedMessage } from '../services/chatLimit.js';
import { isMessageAllowed } from '../services/moderation.js';
import { matchEvents } from '../services/matchEvents.js';

const HISTORY_SIZE = 50;

// Mounted at /api/matches/:id, so req.match is already loaded.
export const chatRouter = Router();

function readText(value) {
  if (typeof value !== 'string') return '';
  // Control characters and direction overrides can scramble the chat for others.
  return value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim();
}

chatRouter.get('/chat', async (req, res) => {
  const newestFirst = await ChatMessage.find({ matchId: req.match._id })
    .sort({ _id: -1 })
    .limit(HISTORY_SIZE)
    .lean();
  res.json({ messages: newestFirst.reverse().map(toChatView) });
});

chatRouter.post('/chat', requireAuth, async (req, res) => {
  const text = readText(req.body?.text);
  if (!text || text.length > MAX_CHAT_LENGTH) {
    throw new HttpError(400, `Message must be 1 to ${MAX_CHAT_LENGTH} characters`);
  }

  // Count before asking the AI, so blocked messages also use up the limit.
  const waitSeconds = await countSharedMessage(req.user._id.toString());
  if (waitSeconds > 0) {
    res.set('Retry-After', String(waitSeconds));
    throw new HttpError(429, `Too many messages. Try again in ${waitSeconds} seconds`);
  }

  if (!(await isMessageAllowed(text))) {
    throw new HttpError(422, 'This message breaks the chat rules. Please keep it friendly');
  }

  const saved = await ChatMessage.create({
    matchId: req.match._id,
    userId: req.user._id,
    name: req.user.name,
    text,
  });
  const message = toChatView(saved);
  matchEvents.emit('message', req.match._id, { type: 'chat', message });
  res.status(201).json({ message });
});
