/** Stock reversals must never depend on the product's current recipe setting. */
export function historicalProductMode(snapshot: {
  version?: number;
  productMode?: 'finished' | 'recipe';
  productAverageCost?: number;
  ingredients?: unknown[];
  preparations?: unknown[];
} | null, bookedCogs: number): 'finished' | 'recipe' | null {
  if (!snapshot) return null;
  if (snapshot.version === 3 && (snapshot.productMode === 'finished' || snapshot.productMode === 'recipe')) {
    return snapshot.productMode;
  }
  if (snapshot.version !== 2 || !(bookedCogs > 0) || !Array.isArray(snapshot.ingredients) || !Array.isArray(snapshot.preparations)) return null;
  const hasRecipe = snapshot.ingredients.length + snapshot.preparations.length > 0;
  // V2 sold products used positive booked COGS from either the product unit
  // cost or component costs. Only these two combinations prove one mode.
  if (snapshot.productAverageCost === 0 && hasRecipe) return 'recipe';
  if (typeof snapshot.productAverageCost === 'number' && snapshot.productAverageCost > 0 && !hasRecipe) return 'finished';
  return null;
}
