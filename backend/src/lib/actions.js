import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { home } from './fsutil.js';

// Scans create a pending action. Nothing is deleted until the user presses
// "Confirm" in the app, which calls POST /api/actions/:id/confirm.
const pending = new Map();
const TTL = 30 * 60 * 1000;

export function createAction(type, data) {
  const id = crypto.randomUUID();
  pending.set(id, { id, type, data, createdAt: Date.now() });
  for (const [k, v] of pending) if (Date.now() - v.createdAt > TTL) pending.delete(k);
  return id;
}

export function takeAction(id) {
  const a = pending.get(id);
  if (!a || Date.now() - a.createdAt > TTL) return null;
  pending.delete(id);
  return a;
}

const HISTORY = path.join(home, '.neurostack', 'history.json');

export async function readHistory() {
  try { return JSON.parse(await fs.readFile(HISTORY, 'utf8')); } catch { return []; }
}

export async function addHistory(entry) {
  const list = await readHistory();
  list.unshift({ ...entry, at: new Date().toISOString() });
  await fs.mkdir(path.dirname(HISTORY), { recursive: true });
  await fs.writeFile(HISTORY, JSON.stringify(list.slice(0, 100), null, 2));
}
