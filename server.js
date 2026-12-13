import 'dotenv/config';
import express from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import {
  createApiKey,
  verifyKey,
  consumeCredit,
  listKeysByUser,
  revokeKey
} from './db.js';

const app = express();
app.use(express.json());
app.use(express.static('public'));

// Fallback chain: tries primary model first, switches automatically if busy
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.5-flash-lite'];

// 1. Rate Limiter: Max 10 requests per minute per API key (or normalized IP)
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  keyGenerator: (req) => req.headers['authorization'] || ipKeyGenerator(req.ip),
  message: { error: 'Rate limit exceeded. Max 10 requests per minute.' }
});

// 2. Auth Middleware (checks key without deducting credits yet)
function requireApiKey(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing Authorization: Bearer YOUR_API_KEY header' });
  }

  const rawKey = authHeader.split(' ')[1];
  const check = verifyKey(rawKey);

  if (!check.valid) {
    return res.status(401).json({ error: check.reason });
  }

  req.auth = check;
  next();
}

// 3. Dashboard API Routes
app.get('/v1/keys', (req, res) => {
  const { userId } = req.query;
  if (!userId) return res.status(400).json({ error: 'userId query param required' });
  res.json({ keys: listKeysByUser(userId) });
});

app.post('/v1/keys/generate', (req, res) => {
  const { userId } = req.body;
  if (!userId) return res.status(400).json({ error: 'userId is required' });

  const apiKey = createApiKey(userId, 10);
  res.json({
    message: 'Save this key now. It will not be shown again.',
    apiKey
  });
});

app.delete('/v1/keys/:id', (req, res) => {
  const { userId } = req.body;
  const deleted = revokeKey(Number(req.params.id), userId);
  if (!deleted) return res.status(404).json({ error: 'Key not found or unauthorized' });
  res.json({ message: 'API key revoked' });
});

// 4. Protected Real AI Chat Route with Automatic Fallback
app.post('/v1/chat', apiLimiter, requireApiKey, async (req, res) => {
  const { prompt } = req.body;
  if (!prompt) return res.status(400).json({ error: 'prompt is required' });

  let lastError = 'Upstream AI error';

  for (const model of MODELS) {
    try {
      const aiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }]
          })
        }
      );

      const data = await aiRes.json();

      if (aiRes.ok) {
        const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || 'No response';
        const remainingCredits = consumeCredit(req.auth.id);

        return res.json({
          user: req.auth.userId,
          modelUsed: model,
          remainingCredits,
          reply
        });
      }

      lastError = data.error?.message || `HTTP ${aiRes.status}`;

      // If temporary high demand (503) or rate limit (429), try the next model in MODELS
      if (aiRes.status === 503 || aiRes.status === 429) {
        continue;
      }

      // For permanent errors (e.g., invalid API key), stop immediately
      return res.status(502).json({ error: lastError });
    } catch (err) {
      lastError = 'Failed to connect to AI backend';
    }
  }

  // All fallback models were busy; user was NOT charged a credit
  res.status(503).json({
    error: `All AI models are currently busy (${lastError}). No credits were deducted—please try again in a few seconds.`
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Custom AI API running on http://localhost:${PORT}`);
});