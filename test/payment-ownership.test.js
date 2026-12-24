import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID, randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { readFile } from 'node:fs/promises';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import express from 'express';

// Never accept DATABASE_URL, external provider URLs, keys or an existing DB.
// Actual multi-session PostgreSQL, private temporary directory and loopback only.
assert.ok(!process.env.DATABASE_URL, 'Refusing payment DB fixtures when DATABASE_URL is set');
const { submitCommunityPayment } = await import('../src/community-payment.js');
const { verifyCommerceInvoice } = await import('../src/commerce-payment.js');
const { processInvoice } = await import('../src/payment-monitor.js');
const { registerAdminPaymentRoutes } = await import('../src/admin-payments.js');
const { beginPaymentTransaction, claimPaymentTransaction, recordVerifiedPayment, paymentTransactionId } = await import('../src/payment-ownership.js');
const { PAYMENT_CHAINS } = await import('../src/payment-config.js');
const { findEvmUsdtTransfer, findSolanaUsdtTransfer } = await import('../src/payments.js');
const { Interface } = await import('ethers');
const { registerCommerceRoutes, activateOrderPlacements, verifyEvm } = await import('../src/commerce.js');
let cluster, database, localPort, logs = [], server;
const clientSockets = new Set();
function trackSockets(pool) {
  pool.on('connect', client => {
    clientSockets.add(client);
    client.once('end', () => clientSockets.delete(client));
  });
  return pool;
}
const hash = digit => '0x' + digit.repeat(64);
const wallet = '0x0000000000000000000000000000000000000001';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function port() {
  const s = createServer(); await new Promise(resolve => s.listen(0, '127.0.0.1', resolve));
  const value = s.address().port; await new Promise(resolve => s.close(resolve)); return value;
}
before(async () => {
  localPort = await port();
  const password = randomBytes(24).toString('hex');
  cluster = new EmbeddedPostgres({ databaseDir: await mkdtemp(join(tmpdir(), 'cdex-payment-tests-')),
    port: localPort, user: 'postgres', password, persistent: false,
    autoRehydrateSymlinks: true, createPostgresUser: false,
    postgresFlags: ['-h', '127.0.0.1', '-c', 'fsync=off'], initdbFlags: ['--locale=C'],
    onLog: message => logs.push(String(message)), onError: message => logs.push(String(message)) });
  await cluster.initialise(); await cluster.start();
  // getPgClient supplies ONLY the disposable generated cluster configuration.
  const probe = cluster.getPgClient('postgres', '127.0.0.1');
  database = trackSockets(new pg.Pool({ ...probe.connectionParameters, password, host: '127.0.0.1', port: localPort,
    max: 12, connectionTimeoutMillis: 5000, statement_timeout: 10000 }));
  const schema = await readFile(new URL('../src/db.js', import.meta.url), 'utf8');
  for (const name of ['payment_invoices', 'payment_events', 'community_memberships']) {
    const sql = schema.match(new RegExp('CREATE TABLE IF NOT EXISTS '+name+' \\([\\s\\S]*?\\n    \\);'));
    assert.ok(sql, name); await database.query(sql[0]);
  }
  await database.query(`ALTER TABLE payment_invoices ADD COLUMN commerce_order_id UUID;
    ALTER TABLE payment_invoices ADD COLUMN token_chain TEXT;
    ALTER TABLE payment_invoices ADD COLUMN token_address TEXT;
    ALTER TABLE community_memberships ADD COLUMN token_chain TEXT;
    ALTER TABLE community_memberships ADD COLUMN token_address TEXT;
    ALTER TABLE community_memberships ADD COLUMN review_status TEXT DEFAULT 'pending';
    ALTER TABLE community_memberships ADD COLUMN reviewed_at TIMESTAMPTZ;
    ALTER TABLE community_memberships ADD COLUMN reviewed_by TEXT;
    ALTER TABLE community_memberships ADD COLUMN review_note TEXT;
    CREATE TABLE commerce_orders(id UUID PRIMARY KEY,wallet_address TEXT,wallet_chain TEXT,
      details JSONB DEFAULT '{}'::jsonb, authorization_verified BOOLEAN DEFAULT FALSE,
      product_code TEXT,payment_status TEXT DEFAULT 'unpaid', review_status TEXT DEFAULT 'pending',
      paid_at TIMESTAMPTZ, updated_at TIMESTAMPTZ, review_note TEXT, reviewed_by TEXT, reviewed_at TIMESTAMPTZ);
    CREATE TABLE moderation_events(id BIGSERIAL PRIMARY KEY,actor TEXT,action TEXT,target_type TEXT,target_key TEXT,note TEXT);`);
}, { timeout: 60000 });
beforeEach(async () => {
  await database.query('TRUNCATE payment_events,payment_invoices,commerce_orders,community_memberships,moderation_events CASCADE');
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await database?.end();
  // pg.Pool.end may resolve before each socket emits end; do not kill a server
  // beneath still-closing clients and misreport teardown errors as payment bugs.
  for (let i=0; i<200 && clientSockets.size; i++) await delay(10);
  assert.equal(clientSockets.size, 0, 'all disposable client sessions must close');
  if (cluster) await cluster.stop();
});
async function invoice({ purpose='commerce_order', chain='ethereum', txHash=null, expired=false, status='pending', orderId }={}) {
  const id = randomUUID(), cfg = PAYMENT_CHAINS[chain];
  if (purpose === 'commerce_order') {
    orderId ||= randomUUID();
    await database.query('INSERT INTO commerce_orders(id,wallet_address,wallet_chain,product_code) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [orderId,wallet,chain,'banner_standard_1d']);
  }
  await database.query(`INSERT INTO payment_invoices
    (id,purpose,wallet_address,chain,token_contract,receiver_address,amount_atomic,amount_display,token_symbol,status,tx_hash,expires_at,commerce_order_id,token_chain,token_address)
    VALUES($1,$2,$3,$4,$5,$6,$7,200,$8,$9,$10,NOW()+$11::interval,$12,'solana','FixtureMint')`,
    [id,purpose,wallet,chain,cfg.token||cfg.mint,cfg.receiver,String(200n*10n**BigInt(cfg.decimals)),cfg.symbol,status,txHash,expired?'-1 minute':'30 minutes',orderId||null]);
  return (await database.query('SELECT * FROM payment_invoices WHERE id=$1',[id])).rows[0];
}
const event = (row,index=0) => ({eventIndex:index,amountAtomic:String(row.amount_atomic)});
const manual = (row,txHash,verify=async i=>event(i)) => verifyCommerceInvoice({ database,
  orderId:row.commerce_order_id,wallet:row.wallet_address,chain:row.chain,txHash,verify,assertEnabled:()=>{} });
const auto = (row,txHash,verify=async (c,h,i)=>event(i), options={}) => processInvoice(row,[txHash],{database,verify,...options});
async function state() {
  const result=await database.query(`SELECT
    (SELECT COUNT(*)::int FROM payment_events) AS events,
    (SELECT COUNT(*)::int FROM payment_invoices WHERE status='paid') AS invoices,
    (SELECT COUNT(*)::int FROM commerce_orders WHERE payment_status='paid') AS orders,
    (SELECT COUNT(*)::int FROM community_memberships) AS memberships,
    (SELECT COUNT(*)::int FROM community_memberships WHERE review_status='approved') AS approved`);
  return result.rows[0];
}
function gate() { let enter,release; return { entered:new Promise(r=>enter=r), wait:new Promise(r=>release=r),enter:()=>enter(),release:()=>release() }; }
async function waitForDatabaseLock() {
  for(let i=0;i<100;i++) {
    const r=await database.query("SELECT COUNT(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'");
    if(r.rows[0].n>0)return; await delay(10);
  }
  assert.fail('Second PostgreSQL connection did not block on the expected lock');
}

test('same invoice/transaction is idempotent; incorrect replay never calls provider or changes status',async()=>{
 const row=await invoice();let verified=0;const verify=async i=>{verified++;return event(i)};
 assert.equal((await manual(row,hash('a'),verify)).alreadyPaid,false);
 assert.equal((await manual(row,hash('A'),verify)).alreadyPaid,true);
 await assert.rejects(manual(row,hash('b'),verify),/different transaction/);
 assert.equal(verified,1);assert.deepEqual(await state(),{events:1,invoices:1,orders:1,memberships:0,approved:0});
});
test('two simultaneous manual requests on one invoice block in PostgreSQL and credit once',async()=>{
 const row=await invoice(),g=gate();let verified=0;
 const first=manual(row,hash('a'),async i=>{verified++;g.enter();await g.wait;return event(i)});
 await g.entered;const second=manual(row,hash('A'),async i=>{verified++;return event(i)});
 await waitForDatabaseLock();g.release();
 const results=await Promise.all([first,second]);assert.equal(results.filter(r=>!r.alreadyPaid).length,1);assert.equal(verified,1);assert.equal((await state()).events,1);
});
test('two different invoices concurrently claim the same transaction: one wins even with different event indexes',async()=>{
 const a=await invoice(),b=await invoice(),g=gate();
 const first=manual(a,hash('c'),async i=>{g.enter();await g.wait;return event(i,0)});
 await g.entered;const second=manual(b,hash('C'),async i=>event(i,9));
 await waitForDatabaseLock();g.release();await first;
 await assert.rejects(second,/already belongs/);assert.equal((await state()).invoices,1);assert.equal((await state()).events,1);
});
test('manual commerce racing automatic monitor on another invoice shares transaction-level ownership',async()=>{
 const a=await invoice(),b=await invoice(),g=gate();
 const first=manual(a,hash('d'),async i=>{g.enter();await g.wait;return event(i)});await g.entered;
 const second=auto(b,hash('D'),async(c,h,i)=>event(i,4));await waitForDatabaseLock();g.release();
 await first;assert.equal(await second,false);assert.equal((await state()).orders,1);assert.equal((await state()).events,1);
});
test('automatic winner prevents later manual credit even if verifier selects another transfer in the transaction',async()=>{
 const a=await invoice(),b=await invoice();assert.equal(await auto(a,hash('e')),true);
 await assert.rejects(manual(b,hash('E'),async i=>event(i,3)),/already belongs/);assert.equal((await state()).orders,1);
});
test('manual and monitor racing SAME invoice are idempotent',async()=>{
 const row=await invoice(),g=gate();
 const first=manual(row,hash('f'),async i=>{g.enter();await g.wait;return event(i)});await g.entered;
 const second=auto(row,hash('f'));await waitForDatabaseLock();g.release();await first;
 assert.equal(await second,true);assert.equal((await state()).events,1);assert.equal((await state()).orders,1);
});
test('monitor retries after temporary verification failure and with a fresh worker pool do not recredit membership',async()=>{
 const row=await invoice({purpose:'community_membership'});
 assert.equal(await auto(row,hash('1'),async()=>{throw Error('RPC temporarily unavailable')}),false);
 assert.equal((await state()).events,0);
 assert.equal(await auto(row,hash('1')),true);
 const expiry=(await database.query('SELECT expires_at FROM community_memberships')).rows[0].expires_at;
 const freshWorker = trackSockets(new pg.Pool({ host:'127.0.0.1',port:localPort,user:'postgres',password:database.options.password,database:'postgres' }));
 try { for(let i=0;i<3;i++)assert.equal(await auto({...row},hash('1'),undefined,{database:freshWorker}),true); }
 finally { await freshWorker.end(); }
 assert.deepEqual(await state(),{events:1,invoices:1,orders:0,memberships:1,approved:0});
 assert.equal(String((await database.query('SELECT expires_at FROM community_memberships')).rows[0].expires_at),String(expiry));
});
test('two membership invoices cannot extend/activate twice from one transaction',async()=>{
 const a=await invoice({purpose:'community_membership'}),b=await invoice({purpose:'community_membership'});
 const results=await Promise.all([auto(a,hash('2')),auto(b,hash('2'))]);
 assert.equal(results.filter(Boolean).length,1);assert.equal((await state()).memberships,1);assert.equal((await state()).invoices,1);assert.equal((await state()).approved,0);
});
test('legacy paid manual invoice without payment_events still blocks monitor reuse',async()=>{
 const a=await invoice({status:'paid',txHash:hash('A')}),b=await invoice();
 assert.equal(await auto(b,hash('a')),false);assert.equal((await state()).events,0);assert.equal((await state()).invoices,1);
 assert.equal((await database.query('SELECT tx_hash FROM payment_invoices WHERE id=$1',[a.id])).rows[0].tx_hash,hash('A'));
});
test('legacy ledger-only assignment blocks another invoice and historical event casing is preserved',async()=>{
 const a=await invoice(),b=await invoice();const client=await database.connect();
 try{await beginPaymentTransaction(client);await claimPaymentTransaction(client,a,hash('a'));await recordVerifiedPayment(client,a,hash('A'),event(a));await client.query('COMMIT');}finally{client.release();}
 await assert.rejects(manual(b,hash('a')),/already belongs/);assert.equal((await state()).events,1);
});
test('expired unsubmitted manual and automatic invoices never credit',async()=>{
 const a=await invoice({expired:true}),b=await invoice({expired:true,purpose:'community_membership'});
 await assert.rejects(manual(a,hash('3')),/Active payment invoice/);
 assert.equal(await auto(b,hash('3')),false);assert.equal((await state()).events,0);assert.equal((await state()).memberships,0);
});
test('existing submitted-transaction commerce expiry retry rule is preserved',async()=>{
 const row=await invoice({expired:true,txHash:hash('4')});
 await manual(row,hash('4'));assert.equal((await state()).orders,1);
});
test('record/status/order writes roll back atomically if a later statement fails',async()=>{
 const row=await invoice();
 await database.query(`CREATE FUNCTION fixture_fail_order() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture write failure'; END $$;
 CREATE TRIGGER fixture_fail BEFORE UPDATE ON commerce_orders FOR EACH ROW EXECUTE FUNCTION fixture_fail_order();`);
 try{await assert.rejects(manual(row,hash('5')),/fixture write failure/);assert.equal((await state()).events,0);assert.equal((await state()).invoices,0);}finally{
 await database.query('DROP TRIGGER fixture_fail ON commerce_orders; DROP FUNCTION fixture_fail_order()');}
 await manual(row,hash('5'));assert.equal((await state()).events,1);
});
test('membership activation write failure rolls back event and pending membership; retry succeeds',async()=>{
 const row=await invoice({purpose:'community_membership'});
 assert.equal(await auto(row,hash('6'),undefined,{activate:async(client)=>{await client.query("INSERT INTO community_memberships(wallet_address,chain,payment_status,expires_at) VALUES('fixture','ethereum','paid',NOW())");throw Error('fixture failed');}}),false);
 assert.equal((await state()).memberships,0);assert.equal((await state()).events,0);
 assert.equal(await auto(row,hash('6')),true);assert.equal((await state()).memberships,1);
});
test('monitor does not overwrite a submitted hash with an unrelated candidate',async()=>{
 const row=await invoice({txHash:hash('7')});let calls=0;
 assert.equal(await auto(row,hash('8'),async()=>{calls++;return event(row)}),false);assert.equal(calls,0);assert.equal((await state()).events,0);
});
test('wrong wallet cannot claim another customer order even with a valid mocked transfer',async()=>{
 const row=await invoice();await assert.rejects(verifyCommerceInvoice({database,orderId:row.commerce_order_id,wallet:'unauthorized',chain:row.chain,txHash:hash('9'),verify:async()=>event(row),assertEnabled:()=>{}}),/Active payment invoice/);assert.equal((await state()).events,0);
});
test('checkout-disabled rejection occurs before verification or crediting',async()=>{
 const row=await invoice();await assert.rejects(verifyCommerceInvoice({database,orderId:row.commerce_order_id,wallet:row.wallet_address,chain:row.chain,txHash:hash('9'),verify:()=>assert.fail('no provider call'),assertEnabled:()=>{throw Error('checkout disabled')}}),/checkout disabled/);assert.equal((await state()).events,0);
});
test('canonical identity folds hex only, native signatures differing by case remain distinct',async()=>{
 assert.equal(paymentTransactionId('ethereum',hash('A')),hash('a'));assert.notEqual(paymentTransactionId('solana','Abc'),paymentTransactionId('solana','abc'));
 const a=await invoice({chain:'solana'}),b=await invoice({chain:'solana'});
 await Promise.all([manual(a,'A'.repeat(87)),manual(b,'a'.repeat(87))]);assert.equal((await state()).orders,2);
});
test('historical Polygon literal remains compatible on real manual settlement path',async()=>{
 const row=await invoice({chain:'polygon'});await database.query('UPDATE payment_invoices SET token_contract=$2 WHERE id=$1',[row.id,'0xc2132D05D31c914a87C6611C10748AEb04B58E8F']);
 const cfg=PAYMENT_CHAINS.polygon,iface=new Interface(['event Transfer(address indexed from,address indexed to,uint256 value)']);
 await manual(row,hash('a'),i=>verifyEvm('polygon',hash('a'),i,{createProvider:()=>({
   getNetwork:async()=>({chainId:137n}),
   getTransactionReceipt:async()=>({status:1,blockNumber:1,logs:[{address:cfg.token,...iface.encodeEventLog(iface.getEvent('Transfer'),[i.wallet_address,cfg.receiver,BigInt(i.amount_atomic)])}]}),
   getBlockNumber:async()=>200,
   getTransaction:async()=>({from:i.wallet_address}),
   getBlock:async()=>({timestamp:Math.floor(new Date(i.created_at).getTime()/1000)})
 })}));assert.equal((await state()).orders,1);
});
test('actual EVM matcher enforces +/-0.05: failures produce no event, then valid retry settles',async()=>{
 const row=await invoice(),iface=new Interface(['event Transfer(address indexed from,address indexed to,uint256 value)']);
 const verifyDelta=delta=>async i=>{
  const amount=BigInt(i.amount_atomic)+delta;
  const log={address:i.token_contract,...iface.encodeEventLog(iface.getEvent('Transfer'),[i.wallet_address,i.receiver_address,amount])};
  const match=findEvmUsdtTransfer([log],i,i.token_contract,i.receiver_address,50000n);
  if(!match)throw Error('unmatched payment amount');return match;
 };
 for(const delta of [-50001n,50001n])await assert.rejects(manual(row,hash('b'),verifyDelta(delta)),/unmatched/);
 assert.equal((await state()).events,0);await manual(row,hash('b'),verifyDelta(50000n));assert.equal((await state()).events,1);
});
test('admin verification shares ownership with manual/monitor, preserves auth and approval separation',async()=>{
 const a=await invoice({txHash:hash('c')}),b=await invoice();
 const original=process.env.CDEX_ADMIN_TOKEN;const adminToken=randomBytes(24).toString('hex');process.env.CDEX_ADMIN_TOKEN=adminToken;
 const app=express();app.use(express.json());registerAdminPaymentRoutes(app,{database,verify:async(c,h,i)=>event(i,2)});
 server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
 const url=`http://127.0.0.1:${server.address().port}/api/admin/payments/${a.id}/review`;
 try{
  assert.equal((await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({status:'approved'})})).status,401);
  assert.equal((await state()).events,0);
  const response=await fetch(url,{method:'POST',headers:{authorization:'Bearer '+adminToken,'content-type':'application/json'},body:JSON.stringify({status:'approved'})});
  assert.equal(response.status,200);await response.json();
  await assert.rejects(manual(b,hash('C')),/already belongs/);assert.equal(await auto(b,hash('c')),false);
  assert.equal((await database.query('SELECT review_status FROM commerce_orders WHERE id=$1',[a.commerce_order_id])).rows[0].review_status,'pending');
  const replay=await fetch(url,{method:'POST',headers:{authorization:'Bearer '+adminToken,'content-type':'application/json'},body:JSON.stringify({status:'approved'})});
  assert.equal(replay.status,409);assert.equal((await state()).events,1);
 }finally{await new Promise(resolve=>server.close(resolve));server=null;if(original===undefined)delete process.env.CDEX_ADMIN_TOKEN;else process.env.CDEX_ADMIN_TOKEN=original;}
});

