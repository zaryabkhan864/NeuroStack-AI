import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import { chat } from './agent.js';
import { takeAction, addHistory, readHistory } from './lib/actions.js';
import { cleanJunk, emptyRecycleBin, quickBoost } from './tools/junk.js';
import { recycleFiles } from './tools/duplicates.js';
import { systemStatus } from './tools/system.js';

// Also read the .env in the project root (one level above /backend).
dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') });

const app = express();
const PORT = Number(process.env.PORT) || 5050;

// This server can delete files, so it only listens on this computer and
// only accepts requests from the NeuroStack web app.
app.use(cors({ origin: [/^http:\/\/localhost:\d+$/, /^http:\/\/127\.0\.0\.1:\d+$/] }));
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (req, res) => res.json({ ok: true, ai: Boolean(process.env.OPENAI_API_KEY), platform: process.platform }));

app.get('/api/system', async (req, res, next) => {
  try { res.json(await systemStatus()); } catch (e) { next(e); }
});

app.post('/api/chat', async (req, res, next) => {
  try {
    const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    if (!messages.length) return res.status(400).json({ error: 'messages is required' });
    return res.json(await chat(messages));
  } catch (e) { return next(e); }
});

/**
 * The only route that changes files. It runs a scan result the user has
 * reviewed and confirmed in the app.
 */
app.post('/api/actions/:id/confirm', async (req, res, next) => {
  try {
    const action = takeAction(req.params.id);
    if (!action) return res.status(410).json({ error: 'This scan has expired. Please scan again.' });

    if (action.type === 'clean_junk') {
      const chosen = (req.body?.categories || action.data.categories).filter((c) => action.data.categories.includes(c));
      const result = await cleanJunk(chosen);
      result.boost = await quickBoost();
      if (req.body?.emptyRecycleBin) result.recycleBinEmptied = (await emptyRecycleBin()).ok;
      await addHistory({ type: 'clean_junk', freed: result.freed, files: result.deleted });
      return res.json({ type: action.type, result });
    }

    if (action.type === 'recycle_duplicates') {
      const allowed = new Set(action.data.allowed);
      const paths = (req.body?.paths || []).filter((p) => allowed.has(p));
      if (!paths.length) return res.status(400).json({ error: 'No files selected.' });
      const result = await recycleFiles(paths, allowed);
      await addHistory({ type: 'recycle_duplicates', freed: result.freed, files: result.recycled });
      return res.json({ type: action.type, result });
    }

    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) { return next(e); }
});

app.get('/api/history', async (req, res) => res.json(await readHistory()));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  const status = err.status || 500;
  const message = err.code === 'invalid_api_key' || err.status === 401
    ? 'Your OpenAI API key was rejected. Check OPENAI_API_KEY in .env.'
    : err.message || 'Something went wrong';
  res.status(status).json({ error: message });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`NeuroStack API on http://127.0.0.1:${PORT} (AI ${process.env.OPENAI_API_KEY ? 'on' : 'off: keyword mode'})`);
});
