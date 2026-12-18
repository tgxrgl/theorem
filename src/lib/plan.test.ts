import { describe, expect, it } from "vitest";
import { buildProblem, templates } from "@/problems";
import { mulberry32 } from "@/problems/util";
import { planMatch, seedOf, type PoolEntry } from "./plan";

const topics = ["algebra", "number_theory", "combinatorics", "probability"] as const;
// 10 made-up templates per topic from 800 to 2150, answer always option 0
const pool: PoolEntry[] = topics.flatMap((topic) => Array.from({ length: 10 }, (_, i) => ({ id: `${topic}${i}`, topic, rating: 800 + 150 * i })));
const fake = () => ({ answerIndex: 0 });
const topicsOf = (ratings: [number, number | null], seeds = 40) => {
  const seen = new Set<string>();
  for (let s = 1; s <= seeds; s++) {
    const plan = planMatch({ rating: ratings[0] }, ratings[1] === null ? null : { rating: ratings[1] }, pool, new Set(), mulberry32(s), fake);
    plan.problems.forEach((p) => seen.add(pool.find((t) => t.id === p.templateId)!.topic));
  }
  return seen;
};

describe("planMatch", () => {
  it("uses only topics both players unlocked", () => {
    expect([...topicsOf([1550, 1250])].sort()).toEqual(["algebra", "number_theory"]);
    expect(topicsOf([1100, 1900])).toEqual(new Set(["algebra"]));
  });

  it("a bot just below you doesn't take your topics away", () => {
    expect(topicsOf([1200, null]).has("number_theory")).toBe(true);
    expect(topicsOf([1850, null]).has("probability")).toBe(true);
  });

  it("picks 5 distinct problems, easiest first, preferring unseen", () => {
    const algebra = pool.filter((p) => p.topic === "algebra");
    const recent = new Set(algebra.slice(0, 3).map((p) => p.id));
    const { problems } = planMatch({ rating: 1000 }, { rating: 1000 }, algebra, recent, mulberry32(7), fake);
    expect(new Set(problems.map((p) => p.templateId)).size).toBe(5);
    expect(problems.map((p) => p.rating)).toEqual([...problems.map((p) => p.rating)].sort((a, b) => a - b));
    expect(problems.some((p) => recent.has(p.templateId))).toBe(false);
  });

  it("draws another seed when a template rejects one", () => {
    let calls = 0;
    const picky = () => {
      if (calls++ % 2 === 0) throw new Error("duplicate options");
      return { answerIndex: 0 };
    };
    const { problems } = planMatch({ rating: 1000 }, { rating: 1000 }, pool, new Set(), mulberry32(3), picky);
    expect(problems).toHaveLength(5);
  });

  it("gives no bot against a player, and a bot at or a bit below you otherwise", () => {
    expect(planMatch({ rating: 1400 }, { rating: 1380 }, pool, new Set(), mulberry32(1), fake).bot).toBeNull();
    for (let s = 1; s <= 50; s++) {
      const { bot } = planMatch({ rating: 1400 }, null, pool, new Set(), mulberry32(s), fake);
      expect(bot!.rating).toBeLessThanOrEqual(1400);
      expect(bot!.rating).toBeGreaterThan(1300);
      expect(bot!.answers).toHaveLength(5);
    }
  });

  it("the bot's choices match its correctness on real templates, within 25–90% of each timer", () => {
    const real = templates.map((t) => ({ id: t.id, topic: t.topic, rating: t.rating }));
    for (let s = 1; s <= 50; s++) {
      const { problems, bot } = planMatch({ rating: 1000 }, null, real, new Set(), mulberry32(s));
      bot!.answers.forEach((b, i) => {
        const { answerIndex } = buildProblem(problems[i].templateId, seedOf(problems[i], 1));
        expect(b.choice === answerIndex).toBe(b.correct);
        expect(b.choice).toBeGreaterThanOrEqual(0);
        expect(b.choice).toBeLessThan(6);
        expect(b.elapsedMs).toBeGreaterThanOrEqual(0.25 * problems[i].timerMs - 1);
        expect(b.elapsedMs).toBeLessThanOrEqual(0.9 * problems[i].timerMs + 1);
      });
    }
  });

  it("gives each side its own valid numbers for the same template, rating and timer", () => {
    const real = templates.map((t) => ({ id: t.id, topic: t.topic, rating: t.rating }));
    let differ = 0;
    for (let s = 1; s <= 20; s++) {
      const { problems } = planMatch({ rating: 1000 }, { rating: 1000 }, real, new Set(), mulberry32(s));
      for (const p of problems) {
        expect("seeds" in p && p.seeds).toHaveLength(2);
        const [a, b] = [0, 1].map((side) => buildProblem(p.templateId, seedOf(p, side)));
        if (a.tex !== b.tex) differ++;
      }
    }
    expect(differ).toBeGreaterThan(90); // of 100: two seeds can rarely give the same problem text
  });

  it("is reproducible from the rng", () => {
    const a = planMatch({ rating: 1300 }, null, pool, new Set(), mulberry32(9), fake);
    const b = planMatch({ rating: 1300 }, null, pool, new Set(), mulberry32(9), fake);
    expect(a).toEqual(b);
  });
});
