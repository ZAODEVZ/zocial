import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { find, listOf, onHypersnap } from '../src/apps.js';
import { route } from '../src/text.js';
const kept = JSON.parse(fs.readFileSync(new URL('../public/apps.json', import.meta.url), 'utf8')), all = listOf(kept);
test('the list we show is whole: every app, a real link, a logo that is here, and no long dash', () => {
  assert.equal(all.length, kept.length); assert.ok(all.length >= 21); for (const id of ['tabbycats', 'renegade', 'snapdiff', 'farcaster']) assert.ok(all.some((a) => a.id === id), id);
  for (const a of all) { assert.ok(a.about && a.good && a.likes.length && a.weighs.length, a.name); if (a.pic) assert.ok(fs.existsSync(new URL('../public/' + a.pic, import.meta.url)), a.pic); }
  assert.ok(!/\u2014/.test(JSON.stringify(all)));
});
test('takes nothing strange from the list', () => {
  const ok = { id: 'x', name: 'X', url: 'https://x.example/', summary: 'About', pros: ['a'], cons: [], category: 'tools' };
  assert.deepEqual(listOf([null, ok, ok, { ...ok, id: '../y' }, { ...ok, id: 'j', url: 'javascript:alert(1)' }, { ...ok, id: 'h', url: 'http://x.example' }, { ...ok, id: 'n', name: '' }]).map((a) => a.id), ['x']);
  const [a] = listOf([{ ...ok, url: '/zao/', source: 'README.md', pic: '../../x.png', category: 'odd' }]); assert.equal(a.url, 'https://castcaster.com/zao/'); assert.equal(a.source, ''); assert.equal(a.pic, undefined); assert.equal(a.kind, 'social'); assert.deepEqual(listOf({}), []);
});
test('finds by every word typed, by kind, and by what was saved', () => {
  assert.deepEqual(find(all, { words: 'iphone' }).map((a) => a.id), ['terminus']); assert.ok(find(all, { words: 'AUDIO  listen' }).some((a) => a.id === 'juke')); assert.equal(find(all, { words: 'zzzz' }).length, 0);
  assert.ok(find(all, { kind: 'tools' }).every((a) => a.kind === 'tools')); assert.deepEqual(find(all, { kind: 'saved', saved: (id) => id === 'juke' }).map((a) => a.id), ['juke']); const h = find(all, { kind: 'hypersnap' }); assert.ok(h.length > 5 && h.length < all.length && h.every(onHypersnap));
});
test('addresses of the new pages', () => {
  assert.deepEqual(route('#/far'), { page: 'far' }); assert.deepEqual(route('#/far/music'), { page: 'far', channel: 'music' }); assert.equal(route('#/fcast/902:0x' + 'a'.repeat(40)).page, 'fcast'); assert.equal(route('#/farwrite').page, 'farwrite');
  assert.deepEqual(route('#/apps/juke'), { page: 'app', app: 'juke' }); assert.deepEqual(route('#/apps/vs/juke+quorum'), { page: 'appsvs', apps: ['juke', 'quorum'] });
  for (const no of ['#/apps/vs/juke', '#/apps/a+b', '#/apps/vs/a+b+c+d', '#/apps/<b>']) assert.equal(route(no).page, 'latest', no);
});
