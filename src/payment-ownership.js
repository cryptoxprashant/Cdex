// Every invoice/payment-event writer must participate. No schema changes, RPCs,
// configuration, activation or in-memory locks. Call inside the invoice's
// READ COMMITTED transaction, after locking/reloading that invoice FOR UPDATE.
const HEX_CHAINS = new Set(['ethereum', 'bsc', 'polygon', 'avalanche', 'tron']);
export function paymentTransactionId(chain, value) {
  if (typeof chain !== 'string' || typeof value !== 'string' || !value.trim() || value.length > 150) {
    throw new Error('Invalid payment transaction identity');
  }
  // EVM/Tron hex hashes are case-insensitive. Solana base58 signatures are not.
  const hash = value.trim();
  return HEX_CHAINS.has(chain) ? hash.toLowerCase() : hash;
}
export async function beginPaymentTransaction(client) {
  // A statement after waiting on the advisory lock must see the winner's COMMIT.
  await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
}
export async function claimPaymentTransaction(client, invoice, submittedHash) {
  const hash = paymentTransactionId(invoice.chain, submittedHash);
  // Legacy community submissions stored unverified hints in tx_hash. Only paid
  // invoices or verified ledger events establish ownership for that purpose.
  if ((invoice.purpose !== 'community_membership' || invoice.status === 'paid') && invoice.tx_hash && paymentTransactionId(invoice.chain, invoice.tx_hash) !== hash) {
    throw Object.assign(new Error('A different transaction is already submitted for this invoice'), { status: 409 });
  }
  // Two-key PostgreSQL lock, released automatically on COMMIT/ROLLBACK/session
  // loss. Hash collisions only serialize unrelated payments; ownership checks
  // below still compare the entire chain/hash identity. Never include event index.
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [
    'CDEX:PAYMENT:TRANSACTION:' + invoice.chain, hash
  ]);
  const hex = HEX_CHAINS.has(invoice.chain);
  const otherInvoices = await client.query(
    `SELECT id FROM payment_invoices
     WHERE chain=$1 AND ${hex ? 'lower(tx_hash)' : 'tx_hash'}=$2 AND id<>$3
       AND (purpose <> 'community_membership' OR status='paid') LIMIT 1`,
    [invoice.chain, hash, invoice.id]
  );
  const otherEvents = await client.query(
    `SELECT invoice_id FROM payment_events
     WHERE chain=$1 AND ${hex ? 'lower(tx_hash)' : 'tx_hash'}=$2 AND invoice_id<>$3 LIMIT 1`,
    [invoice.chain, hash, invoice.id]
  );
  // Commerce invoice history and all paid invoices remain authoritative. For
  // unpaid community invoices only verified ledger events confer ownership;
  // ignored legacy hash hints stay untouched. Ledger owners never reassign.
  if (otherInvoices.rows.length || otherEvents.rows.length) {
    throw Object.assign(new Error('This blockchain transaction already belongs to another invoice'), { status: 409 });
  }
  const assignedEvents = await client.query(
    `SELECT chain, tx_hash, event_index, wallet_address, amount_atomic FROM payment_events
     WHERE invoice_id=$1`, [invoice.id]
  );
  if (assignedEvents.rows.some(row => row.chain !== invoice.chain || paymentTransactionId(invoice.chain, row.tx_hash) !== hash)) {
    throw new Error('Invoice already has a different recorded payment');
  }
  return hash;
}
export async function recordVerifiedPayment(client, invoice, hash, event) {
  if (!Number.isSafeInteger(event?.eventIndex) || event.eventIndex < 0 ||
      !/^[1-9][0-9]*$/.test(String(event?.amountAtomic))) {
    throw new Error('Payment verifier did not return a valid transfer event');
  }
  // Historical mixed-case hex event rows stay untouched. Reuse only the exact
  // prior event for THIS invoice/wallet/amount; all callers hold the same hash lock.
  const prior = await client.query(
    `SELECT chain, tx_hash, event_index, wallet_address, amount_atomic FROM payment_events WHERE invoice_id=$1`,
    [invoice.id]
  );
  if (prior.rows.length) {
    if (!prior.rows.every(row => row.chain === invoice.chain && paymentTransactionId(invoice.chain, row.tx_hash) === hash &&
        row.event_index === event.eventIndex && row.wallet_address === invoice.wallet_address &&
        BigInt(row.amount_atomic) === BigInt(event.amountAtomic))) {
      throw new Error('Recorded transfer does not match this verified invoice payment');
    }
    return;
  }
  await client.query(
    `INSERT INTO payment_events (chain,tx_hash,event_index,invoice_id,wallet_address,amount_atomic)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [invoice.chain, hash, event.eventIndex, invoice.id, invoice.wallet_address, event.amountAtomic]
  );
}
