import type { Template } from "./index";
import { frac, int, nonzero, opts, poly } from "./util";

/** Public examples. The rest of the ranked pool lives in ./pool, which git ignores (docs/problems.md). */
export const samples: Template[] = [
  {
    id: "alg.linear-one-side",
    topic: "algebra",
    rating: 800,
    make(rng) {
      const a = int(rng, 2, 9), x = nonzero(rng, -9, 12), k = nonzero(rng, -4, 4);
      const b = a * k, c = a * x + b;
      return {
        tex: `Solve for $x$: $${poly([[a, "x"], [b, ""]])} = ${c}$.`,
        answer: String(x),
        wrong: opts([
          ["sign error moving the constant", x + 2 * k],
          ["forgot to divide", a * x],
          ["divided only one side's term", x + k - a * k],
          ["sign flip", -x],
          ["subtracted instead of dividing", a * x - a],
        ]),
      };
    },
  },
  {
    id: "alg.slope",
    topic: "algebra",
    rating: 900,
    make(rng) {
      let x1 = 0, y1 = 0, x2 = 0, y2 = 0;
      while (x1 === x2 || y1 === y2 || x1 + x2 === 0) {
        [x1, y1, x2, y2] = [int(rng, -9, 9), int(rng, -9, 9), int(rng, -9, 9), int(rng, -9, 9)];
      }
      const dx = x2 - x1, dy = y2 - y1;
      return {
        tex: `What is the slope of the line through $(${x1}, ${y1})$ and $(${x2}, ${y2})$?`,
        answer: frac(dy, dx),
        wrong: opts([
          ["run over rise", frac(dx, dy)],
          ["sign error", frac(-dy, dx)],
          ["run over rise and sign error", frac(-dx, dy)],
          ["added instead of subtracted", frac(y1 + y2, x1 + x2)],
          ["forgot to divide by the run", String(dy)],
        ]),
      };
    },
  },
  {
    id: "alg.arithmetic-sequence",
    topic: "algebra",
    rating: 950,
    make(rng) {
      const a = int(rng, -20, 30), d = nonzero(rng, -9, 9), n = int(rng, 10, 40);
      return {
        tex: `An arithmetic sequence has $a_1 = ${a}$, $a_2 = ${a + d}$, $a_3 = ${a + 2 * d}$. What is $a_{${n}}$?`,
        answer: String(a + (n - 1) * d),
        wrong: opts([
          ["off by one (n·d)", a + n * d],
          ["off by one the other way", a + (n - 2) * d],
          ["forgot the first term", n * d],
          ["forgot the first term, off by one", (n - 1) * d],
          ["subtracted the difference", a - (n - 1) * d],
        ]),
      };
    },
  },
];
