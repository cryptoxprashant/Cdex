import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { savePool, savePoolBatch } from '../src/scanner.js';

// Disposable in-memory PostgreSQL instance only. Never imports app startup,
// reads DATABASE_URL, initializes production schema, or calls a real provider.
test('actual upsert SQL preserves change time and incomplete resources do not touch rows', async () => {
  const db = new PGlite();
  try {
    const source = await readFile(new URL('../src/db.js', import.meta.url), 'utf8');
    const fixture = source.match(/CREATE TABLE IF NOT EXISTS pairs \([\s\S]*?\n    \);/)[0];
    await db.exec(fixture);
    const pool = { attributes: { address: 'ExactPool', base_token_price_usd: '1', reserve_in_usd: '100', volume_usd: { h24: '1' } } };
    assert.deepEqual(await savePool({ id: 'solana' }, pool, [], db), { saved: true, changed: true });
    let before = (await db.query('SELECT * FROM pairs')).rows[0];
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.deepEqual(await savePool({ id: 'solana' }, pool, [], db), { saved: true, changed: false });
    let after = (await db.query('SELECT * FROM pairs')).rows[0];
    assert.equal(String(before.last_updated), String(after.last_updated));
    assert.equal(String(after.market_checked_at), String(before.market_checked_at), 'unchanged fetch does not rewrite stored timestamps');
    before = after;
    const invalid = { attributes: { ...pool.attributes, reserve_in_usd: null } };
    assert.deepEqual(await savePool({ id: 'solana' }, invalid, [], db), { saved: false, changed: false });
    after = (await db.query('SELECT * FROM pairs')).rows[0];
    assert.equal(String(after.market_checked_at), String(before.market_checked_at));
    assert.equal(after.liquidity_usd, before.liquidity_usd);
    await new Promise(resolve => setTimeout(resolve, 5));
    const changed = { attributes: { ...pool.attributes, reserve_in_usd: '0', volume_usd: { h24: '0' } } };
    assert.deepEqual(await savePool({ id: 'solana' }, changed, [], db), { saved: true, changed: true });
    after = (await db.query('SELECT * FROM pairs')).rows[0];
    assert.equal(Number(after.liquidity_usd), 0);
    assert.equal(Number(after.volume_24h_usd), 0);
    assert.ok(new Date(after.last_updated) > new Date(before.last_updated));
    let statements = 0;
    const counted = { query: async (...args) => { statements++; return db.query(...args); } };
    const batch = ['B', 'C', 'B'].map(address => ({ attributes: { ...pool.attributes, address } }));
    assert.deepEqual(await savePoolBatch({ id: 'solana' }, batch, [], counted), { saved: 2, changed: 2 });
    assert.equal(statements, 1, 'duplicate batch resources issue one atomic statement');
    assert.equal((await db.query('SELECT pair_address FROM pairs')).rows.length, 3);
    await db.exec('BEGIN');
    try {
      assert.deepEqual(await savePool({ id: 'solana' }, pool, [], db), { saved: true, changed: true });
      assert.deepEqual(await savePool({ id: 'solana' }, pool, [], db), { saved: true, changed: false }, 'same PostgreSQL NOW value does not falsely report a change');
    } finally { await db.exec('ROLLBACK'); }
  } finally { await db.close(); }
});
