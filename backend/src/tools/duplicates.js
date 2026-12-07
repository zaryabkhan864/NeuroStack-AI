import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { formatBytes, home, isInside, protectedRoots, walk } from '../lib/fsutil.js';

const SKIP_DIRS = new Set(['node_modules', '.git', '$recycle.bin', 'system volume information', 'appdata', '.cache', '.next', '__pycache__']);
const HEAD_BYTES = 64 * 1024;

/** Common folders to search when the user does not name one. */
export function defaultFolders() {
  return ['Downloads', 'Documents', 'Desktop', 'Pictures', 'Videos', 'Music'].map((f) => path.join(home, f));
}

/** Turns "Downloads", "my pictures", "D:\\Photos" into a real, allowed folder path. */
export function resolveFolder(input) {
  if (!input) return null;
  const raw = String(input).trim().replace(/^["']|["']$/g, '');
  const known = { downloads: 'Downloads', documents: 'Documents', desktop: 'Desktop', pictures: 'Pictures', photos: 'Pictures', videos: 'Videos', music: 'Music' };
  const key = raw.toLowerCase().replace(/^my\s+/, '').replace(/\s+folder$/, '');
  const full = known[key] ? path.join(home, known[key]) : path.resolve(raw.replace(/^~/, home));
  if (protectedRoots().some((p) => isInside(p, full))) {
    throw new Error(`For safety, NeuroStack does not touch system folders (${full}).`);
  }
  return full;
}

async function hashFile(file, bytes) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    const stream = createReadStream(file, bytes ? { start: 0, end: bytes - 1 } : undefined);
    stream.on('error', reject);
    stream.on('data', (c) => h.update(c));
    stream.on('end', () => resolve(h.digest('hex')));
  });
}

function groupBy(items, keyFn) {
  const m = new Map();
  for (const it of items) {
    const k = keyFn(it);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(it);
  }
  return [...m.values()].filter((g) => g.length > 1);
}

/**
 * Find files with exactly the same content.
 * 1. group by size, 2. group by hash of the first 64 KB, 3. confirm with a full SHA-256.
 * In every group the oldest copy is kept and the rest are suggested for removal.
 */
export async function findDuplicates({ folders, minSizeKB = 1, onProgress } = {}) {
  const roots = (folders?.length ? folders.map(resolveFolder) : defaultFolders());
  const files = [];
  const scanned = [];
  for (const root of roots) {
    try { await fs.access(root); } catch { continue; }
    scanned.push(root);
    await walk(root, (full, st) => {
      if (st.size >= minSizeKB * 1024) files.push({ path: full, size: st.size, mtime: st.mtimeMs });
    }, { skipDir: (_, name) => SKIP_DIRS.has(name.toLowerCase()) || name.startsWith('.') });
  }
  onProgress?.({ stage: 'listed', files: files.length });

  // Same file reached twice through overlapping folders.
  const unique = [...new Map(files.map((f) => [f.path.toLowerCase(), f])).values()];

  const groups = [];
  for (const sameSize of groupBy(unique, (f) => f.size)) {
    for (const f of sameSize) {
      try { f.head = await hashFile(f.path, Math.min(HEAD_BYTES, f.size)); } catch { f.head = null; }
    }
    for (const sameHead of groupBy(sameSize.filter((f) => f.head), (f) => f.head)) {
      for (const f of sameHead) {
        try { f.hash = f.size <= HEAD_BYTES ? f.head : await hashFile(f.path); } catch { f.hash = null; }
      }
      for (const same of groupBy(sameHead.filter((f) => f.hash), (f) => f.hash)) {
        same.sort((a, b) => a.mtime - b.mtime);
        const [keep, ...extra] = same;
        groups.push({
          id: same[0].hash.slice(0, 12),
          size: keep.size,
          keep: keep.path,
          duplicates: extra.map((d) => d.path),
          wasted: keep.size * extra.length,
        });
      }
    }
  }
  groups.sort((a, b) => b.wasted - a.wasted);
  const wasted = groups.reduce((s, g) => s + g.wasted, 0);
  return {
    folders: scanned,
    filesChecked: unique.length,
    groups: groups.map((g) => ({ ...g, sizeLabel: formatBytes(g.size), wastedLabel: formatBytes(g.wasted) })),
    duplicateCount: groups.reduce((s, g) => s + g.duplicates.length, 0),
    wastedBytes: wasted,
    wasted: formatBytes(wasted),
  };
}

/**
 * Send files to the Recycle Bin (not a permanent delete), so a mistake
 * can be undone. Only paths that the last scan reported are accepted.
 */
export async function recycleFiles(paths, allowed) {
  const { default: trash } = await import('trash');
  const ok = []; const failed = [];
  let bytes = 0;
  for (const p of paths) {
    if (!allowed.has(p)) { failed.push({ path: p, reason: 'Not part of the last scan' }); continue; }
    try {
      const st = await fs.stat(p);
      await trash([p]);
      ok.push(p); bytes += st.size;
    } catch (e) { failed.push({ path: p, reason: e.code === 'ENOENT' ? 'Already gone' : e.message }); }
  }
  return { recycled: ok.length, failed, freedBytes: bytes, freed: formatBytes(bytes) };
}
