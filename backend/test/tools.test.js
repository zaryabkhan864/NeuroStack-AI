import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { findDuplicates, recycleFiles, resolveFolder } from '../src/tools/duplicates.js';

async function setup() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ns-dup-'));
  const a = 'x'.repeat(5000);
  const big = Buffer.alloc(200 * 1024, 7);
  const bigOther = Buffer.from(big); bigOther[150 * 1024] = 9; // same size + same first 64 KB, different content
  await fs.mkdir(path.join(root, 'sub'));
  await fs.writeFile(path.join(root, 'one.txt'), a);
  await fs.writeFile(path.join(root, 'sub', 'one copy.txt'), a);
  await fs.writeFile(path.join(root, 'two.bin'), big);
  await fs.writeFile(path.join(root, 'sub', 'two (1).bin'), big);
  await fs.writeFile(path.join(root, 'sub', 'not-dup.bin'), bigOther);
  await fs.writeFile(path.join(root, 'tiny.txt'), 'hi');
  await fs.writeFile(path.join(root, 'tiny2.txt'), 'hi');
  // make one.txt the oldest so it is kept
  const old = new Date(Date.now() - 86400000);
  await fs.utimes(path.join(root, 'one.txt'), old, old);
  return root;
}

test('finds real duplicates and keeps the oldest copy', async () => {
  const root = await setup();
  const r = await findDuplicates({ folders: [root] });
  assert.equal(r.groups.length, 2);
  assert.equal(r.duplicateCount, 2);
  const txt = r.groups.find((g) => g.keep.endsWith('one.txt'));
  assert.ok(txt, 'oldest copy kept');
  assert.ok(!r.groups.some((g) => [g.keep, ...g.duplicates].some((p) => p.endsWith('not-dup.bin'))), 'same head but different content is not a duplicate');
  assert.ok(!r.groups.some((g) => g.keep.includes('tiny')), 'files under 1 KB ignored');
});

test('refuses system folders', () => {
  assert.throws(() => resolveFolder(process.platform === 'win32' ? 'C:\\Windows' : '/etc'));
});

test('only recycles files from the scan', async () => {
  const root = await setup();
  const r = await findDuplicates({ folders: [root] });
  const allowed = new Set(r.groups.flatMap((g) => g.duplicates));
  const out = await recycleFiles([path.join(root, 'one.txt')], allowed);
  assert.equal(out.recycled, 0);
  assert.equal(out.failed[0].reason, 'Not part of the last scan');
});