test('verified community submissions race across invoices and cannot reserve the same transaction twice',async()=>{
 const a=await invoice({purpose:'community_membership'}),b=await invoice({purpose:'community_membership'});
 const submit=row=>submitCommunityPayment({database,invoiceId:row.id,wallet:row.wallet_address,chain:row.chain,txHash:hash('d'),verify:async(c,h,i)=>event(i)});
 const outcomes=await Promise.allSettled([submit(a),submit(b)]);
 assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);
 const owner=outcomes[0].status==='fulfilled'?a:b;
 assert.equal((await submit(owner)).status,'submitted_for_review');
 assert.equal((await state()).invoices,0);assert.equal((await state()).memberships,0);
 const commerce=await invoice();await assert.rejects(manual(commerce,hash('d')),/already belongs/);
 assert.equal(await auto(owner,hash('d')),true);
 assert.equal((await submit(owner)).status,'paid');assert.equal((await state()).memberships,1);
});
test('community submit rechecks the fresh locked row and cannot replace a monitored payment',async()=>{
 const row=await invoice({purpose:'community_membership'});
 assert.equal(await auto(row,hash('e')),true);
 await assert.rejects(submitCommunityPayment({database,invoiceId:row.id,wallet:row.wallet_address,chain:row.chain,txHash:hash('f')}),/different transaction/);
 assert.equal((await state()).events,1);assert.equal((await state()).memberships,1);
});
test('lost response after successful commit is safe to retry without a second verification or credit',async()=>{
 const row=await invoice();let failOnce=true,verified=0;
 const uncertain={connect:async()=>{
   const client=await database.connect();return {release:()=>client.release(),query:async(...args)=>{
     const result=await client.query(...args);
     if(args[0]==='COMMIT'&&failOnce){failOnce=false;throw Error('fixture response lost after commit');}
     return result;
   }};
 }};
 await assert.rejects(verifyCommerceInvoice({database:uncertain,orderId:row.commerce_order_id,wallet:row.wallet_address,chain:row.chain,txHash:hash('a'),verify:async i=>{verified++;return event(i)},assertEnabled:()=>{}}),/response lost/);
 assert.equal((await manual(row,hash('a'),()=>assert.fail('must not reverify paid invoice'))).alreadyPaid,true);
 assert.equal(verified,1);assert.equal((await state()).orders,1);assert.equal((await state()).events,1);
});
test('two different payments racing to the same invoice cannot change its chosen transaction',async()=>{
 const row=await invoice();
 const outcomes=await Promise.allSettled([manual(row,hash('a')),manual(row,hash('b'))]);
 assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);assert.equal((await state()).events,1);
});

