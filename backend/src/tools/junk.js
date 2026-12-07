import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { exists, formatBytes, home, isWindows, walk } from '../lib/fsutil.js';

const run = promisify(exec);

// Files touched in the last hour are probably still in use by a running app.
const MIN_AGE_MS = 60 * 60 * 1000;

function localAppData() {
  return process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
}

/** Every junk location NeuroStack knows about, for the current OS. */
export function junkLocations() {
  if (isWindows) {
    const la = localAppData();
    const sysRoot = process.env.SystemRoot || 'C:\\Windows';
    const browserCaches = [];
    const browsers = {
      'Google Chrome': path.join(la, 'Google', 'Chrome', 'User Data'),
      'Microsoft Edge': path.join(la, 'Microsoft', 'Edge', 'User Data'),
      Brave: path.join(la, 'BraveSoftware', 'Brave-Browser', 'User Data'),
    };
    for (const [name, base] of Object.entries(browsers)) {
      browserCaches.push({ id: `cache-${name}`, label: `${name} cache`, base, browser: true });
    }
    return [
      { id: 'user-temp', label: 'Your temporary files', paths: [os.tmpdir()] },
      { id: 'windows-temp', label: 'Windows temporary files', paths: [path.join(sysRoot, 'Temp')] },
      { id: 'crash-dumps', label: 'Crash dumps', paths: [path.join(la, 'CrashDumps')] },
      { id: 'error-reports', label: 'Windows error reports', paths: [path.join(la, 'Microsoft', 'Windows', 'WER')] },
      { id: 'thumbnails', label: 'Old thumbnail cache', paths: [path.join(la, 'Microsoft', 'Windows', 'Explorer')], match: /^thumbcache_.*\.db$/i },
      { id: 'inet-cache', label: 'Internet Explorer / Edge legacy cache', paths: [path.join(la, 'Microsoft', 'Windows', 'INetCache')] },
      { id: 'update-cache', label: 'Windows Update downloads (needs admin)', paths: [path.join(sysRoot, 'SoftwareDistribution', 'Download')] },
      ...browserCaches,
    ];
  }
  // macOS / Linux: lets you try the app on other machines too.
  const caches = process.platform === 'darwin' ? path.join(home, 'Library', 'Caches') : path.join(home, '.cache');
  return [
    { id: 'user-temp', label: 'Temporary files', paths: [os.tmpdir()] },
    { id: 'user-cache', label: 'App caches', paths: [caches] },
  ];
}

/** Chrome-style browsers keep one cache per profile ("Default", "Profile 1" …). */
async function browserCacheDirs(base) {
  const out = [];
  let profiles = [];
  try { profiles = await fs.readdir(base, { withFileTypes: true }); } catch { return out; }
  for (const p of profiles) {
    if (!p.isDirectory()) continue;
    if (p.name !== 'Default' && !/^Profile \d+$/.test(p.name)) continue;
    for (const sub of ['Cache', 'Code Cache', 'GPUCache', path.join('Service Worker', 'CacheStorage')]) {
      out.push(path.join(base, p.name, sub));
    }
  }
  return out;
}

async function resolvePaths(loc) {
  if (loc.browser) return browserCacheDirs(loc.base);
  const out = [];
  for (const p of loc.paths) if (await exists(p)) out.push(p);
  return out;
}

/**
 * Look through every junk location and report how much can be freed.
 * Nothing is deleted here.
 */
export async function scanJunk() {
  const now = Date.now();
  const categories = [];
  for (const loc of junkLocations()) {
    const dirs = await resolvePaths(loc);
    let bytes = 0;
    let files = 0;
    for (const dir of dirs) {
      await walk(dir, (full, st) => {
        if (loc.match && !loc.match.test(path.basename(full))) return;
        if (now - st.mtimeMs < MIN_AGE_MS) return;
        bytes += st.size;
        files += 1;
      }, { limit: 100000 });
    }
    if (files > 0) categories.push({ id: loc.id, label: loc.label, files, bytes, size: formatBytes(bytes) });
  }
  categories.sort((a, b) => b.bytes - a.bytes);
  const totalBytes = categories.reduce((s, c) => s + c.bytes, 0);
  return { categories, totalBytes, total: formatBytes(totalBytes), totalFiles: categories.reduce((s, c) => s + c.files, 0) };
}

/**
 * Delete junk in the chosen categories. Files in use are skipped quietly,
 * which is normal on Windows. Empty folders left behind are removed too.
 */
export async function cleanJunk(categoryIds) {
  const now = Date.now();
  const chosen = junkLocations().filter((l) => !categoryIds?.length || categoryIds.includes(l.id));
  const result = { freedBytes: 0, deleted: 0, skipped: 0, byCategory: [] };

  for (const loc of chosen) {
    const dirs = await resolvePaths(loc);
    let freed = 0; let deleted = 0; let skipped = 0;
    for (const dir of dirs) {
      const seenDirs = new Set();
      await walk(dir, async (full, st) => {
        if (loc.match && !loc.match.test(path.basename(full))) return;
        if (now - st.mtimeMs < MIN_AGE_MS) { skipped += 1; return; }
        try {
          await fs.unlink(full);
          freed += st.size; deleted += 1;
          seenDirs.add(path.dirname(full));
        } catch { skipped += 1; }
      });
      // Remove folders that are now empty (deepest first), but never the root itself.
      const sorted = [...seenDirs].sort((a, b) => b.length - a.length);
      for (const d of sorted) {
        if (d === dir) continue;
        try { await fs.rmdir(d); } catch { /* not empty or in use */ }
      }
    }
    if (deleted || skipped) result.byCategory.push({ id: loc.id, label: loc.label, freed: formatBytes(freed), deleted, skipped });
    result.freedBytes += freed; result.deleted += deleted; result.skipped += skipped;
  }
  result.freed = formatBytes(result.freedBytes);
  return result;
}

/** Extra quick win that is safe to run without admin rights. */
export async function quickBoost() {
  const steps = [];
  if (isWindows) {
    try { await run('ipconfig /flushdns'); steps.push({ step: 'Flushed the DNS cache', ok: true }); }
    catch { steps.push({ step: 'Flush DNS cache', ok: false }); }
  }
  return steps;
}

/** Only runs when the user ticks "Empty Recycle Bin" on the confirm card. */
export async function emptyRecycleBin() {
  if (!isWindows) return { ok: false };
  try {
    await run('powershell -NoProfile -Command "Clear-RecycleBin -Force -ErrorAction SilentlyContinue"');
    return { ok: true };
  } catch { return { ok: false }; }
}

export async function recycleBinSize() {
  if (!isWindows) return null;
  try {
    const { stdout } = await run('powershell -NoProfile -Command "(New-Object -ComObject Shell.Application).NameSpace(10).Items() | Measure-Object -Property Size -Sum | Select-Object -ExpandProperty Sum"');
    const bytes = Number(stdout.trim()) || 0;
    return { bytes, size: formatBytes(bytes) };
  } catch { return null; }
}
