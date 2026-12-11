/** Preserve locked treatment pricing and lock state unless the server authorizes an edit. */
export function resolveTreatmentPricePolicy(incoming, existing, canEditPrices) {
  const preserve = Boolean(existing?.priceLocked && !canEditPrices);
  return {
    basePrice: preserve ? existing.basePrice : Number(incoming.basePrice || 0),
    discount: preserve ? existing.discount : Number(incoming.discount || 0),
    finalPrice: preserve ? existing.finalPrice : Number(incoming.finalPrice || 0),
    priceLocked: canEditPrices ? Boolean(incoming.priceLocked ?? existing?.priceLocked ?? true) : (existing?.priceLocked ?? true),
  };
}