test('actual Solana matcher rejects amounts outside tolerance before any ownership event commits',async()=>{
 const row=await invoice({chain:'solana'}),cfg=PAYMENT_CHAINS.solana;
 const verifyDelta=delta=>async i=>{
   const tx={transaction:{message:{accountKeys:[i.wallet_address,'SourceAccount','DestinationAccount'],instructions:[{programId:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',parsed:{type:'transfer',info:{source:'SourceAccount',destination:'DestinationAccount',authority:i.wallet_address,amount:String(BigInt(i.amount_atomic)+delta)}}}]}},meta:{preTokenBalances:[{accountIndex:1,mint:cfg.mint,owner:i.wallet_address}],postTokenBalances:[{accountIndex:2,mint:cfg.mint,owner:cfg.receiver}],innerInstructions:[]}};
   const match=findSolanaUsdtTransfer(tx,i,50000n);
   if(!match)throw Error('unmatched Solana amount');return match;
 };
 for(const delta of [-50001n,50001n])await assert.rejects(manual(row,'S'.repeat(87),verifyDelta(delta)),/unmatched Solana/);
 assert.equal((await state()).events,0);
 await manual(row,'S'.repeat(87),verifyDelta(-50000n));assert.equal((await state()).orders,1);
});
test('same hash on separate configured chains has separate ownership',async()=>{
 const a=await invoice(),b=await invoice({chain:'polygon'});
 await Promise.all([manual(a,hash('a')),manual(b,hash('a'))]);assert.equal((await state()).events,2);
});
test('two separate invoices for the same order cannot both settle even with different transactions',async()=>{
 const a=await invoice(),b=await invoice({orderId:a.commerce_order_id});
 const results=await Promise.allSettled([auto(a,hash('a')),auto(b,hash('b'))]);
 assert.equal(results.filter(r=>r.status==='fulfilled'&&r.value===true).length,1);
 assert.equal((await state()).events,1);assert.equal((await state()).orders,1);
});
test('admin payment verification racing the monitor cannot activate a membership twice',async()=>{
 const row=await invoice({purpose:'community_membership',txHash:hash('a')}),g=gate();
 const original=process.env.CDEX_ADMIN_TOKEN,adminToken=randomBytes(24).toString('hex');process.env.CDEX_ADMIN_TOKEN=adminToken;
 const app=express();app.use(express.json());registerAdminPaymentRoutes(app,{database,verify:async(c,h,i)=>{g.enter();await g.wait;return event(i)}});
 server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
 try {
   const first=fetch(`http://127.0.0.1:${server.address().port}/api/admin/payments/${row.id}/review`,{method:'POST',headers:{authorization:'Bearer '+adminToken,'content-type':'application/json'},body:JSON.stringify({status:'approved'})});
   await g.entered;
   const second=auto(row,hash('a'));await waitForDatabaseLock();g.release();
   assert.equal((await first).status,200);assert.equal(await second,true);
   assert.deepEqual(await state(),{events:1,invoices:1,orders:0,memberships:1,approved:1});
 } finally {g.release();await new Promise(resolve=>server.close(resolve));server=null;if(original===undefined)delete process.env.CDEX_ADMIN_TOKEN;else process.env.CDEX_ADMIN_TOKEN=original;}
});
test('historically contradictory owners fail closed without modifying old records',async()=>{
 const a=await invoice({txHash:hash('a')}),b=await invoice({txHash:hash('A')});
 await assert.rejects(manual(a,hash('a')),/already belongs/);
 assert.equal(await auto(b,hash('a')),false);assert.equal((await state()).events,0);
 const r=await database.query('SELECT tx_hash FROM payment_invoices ORDER BY tx_hash');
 assert.deepEqual(r.rows.map(x=>x.tx_hash),[hash('A'),hash('a')]);
});

// Follow-up security regressions: real disposable SQL, mock providers only.
const submitVerified = (row, txHash, verify=async(c,h,i)=>event(i)) => submitCommunityPayment({
 database,invoiceId:row.id,wallet:row.wallet_address,chain:row.chain,txHash,verify
});
async function commerceApp(run, overrides={}) {
 const keys=['CDEX_ADMIN_TOKEN','NODE_ENV','CDEX_PAYMENTS_ENABLED','CDEX_TEST_CHECKOUT_ONLY','CDEX_AUTHORIZATION_TEST_FIXTURE_ENABLED'];
 const old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 const token=randomBytes(24).toString('hex');
 Object.assign(process.env,{CDEX_ADMIN_TOKEN:token,NODE_ENV:'production',CDEX_PAYMENTS_ENABLED:'false',CDEX_TEST_CHECKOUT_ONLY:'true',CDEX_AUTHORIZATION_TEST_FIXTURE_ENABLED:'true'});
 const app=express();app.use(express.json());registerCommerceRoutes(app,{database,...overrides});
 server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
 const post=async(path,body={},authenticated=true)=>{
  const response=await fetch(`http://127.0.0.1:${server.address().port}`+path,{method:'POST',headers:{'content-type':'application/json',...(authenticated?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
  const text=await response.text();let result;try{result=JSON.parse(text)}catch{result=text}
  return {status:response.status,body:result};
 };
 try {return await run(post);} finally {
  await new Promise(resolve=>server.close(resolve));server=null;
  for(const k of keys)if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];
 }
}
async function membership({payment='paid',review='pending',expired=false}={}) {
 const result=await database.query(`INSERT INTO community_memberships(wallet_address,chain,token_chain,token_address,payment_status,review_status,starts_at,expires_at)
 VALUES($1,'ethereum','solana','FixtureMint',$2,$3,NOW(),NOW()+$4::interval) RETURNING *`,[wallet,payment,review,expired?'-1 day':'7 days']);
 return result.rows[0];
}
const reviewPath=row=>'/api/admin/commerce/orders/community:'+row.id+'/review';

test('unverified malicious community submission cannot reserve or block a legitimate transaction',async()=>{
 const attacker=await invoice({purpose:'community_membership'}),legitimate=await invoice();
 await assert.rejects(submitVerified(attacker,hash('a'),async()=>{throw Error('Sender does not match invoice wallet')}),/Sender/);
 assert.equal((await database.query('SELECT tx_hash FROM payment_invoices WHERE id=$1',[attacker.id])).rows[0].tx_hash,null);
 assert.equal((await state()).events,0);assert.equal((await state()).memberships,0);
 await manual(legitimate,hash('a'));assert.equal((await state()).events,1);assert.equal((await state()).orders,1);
});
test('pending provider verification owns no hash and cannot deny a legitimate concurrent claim',async()=>{
 const attacker=await invoice({purpose:'community_membership'}),legitimate=await invoice(),g=gate();
 const pending=submitVerified(attacker,hash('b'),async()=>{g.enter();await g.wait;throw Error('Incorrect sender')});
 const outcome=assert.rejects(pending,/Incorrect sender/);
 await g.entered;
 try{await manual(legitimate,hash('B'));assert.equal((await state()).events,1);}finally{g.release()}
 await outcome;
});
test('legacy unpaid community hints, including expired/failed, never block a verified payment',async()=>{
 const pending=await invoice({purpose:'community_membership',txHash:hash('c')}), failed=await invoice({purpose:'community_membership',txHash:hash('C'),status:'failed'});
 const expired=await invoice({purpose:'community_membership',txHash:hash('c'),expired:true}),legitimate=await invoice();
 await manual(legitimate,hash('C'));assert.equal((await state()).events,1);
 for(const row of [pending,failed,expired])assert.equal((await database.query('SELECT tx_hash FROM payment_invoices WHERE id=$1',[row.id])).rows[0].tx_hash,row.tx_hash,'legacy evidence untouched');
});
test('monitor can replace its own legacy incorrect community hint after successful verification',async()=>{
 const row=await invoice({purpose:'community_membership',txHash:hash('d')});
 assert.equal(await auto(row,hash('e')),true);assert.equal((await state()).memberships,1);
 assert.equal((await database.query('SELECT tx_hash FROM payment_invoices WHERE id=$1',[row.id])).rows[0].tx_hash,hash('e'));
});
test('verified community submission creates one ledger owner without paid status or membership, retries stay idempotent',async()=>{
 const row=await invoice({purpose:'community_membership'});let calls=0;
 for(let i=0;i<2;i++)assert.equal((await submitVerified(row,hash('f'),async(c,h,r,tolerance)=>{
  calls++;assert.equal(tolerance,50000n);return event(r);
 })).status,'submitted_for_review');
 assert.equal(calls,2);assert.deepEqual(await state(),{events:1,invoices:0,orders:0,memberships:0,approved:0});
 const other=await invoice();await assert.rejects(manual(other,hash('F')),/already belongs/);
 await assert.rejects(submitVerified(row,hash('a')),/different recorded payment/);
});
test('paid legacy community ownership still blocks reuse with no ledger row',async()=>{
 await invoice({purpose:'community_membership',txHash:hash('a'),status:'paid'});const row=await invoice();
 await assert.rejects(manual(row,hash('A')),/already belongs/);assert.equal((await state()).events,0);
});
test('provider failure and post-verification persistence failure leave no partial community reservation',async()=>{
 const row=await invoice({purpose:'community_membership'});
 await assert.rejects(submitVerified(row,hash('b'),async()=>{throw Error('RPC unavailable')}),/RPC/);
 await database.query(`CREATE FUNCTION fail_submission_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture submission failure'; END $$;
 CREATE TRIGGER fail_submission_update BEFORE UPDATE ON payment_invoices FOR EACH ROW EXECUTE FUNCTION fail_submission_update();`);
 try{await assert.rejects(submitVerified(row,hash('b')),/fixture submission failure/);}finally{
  await database.query('DROP TRIGGER fail_submission_update ON payment_invoices; DROP FUNCTION fail_submission_update()');
 }
 assert.equal((await state()).events,0);assert.equal((await database.query('SELECT tx_hash FROM payment_invoices WHERE id=$1',[row.id])).rows[0].tx_hash,null);
 await submitVerified(row,hash('b'));assert.equal((await state()).events,1);
});
test('expired community invoice is rejected before provider verification and no ownership is created',async()=>{
 const row=await invoice({purpose:'community_membership',expired:true});
 await assert.rejects(submitVerified(row,hash('c'),()=>assert.fail('must not call provider')),/expired/);
 assert.equal((await state()).events,0);
});
test('removed synthetic paid routes are 404 even with production environment, valid admin and all fixture flags enabled',async()=>{
 await commerceApp(async post=>{
  for(const path of ['/api/admin/commerce/authorization-paid-test-fixture','/api/admin/commerce/activation-test-fixture','/api/admin/commerce/authorization-test-fixture','/api/admin/commerce/community-access-test']){
   for(const auth of [true,false])assert.equal((await post(path,{},auth)).status,404);
  }
 });assert.deepEqual(await state(),{events:0,invoices:0,orders:0,memberships:0,approved:0});
 assert.equal((await database.query('SELECT count(*)::int AS n FROM commerce_orders')).rows[0].n,0);
});
test('historical synthetic paid orders cannot be approved or create placements even if their details flag is boolean',async()=>{
 await commerceApp(async post=>{
  for(const flag of ['activation_test_fixture','premium_authorization_test_fixture','authorization_test_fixture']){
   for(const value of [true,'true']){
    const row=await invoice();await database.query("UPDATE commerce_orders SET payment_status='paid', details=$2 WHERE id=$1",[row.commerce_order_id,{[flag]:value}]);
    assert.equal((await post('/api/admin/commerce/orders/'+row.commerce_order_id+'/review',{status:'approved',authorization_verified:true})).status,409);
    const order=(await database.query('SELECT * FROM commerce_orders WHERE id=$1',[row.commerce_order_id])).rows[0];
    assert.equal(order.review_status,'pending');
    await assert.rejects(activateOrderPlacements({query:()=>assert.fail('no placement SQL allowed')},order),/Synthetic/);
   }
  }
 });
});
test('synthetic wallet sentinel prevents activation even when historical details were lost',async()=>{
 for(const wallet_address of ['PREMIUM_AUTHORIZATION_TEST_FIXTURE','STAGING_ACTIVATION_FIXTURE'])
 await assert.rejects(activateOrderPlacements({query:()=>assert.fail('no writes')},{wallet_address,product_code:'banner_standard_1d',details:{}}),/Synthetic/);
});
test('repeated admin membership approval is a complete no-op including expiry, note and audit count',async()=>{
 const row=await membership();await commerceApp(async post=>{
  assert.equal((await post(reviewPath(row),{status:'approved'},false)).status,401);
  assert.equal((await post(reviewPath(row),{status:'approved',note:'first'})).status,200);
  const first=(await database.query('SELECT * FROM community_memberships WHERE id=$1',[row.id])).rows[0];
  assert.equal(first.review_status,'approved');assert.equal(first.review_note,'first');
  assert.equal(first.expires_at.getTime()-first.starts_at.getTime(),30*86400000);
  await delay(20);
  const second=await post(reviewPath(row),{status:'approved',note:'replayed'});assert.equal(second.status,200);assert.equal(second.body.already_reviewed,true);
  assert.deepEqual((await database.query('SELECT * FROM community_memberships WHERE id=$1',[row.id])).rows[0],first);
  assert.equal((await database.query('SELECT count(*)::int AS n FROM moderation_events')).rows[0].n,1);
 });
});
test('concurrent membership approvals block on row lock and approve once',async()=>{
 const row=await membership(),g=gate();let held=false;
 const controlled={connect:async()=>{const client=await database.connect();return {release:()=>client.release(),query:async(...args)=>{
  const result=await client.query(...args);if(String(args[0]).includes('SELECT * FROM community_memberships')&&!held){held=true;g.enter();await g.wait;}return result;
 }}}};
 await commerceApp(async post=>{
  const first=post(reviewPath(row),{status:'approved',note:'winner'});await g.entered;
  const second=post(reviewPath(row),{status:'approved',note:'loser'});
  try{await waitForDatabaseLock()}finally{g.release()}
  const results=await Promise.all([first,second]);assert.ok(results.every(r=>r.status===200));
  assert.equal(results.filter(r=>r.body.already_reviewed).length,1);
  assert.equal((await database.query('SELECT count(*)::int AS n FROM moderation_events')).rows[0].n,1);
  assert.equal((await database.query('SELECT review_note FROM community_memberships WHERE id=$1',[row.id])).rows[0].review_note,'winner');
 },{database:controlled});
});
test('already approved expired membership is not renewed by approval replay; unpaid membership cannot be approved',async()=>{
 const expired=await membership({review:'approved',expired:true}),unpaid=await membership({payment:'pending'});
 await commerceApp(async post=>{
  assert.equal((await post(reviewPath(expired),{status:'approved'})).body.already_reviewed,true);
  assert.equal((await post(reviewPath(unpaid),{status:'approved'})).status,409);
 });
 assert.deepEqual((await database.query('SELECT * FROM community_memberships WHERE id=$1',[expired.id])).rows[0],expired);
 assert.equal((await database.query('SELECT count(*)::int AS n FROM moderation_events')).rows[0].n,0);
});
test('membership approval audit failure rolls back state and retry preserves single approval',async()=>{
 const row=await membership();await database.query(`CREATE FUNCTION fail_review_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture audit failure'; END $$;
 CREATE TRIGGER fail_review_audit BEFORE INSERT ON moderation_events FOR EACH ROW EXECUTE FUNCTION fail_review_audit();`);
 await commerceApp(async post=>{
  try{assert.equal((await post(reviewPath(row),{status:'approved'})).status,500)}finally{
   await database.query('DROP TRIGGER fail_review_audit ON moderation_events; DROP FUNCTION fail_review_audit()');
  }
  assert.deepEqual((await database.query('SELECT * FROM community_memberships WHERE id=$1',[row.id])).rows[0],row);
  assert.equal((await post(reviewPath(row),{status:'approved'})).status,200);
  assert.equal((await post(reviewPath(row),{status:'approved'})).body.already_reviewed,true);
 });
 assert.equal((await database.query('SELECT count(*)::int AS n FROM moderation_events')).rows[0].n,1);
});
test('actual transfer matcher rejects attacker claim and accepts legitimate community claim with no fabricated credit',async()=>{
 const attacker=await invoice({purpose:'community_membership'}),legitimate=await invoice({purpose:'community_membership'});
 const attackerWallet='0x0000000000000000000000000000000000000002';
 await database.query('UPDATE payment_invoices SET wallet_address=$2 WHERE id=$1',[attacker.id,attackerWallet]);attacker.wallet_address=attackerWallet;
 const iface=new Interface(['event Transfer(address indexed from,address indexed to,uint256 value)']),cfg=PAYMENT_CHAINS.ethereum;
 const log={address:cfg.token,...iface.encodeEventLog(iface.getEvent('Transfer'),[wallet,cfg.receiver,BigInt(legitimate.amount_atomic)])};
 const verify=async(c,h,row,tolerance)=>{
  const result=findEvmUsdtTransfer([log],row,cfg.token,cfg.receiver,tolerance);
  if(!result)throw Error('No matching transfer for invoice wallet');return result;
 };
 await assert.rejects(submitVerified(attacker,hash('a'),verify),/No matching/);
 assert.equal((await state()).events,0);
 assert.equal((await submitVerified(legitimate,hash('a'),verify)).status,'submitted_for_review');
 assert.deepEqual(await state(),{events:1,invoices:0,orders:0,memberships:0,approved:0});
 assert.equal(await auto(legitimate,hash('a'),verify),true);
 assert.deepEqual(await state(),{events:1,invoices:1,orders:0,memberships:1,approved:0});
});
