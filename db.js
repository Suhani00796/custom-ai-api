import Database from 'better-sqlite3';
import crypto from 'crypto';

const db = new Database('keys.db');

db.exec(`
  CREATE TABLE IF NOT EXISTS api_keys (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    key_prefix TEXT NOT NULL,
    key_hash TEXT UNIQUE NOT NULL,
    credits INTEGER DEFAULT 10,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

export function hashKey(rawKey) {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

export function createApiKey(userId, initialCredits = 10) {
  const randomPart = crypto.randomBytes(24).toString('hex');
  const rawKey = `sk-myapp-${randomPart}`;
  const keyPrefix = `${rawKey.slice(0, 13)}...${rawKey.slice(-4)}`;
  const keyHash = hashKey(rawKey);

  const stmt = db.prepare(
    'INSERT INTO api_keys (user_id, key_prefix, key_hash, credits) VALUES (?, ?, ?, ?)'
  );
  stmt.run(userId, keyPrefix, keyHash, initialCredits);

  return rawKey;
}

export function verifyKey(rawKey) {
  const keyHash = hashKey(rawKey);
  const record = db.prepare('SELECT * FROM api_keys WHERE key_hash = ?').get(keyHash);

  if (!record) return { valid: false, reason: 'Invalid API key' };
  if (record.credits <= 0) return { valid: false, reason: 'Quota exceeded' };

  return { valid: true, id: record.id, userId: record.user_id, credits: record.credits };
}

export function consumeCredit(id) {
  db.prepare('UPDATE api_keys SET credits = credits - 1 WHERE id = ? AND credits > 0').run(id);
  const updated = db.prepare('SELECT credits FROM api_keys WHERE id = ?').get(id);
  return updated ? updated.credits : 0;
}

export function listKeysByUser(userId) {
  return db
    .prepare('SELECT id, key_prefix, credits, created_at FROM api_keys WHERE user_id = ? ORDER BY id DESC')
    .all(userId);
}

export function revokeKey(id, userId) {
  const result = db.prepare('DELETE FROM api_keys WHERE id = ? AND user_id = ?').run(id, userId);
  return result.changes > 0;
}