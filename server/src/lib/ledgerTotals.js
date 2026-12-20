// Money in and money out from ledger rows. An entry tied to a client invoice belongs to money in,
// everything else to money out, whatever its sign: so an undo or a correction takes away from the
// total it was originally added to instead of showing up on the other side.
export function moneyInOutCents(transactions) {
  let inflowCents = 0;
  let outflowCents = 0;
  for (const tx of transactions) {
    if (tx.invoiceId) inflowCents += tx.amountCents;
    else outflowCents -= tx.amountCents;
  }
  return { inflowCents, outflowCents };
}
