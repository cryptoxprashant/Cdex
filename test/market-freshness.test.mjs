import test from 'node:test';
import assert from 'node:assert/strict';
import { describeMarketFreshness } from '../frontend/app/shared/market-freshness.mjs';
const now=Date.parse('2026-12-24T12:00:00Z');
test('legacy check timestamp never establishes provider freshness',()=>{
 assert.equal(describeMarketFreshness({market_checked_at:new Date(now).toISOString()},now).state,'unknown');
});
test('missing/failed pool state is never presented as fresh',()=>{
 for(const state of ['missing','incomplete','failed',undefined]) assert.equal(describeMarketFreshness({market_freshness:{state,last_successful_at:new Date(now).toISOString(),stale:false}},now).state,'unknown');
});
test('stale successful snapshot has explicit age and warning',()=>{
 const f=describeMarketFreshness({market_freshness:{state:'success',last_successful_at:'2026-12-24T10:00:00Z',stale:true}},now);
 assert.equal(f.label,'Stale snapshot · 2h');assert.equal(f.state,'stale');
});
test('successful fetch label does not claim live trade or executable price',()=>{
 const f=describeMarketFreshness({market_freshness:{state:'success',last_successful_at:'2026-12-24T11:59:00Z',refresh_target_ms:120000,stale:false}},now);
 assert.equal(f.label,'Fetched 1m ago');assert.match(f.title,/not the last trade/);
});
test('invalid or future timestamps fail closed',()=>{
 for(const value of ['invalid','2026-12-25T00:00:00Z']) assert.equal(describeMarketFreshness({market_freshness:{state:'success',last_successful_at:value,stale:false}},now).state,'unknown');
});

test('cached success ages out locally without another provider response',()=>{
 const pair={market_freshness:{state:'success',last_successful_at:'2026-12-24T12:00:00Z',refresh_target_ms:120000,stale:false}};
 assert.equal(describeMarketFreshness(pair,now+119999).state,'observed');
 assert.equal(describeMarketFreshness(pair,now+120000).state,'stale');
});
test('legacy success without an explicit TTL expires conservatively after one minute',()=>{
 const pair={market_freshness:{state:'success',last_successful_at:'2026-12-24T12:00:00Z',stale:false}};
 assert.equal(describeMarketFreshness(pair,now+60000).state,'stale');
});
