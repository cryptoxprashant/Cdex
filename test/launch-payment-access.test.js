import test from 'node:test';
import assert from 'node:assert/strict';
import { Interface } from 'ethers';
import { findEvmUsdtTransfer, isWithinInvoiceWindow, isCommunityMembershipActive } from '../src/payments.js';
import { atomicAmount, COMMERCE_PRODUCTS, approvalGuardError } from '../src/commerce.js';
import { PAYMENT_CHAINS, matchesPaymentConfig } from '../src/payment-config.js';

// Pure deterministic contract tests: no RPC calls, invoice creation, wallet
// signatures, admin bypass, app startup or database writes. These are not E2E passes.
for (const chain of ['ethereum', 'bsc', 'polygon']) {
  test(`${chain}: inclusive 0.05 tolerance at configured decimals; reject wrong asset/from/to`, () => {
    const cfg = PAYMENT_CHAINS[chain];
    assert.ok(cfg);
    const wallet = '0x0000000000000000000000000000000000000001';
    const to = '0x0000000000000000000000000000000000000002';
    const other = '0x0000000000000000000000000000000000000003';
    const expected = BigInt(atomicAmount('200', cfg.decimals));
    const tolerance = BigInt(atomicAmount('0.05', cfg.decimals));
    const invoice = { wallet_address: wallet, amount_atomic: String(expected) };
    const iface = new Interface(['event Transfer(address indexed from,address indexed to,uint256 value)']);
    const log = (amount, from=wallet, receiver=to, token=cfg.token) => ({ address: token, ...iface.encodeEventLog(iface.getEvent('Transfer'), [from,receiver,amount]) });
    for (const delta of [-tolerance, 0n, tolerance]) assert.ok(findEvmUsdtTransfer([log(expected+delta)], invoice, cfg.token, to, tolerance));
    for (const delta of [-tolerance-1n, tolerance+1n]) assert.equal(findEvmUsdtTransfer([log(expected+delta)], invoice, cfg.token, to, tolerance), null);
    assert.equal(findEvmUsdtTransfer([log(expected,other)],invoice,cfg.token,to,tolerance),null);
    assert.equal(findEvmUsdtTransfer([log(expected,wallet,other)],invoice,cfg.token,to,tolerance),null);
    assert.equal(findEvmUsdtTransfer([log(expected,wallet,to,other)],invoice,cfg.token,to,tolerance),null);
    assert.equal(findEvmUsdtTransfer([{address:cfg.token,topics:[],data:'invalid'}],invoice,cfg.token,to,tolerance),null);
  });
}
test('invoice window includes exact expiry and excludes one millisecond later', () => {
  const invoice={created_at:'2026-12-24T00:00:00Z',expires_at:'2026-12-24T00:30:00Z'};
  assert.equal(isWithinInvoiceWindow(Date.parse(invoice.expires_at),invoice),true);
  assert.equal(isWithinInvoiceWindow(Date.parse(invoice.expires_at)+1,invoice),false);
  assert.equal(isWithinInvoiceWindow(Date.parse(invoice.created_at)-120001,invoice),false);
});
test('membership requires paid AND approved AND strictly unexpired across status combinations',()=>{
  const now=Date.parse('2026-12-24T00:00:00Z');
  for(const payment_status of ['paid','pending','failed','refunded',undefined]) {
    for(const review_status of ['approved','pending','rejected',undefined]) {
      for(const [expires_at,unexpired] of [['2026-12-24T00:00:01Z',true],['2026-12-24T00:00:00Z',false],['2026-12-23T23:59:59Z',false],['invalid',false]]) {
        assert.equal(isCommunityMembershipActive({payment_status,review_status,expires_at},now),payment_status==='paid'&&review_status==='approved'&&unexpired);
      }
    }
  }
});
test('unverified and refunded orders cannot pass the paid approval guard',()=>{
  for(const payment_status of ['unpaid','pending','failed','refunded','cancelled',undefined]) assert.ok(approvalGuardError({payment_status},'approved'));
  assert.equal(approvalGuardError({payment_status:'paid'},'approved'),null);
});
test('agreed public core package prices remain exact; no catalogue mutation',()=>{
  for(const [key,amount] of Object.entries({premium_info_1:299,premium_info_2:499,premium_info_3:699,banner_standard_1d:99,banner_standard_3d:199,booster_1d:20,booster_3d:50,booster_7d:100,booster_30d:250,lifetime_featured:5999})) assert.equal(COMMERCE_PRODUCTS[key]?.amount,amount,key);
});
test('every currently configured rail rejects an invoice with changed receiver or mint',()=>{
  for(const [chain,cfg] of Object.entries(PAYMENT_CHAINS)) {
    const invoice={token_contract:cfg.token||cfg.mint,receiver_address:cfg.receiver};
    assert.equal(matchesPaymentConfig(chain,invoice),true);
    assert.equal(matchesPaymentConfig(chain,{...invoice,receiver_address:'different'}),false);
    assert.equal(matchesPaymentConfig(chain,{...invoice,token_contract:'different'}),false);
  }
});

test('Polygon checksum correction preserves historical invoice bytes and rejects other contracts',()=>{
 const old='0xc2132D05D31c914a87C6611C10748AEb04B58E8F';
 assert.equal(PAYMENT_CHAINS.polygon.token.toLowerCase(),old.toLowerCase());
 assert.equal(matchesPaymentConfig('polygon',{token_contract:old,receiver_address:PAYMENT_CHAINS.polygon.receiver}),true);
 assert.equal(matchesPaymentConfig('polygon',{token_contract:old.slice(0,-1)+'0',receiver_address:PAYMENT_CHAINS.polygon.receiver}),false);
 assert.equal(matchesPaymentConfig('solana',{token_contract:PAYMENT_CHAINS.solana.mint.toLowerCase(),receiver_address:PAYMENT_CHAINS.solana.receiver}),false);
});
