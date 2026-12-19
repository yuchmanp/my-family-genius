// Combines two free-text ingredient quantities (e.g. "2" + "3" -> "5",
// "2 cups" + "1 cup" -> "3 cups"). Quantities are user/AI-written text, not
// a structured amount+unit, so this only sums when both sides parse as a
// number with the same (loosely normalized) unit; otherwise it concatenates
// so no information is silently lost.
export function mergeQuantities(a: string, b: string): string {
  const qa = a.trim();
  const qb = b.trim();
  if (!qa) return qb;
  if (!qb) return qa;

  const pa = parseQuantity(qa);
  const pb = parseQuantity(qb);
  if (pa && pb && normalizeUnit(pa.unit) === normalizeUnit(pb.unit)) {
    const sum = pa.amount + pb.amount;
    const sumStr = Number.isInteger(sum) ? String(sum) : sum.toFixed(2);
    return pa.unit ? `${sumStr} ${pa.unit}` : sumStr;
  }

  return `${qa} + ${qb}`;
}

function parseQuantity(q: string): { amount: number; unit: string } | null {
  const match = q.match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
  if (!match) return null;
  return { amount: parseFloat(match[1]), unit: match[2].trim() };
}

function normalizeUnit(unit: string): string {
  return unit.toLowerCase().replace(/s$/, "");
}
