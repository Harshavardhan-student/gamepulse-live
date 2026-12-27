import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { askLimit } from '../middleware/rateLimit.js';
import { answerQuestion } from '../services/askMatch.js';

const MAX_QUESTION_LENGTH = 300;

// Mounted at /api/matches/:id, so req.match is already loaded.
export const askRouter = Router();

askRouter.post('/ask', requireAuth, askLimit, async (req, res) => {
  const { question } = req.body ?? {};
  const text = typeof question === 'string' ? question.trim() : '';
  if (!text || text.length > MAX_QUESTION_LENGTH) {
    throw new HttpError(400, `Question must be 1 to ${MAX_QUESTION_LENGTH} characters`);
  }
  res.json({ answer: await answerQuestion(req.match, text) });
});
