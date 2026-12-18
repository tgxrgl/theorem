import { describe, expect, it } from "vitest";
import { buildProblem, templates } from "@/problems";
import { mulberry32 } from "@/problems/util";
import { mathToHtml, texToHtml } from "./tex";
import { matchTopics, outcome, pickProblems, points, rateMatch, START, timerMs } from "./game";

const SEEDS = 2000;

describe("templates", () => {
  for (const t of templates) {
    it(`${t.id}: 6 distinct look-alike options, answer included, deterministic`, () => {
      let collisions = 0;
      for (let seed = 1; seed <= SEEDS; seed++) {
        let p;
        try {
          p = buildProblem(t.id, seed);
        } catch {
          collisions++; // only fraction answers can throw; the server retries with another seed
          continue;
        }
        expect(p.options).toHaveLength(6);
        expect(new Set(p.options).size).toBe(6);
        expect(p.answerIndex).toBeGreaterThanOrEqual(0);
        expect(p.tex).not.toMatch(/undefined|NaN|Infinity|\+ -|- -/);
        // look-alike: all plain integers, or all integer/fraction
        for (const o of p.options) expect(o).toMatch(/^-?(\d+|\\frac\{\d+\}\{\d+\})$/);
        expect(buildProblem(t.id, seed)).toEqual(p);
        if (seed <= 200) expect(texToHtml(p.tex) + p.options.map(mathToHtml)).toContain("katex"); // throws on bad TeX
      }
      expect(collisions / SEEDS).toBeLessThan(0.05);
    });
  }
});

describe("scoring", () => {
  it("timer spans 60s..180s", () => {
    expect(timerMs(500)).toBe(60_000);
    expect(timerMs(1500)).toBe(120_000);
    expect(timerMs(3000)).toBe(180_000);
  });

  it("a blind guess is worth 0 on average at any speed", () => {
    for (const frac of [0, 0.3, 0.99]) {
      const t = 60_000, e = frac * t;
      expect((points(true, e, t) + 5 * points(false, e, t)) / 6).toBeCloseTo(0, 1);
    }
  });

  it("instant right answer = 10, at timeout = 5, past timeout or skip = 0", () => {
    expect(points(true, 0, 60_000)).toBe(10);
    expect(points(true, 60_000, 60_000)).toBe(5);
    expect(points(true, 60_001, 60_000)).toBe(0);
    expect(points(null, 10, 60_000)).toBe(0);
  });

  it("higher score wins, then faster total time, else draw", () => {
    expect(outcome({ score: 9, timeMs: 9 }, { score: 8, timeMs: 1 })).toBe(1);
    expect(outcome({ score: 8, timeMs: 5 }, { score: 8, timeMs: 4 })).toBe(0);
    expect(outcome({ score: 8, timeMs: 5 }, { score: 8, timeMs: 5 })).toBe(0.5);
  });
});

describe("ratings and picking", () => {
  it("bot matches move rating half as much", () => {
    const full = rateMatch(START, START, 1, false).rating - START.rating;
    const half = rateMatch(START, START, 1, true).rating - START.rating;
    expect(full).toBeGreaterThan(0);
    expect(half).toBeCloseTo(full / 2, 6);
  });

  it("uses topics both players unlocked, but a bot just below you doesn't take yours away", () => {
    expect(matchTopics(1500, 1250)).toEqual(["algebra", "number_theory"]);
    expect(matchTopics(1200, null)).toEqual(["algebra", "number_theory"]);
    expect(matchTopics(1820, null)).toContain("probability");
  });

  it("picks 5 distinct problems, easiest first, preferring unseen", () => {
    const pool = Array.from({ length: 10 }, (_, i) => ({ id: `t${i}`, topic: "algebra" as const, rating: 800 + 50 * i }));
    const recent = new Set(pool.slice(0, 3).map((p) => p.id));
    const picked = pickProblems(pool, 1000, ["algebra"], recent, mulberry32(7));
    expect(new Set(picked.map((p) => p.id)).size).toBe(5);
    expect(picked.map((p) => p.rating)).toEqual([...picked.map((p) => p.rating)].sort((a, b) => a - b));
    expect(picked.some((p) => recent.has(p.id))).toBe(false);
  });
});
