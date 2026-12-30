/**
 * Precise integer-paise financial arithmetic.
 * Avoids IEEE-754 floating-point drift in rent/balance/allocation math.
 */

export function toPaise(amount: number): number {
  return Math.round((Number(amount) || 0) * 100);
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function addMoney(a: number, b: number): number {
  return fromPaise(toPaise(a) + toPaise(b));
}

export function subtractMoney(a: number, b: number): number {
  return fromPaise(toPaise(a) - toPaise(b));
}

export function sumMoney(values: number[]): number {
  let total = 0;
  for (const v of values) {
    total += toPaise(v);
  }
  return fromPaise(total);
}

export function roundMoney(amount: number): number {
  return fromPaise(toPaise(amount));
}

export function moneyEquals(a: number, b: number): boolean {
  return toPaise(a) === toPaise(b);
}
