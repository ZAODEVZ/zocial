// The launch page: the right contract, the right dollar, and shut until the tip splitter was reviewed. Sends nothing.
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { test } from 'node:test';
import { KINDS, print, shut } from '../scripts/launch.mjs';
import { USDC } from '../src/tips.js';
const split = JSON.parse(fs.readFileSync(new URL('../contract/tips/TipSplit.json', import.meta.url)));
test('the tip splitter goes out as built, with real USDC on Base and nothing else', () => {
  assert.equal(KINDS.tips.bytecode, split.bytecode + USDC.slice(2).toLowerCase().padStart(64, '0'));
  assert.equal(USDC, '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913');
  assert.deepEqual([KINDS.posts.key, KINDS.tips.key], ['address', 'tips']);
});
test('no review, or a review of another build, keeps the tips page shut', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zocial-')), 'REVIEWED.md');
  assert.match(shut('tips', f), /review this contract first/);
  fs.writeFileSync(f, 'Looked at ' + print(KINDS.tips.bytecode + '00')); assert.match(shut('tips', f), /another version/);
  fs.writeFileSync(f, 'Looked at ' + print(KINDS.tips.bytecode)); assert.equal(shut('tips', f), '');
  assert.equal(shut('posts', f), '');
});
