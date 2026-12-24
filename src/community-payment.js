import { beginPaymentTransaction, claimPaymentTransaction } from './payment-ownership.js';

// Submission reserves a transaction hash; it is NOT chain verification and
// cannot mark an invoice paid or grant community access.
export async function submitCommunityPayment({ database, invoiceId, wallet, chain, txHash }) {
  const client = await database.connect();
  try {
    await beginPaymentTransaction(client);
    const found = await client.query(
      `SELECT *, expires_at > NOW() AS unexpired FROM payment_invoices
       WHERE id=$1 AND wallet_address=$2 AND chain=$3 AND purpose='community_membership' FOR UPDATE`,
      [invoiceId, wallet, chain]
    );
    if (!found.rows.length) throw Object.assign(new Error('Invoice not found'), { status: 404 });
    const invoice = found.rows[0];
    const hash = await claimPaymentTransaction(client, invoice, txHash);
    if (invoice.status === 'paid') {
      if (!invoice.tx_hash) throw new Error('Paid invoice requires reconciliation');
      await client.query('COMMIT');
      return { status: 'paid', expires_at: invoice.membership_expires_at };
    }
    if (invoice.status !== 'pending' || !invoice.unexpired) {
      throw Object.assign(new Error('Invoice expired or is no longer pending'), { status: 410 });
    }
    await client.query('UPDATE payment_invoices SET tx_hash=$2 WHERE id=$1', [invoice.id, hash]);
    await client.query('COMMIT');
    return { status: 'submitted_for_review', message: 'Transaction submitted. Community access starts only after admin approval.' };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
