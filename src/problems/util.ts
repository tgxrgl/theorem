export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
export const pick = <T>(rng: Rng, xs: T[]) => xs[Math.floor(rng() * xs.length)];

export const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));

/** TeX for p/q in lowest terms, sign in front. */
export function frac(p: number, q: number): string {
  if (q < 0) [p, q] = [-p, -q];
  const g = gcd(p, q) || 1;
  [p, q] = [p / g, q / g];
  if (q === 1) return String(p);
  return `${p < 0 ? "-" : ""}\\frac{${Math.abs(p)}}{${q}}`;
}

/** TeX for a sum of terms like [[3,"x^2"],[-1,"x"],[5,""]] → "3x^2 - x + 5". */
export function poly(terms: [number, string][]): string {
  let s = "";
  for (const [c, v] of terms) {
    if (c === 0) continue;
    const mag = Math.abs(c) === 1 && v ? "" : String(Math.abs(c));
    s += s ? (c < 0 ? " - " : " + ") : c < 0 ? "-" : "";
    s += mag + v;
  }
  return s || "0";
}

export const nonzero = (rng: Rng, lo: number, hi: number) => {
  let n = 0;
  while (n === 0) n = int(rng, lo, hi);
  return n;
};

/** Wrong options as [mistake, value] pairs. */
export const opts = (xs: [string, number | string][]) => xs.map(([mistake, v]) => ({ mistake, value: String(v) }));

export const factorial = (n: number): number => (n < 2 ? 1 : n * factorial(n - 1));

export const choose = (n: number, k: number) => {
  let c = k < 0 || k > n ? 0 : 1;
  for (let i = 1; i <= k && c; i++) c = (c * (n - k + i)) / i;
  return c;
};
