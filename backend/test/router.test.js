import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeOffline } from '../src/agent.js';

test('understands English and Roman Urdu commands', () => {
  assert.equal(routeOffline('Clean my computer').tool, 'speed_up');
  assert.equal(routeOffline('mera laptop slow hai, tez karo').tool, 'speed_up');
  assert.equal(routeOffline('delete temp files').tool, 'scan_junk');
  const d = routeOffline('downloads aur documents me duplicate files dhoondo');
  assert.equal(d.tool, 'find_duplicates');
  assert.deepEqual(d.args.folders, ['downloads', 'documents']);
  assert.deepEqual(routeOffline('find duplicate files in D:\\Photos').args.folders, ['D:\\Photos']);
  assert.equal(routeOffline('hello'), null);
});
