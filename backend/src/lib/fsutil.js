import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

export const isWindows = process.platform === 'win32';
export const home = os.homedir();

export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`;
}

export async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

/**
 * Walk a directory and call onFile(fullPath, stat) for every regular file.
 * Never follows symlinks/junctions, skips folders it cannot read, and stops
 * early once `limit` files have been visited.
 */
export async function walk(root, onFile, { skipDir = () => false, limit = 200000, signal } = {}) {
  let count = 0;
  const stack = [root];
  while (stack.length) {
    if (signal?.aborted) break;
    const dir = stack.pop();
    let entries;
    try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        if (!skipDir(full, e.name)) stack.push(full);
      } else if (e.isFile()) {
        let st;
        try { st = await fs.stat(full); } catch { continue; }
        await onFile(full, st);
        count += 1;
        if (count >= limit) return count;
      }
    }
  }
  return count;
}

/** True if `child` is inside (or equal to) `parent`, case-insensitive on Windows. */
export function isInside(parent, child) {
  const norm = (p) => (isWindows ? path.resolve(p).toLowerCase() : path.resolve(p));
  const rel = path.relative(norm(parent), norm(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** Folders we never touch, whatever the user or the AI asks for. */
export function protectedRoots() {
  if (isWindows) {
    const sys = process.env.SystemRoot || 'C:\\Windows';
    return [
      sys,
      process.env.ProgramFiles || 'C:\\Program Files',
      process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
      process.env.ProgramData || 'C:\\ProgramData',
      path.join(home, 'AppData'),
    ];
  }
  return ['/bin', '/boot', '/etc', '/lib', '/lib64', '/proc', '/sbin', '/sys', '/usr', '/var', '/System', '/Library', '/Applications'];
}
