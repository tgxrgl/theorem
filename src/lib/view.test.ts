import { describe, expect, it } from "vitest";
import { buildProblem } from "@/problems";
import { answer, bot, iso, problems, state, T0 } from "./fixtures.test-util";
import { texToHtml } from "./tex";
import { matchView, opponentAccount } from "./view";

describe("matchView during a match", () => {
  const mid = state("active", { current: 2, shown_at: iso(T0 + 30_000) }, { current: 3 }, [answer(0, 0, 1), answer(0, 1, 2), answer(1, 0, 3), answer(1, 1, 4), answer(1, 2, 5)]);

  it("shows the current problem with its six options and the time left, and nothing about correctness", () => {
    const v = matchView(mid, T0 + 40_000, "bob");
    expect(v.problem).toMatchObject({ idx: 2, timerMs: problems[2].timerMs, remainingMs: problems[2].timerMs - 10_000 });
    expect(v.problem!.options).toHaveLength(6);
    expect(v.result).toBeNull();
    expect(Object.keys(v.problem!)).not.toContain("answerIndex");
    // nothing in the payload, at any depth, names a right answer, a choice or a score
    expect(JSON.stringify(v)).not.toMatch(/answerIndex|choice|correct|points|score/);
  });

  it("shows the opponent's progress, and their name and rating unless anonymous", () => {
    expect(matchView(mid, T0 + 40_000, "bob").opponent).toEqual({ name: "bob", rating: 1201, progress: 3 });
    const anon = state("active", { current: 0, shown_at: iso(T0) }, { anonymous: true });
    expect(opponentAccount(anon)).toBeNull();
    expect(matchView(anon, T0, null).opponent).toMatchObject({ name: "Anonymous", rating: null });
  });

  it("hides a bot behind Anonymous, with progress from its answer times", () => {
    const s = state("active", { current: 0, shown_at: iso(T0) }, { player_id: null, bot });
    expect(opponentAccount(s)).toBeNull();
    const v = matchView(s, T0 + 45_000, null);
    expect(v.opponent).toEqual({ name: "Anonymous", rating: null, progress: 2 });
    expect(JSON.stringify(v)).not.toMatch(/answerIndex|choice|correct|points|score/);
  });

  it("shows no problem before it's been shown, or once you're done", () => {
    expect(matchView(state("active", {}, {}), T0, "bob").problem).toBeNull();
    expect(matchView(state("active", { current: 5 }, {}), T0, "bob").problem).toBeNull();
  });

  it("never shows negative time", () => {
    expect(matchView(state("active", { shown_at: iso(T0) }, {}), T0 + 10 * 60_000, "bob").problem!.remainingMs).toBe(0);
  });
});

describe("matchView once the match is done", () => {
  it("shows each answer, the right one, and the opponent's choice and points", () => {
    const answers = [answer(0, 0, 1), answer(1, 0, 2), answer(1, 1, null)];
    const s = state("done", { current: 5, score: 9, outcome: 1, rating_after: 1210 }, { current: 2, score: -1.8, outcome: 0, forfeit: true }, answers);
    const r = matchView(s, T0, "bob").result!;
    expect(r).toMatchObject({ outcome: 1, theyLeft: true, youLeft: false, vsBot: false, ratingBefore: 1200, ratingAfter: 1210 });
    expect(r.rows).toHaveLength(5);
    expect(r.rows[0].answerIndex).toBe(buildProblem(problems[0].templateId, problems[0].seed).answerIndex);
    expect(r.rows[0]).toMatchObject({ choice: 1, theirs: { choice: 2 } });
    expect(r.rows[1].theirs).toEqual({ choice: null, correct: null, points: 0 });
    expect(r.rows[4]).toMatchObject({ choice: null, points: 0, theirs: null });
  });

  it("on their own numbers, shows the opponent's result but not which option they picked", () => {
    const s = state("done", { current: 5, score: 9, outcome: 1 }, { current: 5, score: 9, outcome: 0 }, [answer(1, 0, 2)]);
    s.m.problems = problems.map(({ templateId, rating, timerMs }, i) => ({ templateId, rating, timerMs, seeds: [100 + i, 900 + i] }));
    const asB = matchView({ m: s.m, me: s.them, them: s.me }, T0, "alice");
    const asA = matchView(s, T0, "bob");
    expect(asB.result!.rows[0].html).toBe(texToHtml(buildProblem(problems[0].templateId, 900).tex));
    expect(asA.result!.rows[0].html).toBe(texToHtml(buildProblem(problems[0].templateId, 100).tex));
    expect(asA.result!.rows[0].theirs).toMatchObject({ choice: null, correct: s.m.answers[0].correct });
  });

  it("reveals the bot and scores its answers", () => {
    const s = state("done", { current: 5, score: 1, outcome: 0 }, { player_id: null, bot, score: 2, outcome: 1 });
    const v = matchView(s, T0, null);
    expect(v.opponent.name).toBe("Bot");
    expect(v.result!.vsBot).toBe(true);
    expect(v.result!.rows[0].theirs).toMatchObject({ choice: bot[0].choice, correct: true });
    expect(v.result!.rows[0].theirs!.points).toBeGreaterThan(5);
  });

  it("a cancelled match shows nothing", () => {
    const v = matchView(state("cancelled", { shown_at: iso(T0) }, {}), T0, "bob");
    expect([v.problem, v.result]).toEqual([null, null]);
  });
});
