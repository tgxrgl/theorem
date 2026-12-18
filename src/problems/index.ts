import { pool } from "./pool";
import { samples } from "./samples";
import { mulberry32, type Rng } from "./util";

export type { Rng };

export type Template = {
  id: string;
  topic: "algebra" | "number_theory" | "combinatorics" | "probability";
  rating: number; // starting rating; live rating lives in the template_ratings table
  make(rng: Rng): {
    tex: string; // problem statement, KaTeX inline math in $...$
    answer: string; // TeX of the correct option
    wrong: { mistake: string; value: string }[]; // each from a named common mistake; the first 5 distinct ones are used
    range?: [number, number]; // believable values, e.g. [0, 9] for a digit: others are never offered
  };
};

export type Problem = { tex: string; options: string[]; answerIndex: number };

export const templates: Template[] = [...samples, ...pool];
export const templateById = new Map(templates.map((t) => [t.id, t]));

/** Same problem for the same (template, seed): the server regenerates it instead of storing answers. */
export function buildProblem(templateId: string, seed: number): Problem {
  const t = templateById.get(templateId);
  if (!t) throw new Error(`unknown template ${templateId}`);
  const rng = mulberry32(seed);
  const { tex, answer, wrong, range: [lo, hi] = [-Infinity, Infinity] } = t.make(rng);
  const fits = (v: string) => !(Number(v) < lo || Number(v) > hi); // fractions are NaN: always fit
  const options = [...new Set([answer, ...wrong.map((w) => w.value).filter(fits)])].slice(0, 6);
  // mistakes can collide on unlucky seeds: pad with near-miss integers so it's still 6 look-alike options
  const n = Number(answer);
  if (options.length < 6 && !Number.isInteger(n)) throw new Error(`${templateId} seed ${seed}: duplicate options`);
  for (let k = 1; options.length < 6; k++) {
    for (const s of [String(n + k), String(n - k)]) if (options.length < 6 && fits(s) && !options.includes(s)) options.push(s);
  }
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return { tex, options, answerIndex: options.indexOf(answer) };
}
