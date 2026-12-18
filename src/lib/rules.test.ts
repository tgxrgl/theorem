import { describe, expect, it } from "vitest";
import { START } from "./game";
import { answer, bot, iso, problems, state, T0 } from "./fixtures.test-util";
import { answerRow, leaving, nextStep, progress, settlement, sideAnswers } from "./rules";

const sec = (n: number) => T0 + n * 1000;

describe("nextStep", () => {
  const here = (at: number) => ({ last_seen: iso(at) });

  it("starts the problem the first time the player looks, then just notes they're here, then times out", () => {
    expect(nextStep(state("active", here(T0), here(T0)), sec(1), true)).toEqual({ kind: "show" });
    const end = T0 + problems[0].timerMs;
    const on = state("active", { ...here(end), shown_at: iso(T0) }, here(end));
    expect(nextStep(on, end, true)).toEqual({ kind: "seen" });
    const late = state("active", { ...here(sec(100)), shown_at: iso(T0) }, here(sec(100)));
    expect(nextStep(late, sec(100), true)).toEqual({ kind: "timeout", elapsedMs: 100_000 });
  });

  it("passing by changes nothing", () => {
    expect(nextStep(state("active", here(T0), here(T0)), sec(1), false)).toEqual({ kind: "none" });
    expect(nextStep(state("active", { ...here(sec(500)), shown_at: iso(T0) }, here(sec(500))), sec(500), false)).toEqual({ kind: "none" });
  });

  it("a player gone for more than 30s drops out, the longest gone first, but only while unfinished", () => {
    expect(nextStep(state("active", here(sec(31)), here(T0)), sec(30), true).kind).toBe("show");
    const s = state("active", here(sec(5)), here(T0));
    expect(nextStep(s, sec(31), true)).toEqual({ kind: "drop", side: s.them });
    expect(nextStep(s, sec(40), true)).toEqual({ kind: "drop", side: s.them });
    const finished = state("active", here(sec(60)), { ...here(T0), current: 5 });
    expect(nextStep(finished, sec(60), true).kind).toBe("show");
  });

  it("settles once both are done, waiting for a bot's answer times", () => {
    expect(nextStep(state("active", { current: 5 }, { current: 5 }), T0, true)).toEqual({ kind: "settle" });
    const vsBot = state("active", { ...here(sec(99)), current: 5 }, { player_id: null, bot });
    expect(nextStep(vsBot, sec(99), true)).toEqual({ kind: "none" });
    expect(nextStep(vsBot, sec(100), true)).toEqual({ kind: "settle" });
  });

  it("does nothing once the match is over", () => {
    expect(nextStep(state("done", {}, {}), sec(999), true)).toEqual({ kind: "none" });
    expect(nextStep(state("cancelled", {}, {}), sec(999), true)).toEqual({ kind: "none" });
  });
});

describe("leaving", () => {
  it("is free before the first answer, 3 times a day, and a loss after", () => {
    const fresh = state("active", {}, {}, [answer(1, 0, 2)]);
    expect([0, 1, 2, 3].map((n) => leaving(fresh.m, fresh.me, n))).toEqual(["cancel", "cancel", "cancel", "forfeit"]);
    const answered = state("active", { current: 1 }, {}, [answer(0, 0, null)]);
    expect(leaving(answered.m, answered.me, 0)).toBe("forfeit");
  });
});

describe("answerRow", () => {
  const slot = problems[0];
  it("scores right, wrong and skipped answers and flags long absences only on right answers", () => {
    expect(answerRow(slot, 2, 2, 0, 0)).toMatchObject({ choice: 2, correct: true, points: 10, flagged: false });
    expect(answerRow(slot, 2, 3, 0, 20_000)).toMatchObject({ correct: false, points: -2, flagged: false });
    expect(answerRow(slot, 2, null, 1000, 0)).toMatchObject({ choice: null, correct: null, points: 0 });
    expect(answerRow(slot, 2, 2, 1000, 15_001).flagged).toBe(true);
    expect(answerRow(slot, 2, 2, 1000, 15_000).flagged).toBe(false);
  });
  it("a late answer is a skip at the full timer", () => {
    expect(answerRow(slot, 2, 2, slot.timerMs + 1, 0)).toEqual({ choice: null, correct: null, elapsed_ms: slot.timerMs, points: 0, away_ms: 0, flagged: false });
  });
});

describe("settlement", () => {
  const players = [{ id: "p0", ...START }, { id: "p1", ...START }];

  it("the higher score wins, zero-sum, and every player answer rates its problem", () => {
    const s = state("active", { current: 5 }, { current: 5 }, [answer(0, 0, null), answer(1, 0, null)]);
    s.m.answers[0] = { ...s.m.answers[0], points: 9, correct: true };
    const r = settlement(s.m, null, players, []);
    expect(r.sides.map((x) => [x.outcome, x.score, x.forfeit])).toEqual([[1, 9, false], [0, 0, false]]);
    expect(r.sides[0].rating - 1200).toBeCloseTo(1200 - r.sides[1].rating, 6);
    expect(r.templates.map((t) => t.template_id)).toEqual([problems[0].templateId]);
  });

  it("a forfeit loses whatever the score", () => {
    const s = state("active", { current: 2 }, {}, [answer(0, 0, null)]);
    s.m.answers[0] = { ...s.m.answers[0], points: 9, correct: true };
    expect(settlement(s.m, 0, players, []).sides.map((x) => [x.outcome, x.forfeit])).toEqual([[0, true], [1, false]]);
  });

  it("equal score and time is a draw", () => {
    const s = state("active", { current: 5 }, { current: 5 });
    expect(settlement(s.m, null, players, []).sides.map((x) => x.outcome)).toEqual([0.5, 0.5]);
  });

  it("against a bot: its planned answers score, it keeps its rating, and only the player rates problems", () => {
    const s = state("active", { current: 5 }, { player_id: null, bot, rating_before: 1150 }, [answer(0, 0, null)]);
    const r = settlement(s.m, null, [players[0]], []);
    expect(r.sides[1]).toMatchObject({ player_id: null, rating: 1150, outcome: 1 });
    expect(r.sides[1].score).toBeCloseTo(sideAnswers(s.m, s.them).reduce((t, a) => t + a.points, 0), 6);
    expect(r.sides[0].rating).toBeLessThan(1200);
    expect(r.templates).toHaveLength(1);
  });

  it("starts problems from their live rating, else their planned rating", () => {
    const s = state("active", { current: 5 }, { current: 5 }, [answer(0, 0, null)]);
    const live = [{ template_id: problems[0].templateId, rating: 1500, rd: 30, vol: 0.06 }];
    expect(settlement(s.m, null, players, live).templates[0].rating).toBeGreaterThan(1500);
    expect(settlement(s.m, null, players, []).templates[0].rating).toBeGreaterThan(problems[0].rating);
  });
});

describe("sideAnswers", () => {
  it("gives a player's stored answers in problem order", () => {
    const s = state("active", { current: 2 }, {}, [answer(0, 1, null), answer(1, 0, 4), answer(0, 0, 3)]);
    expect(sideAnswers(s.m, s.me).map((a) => [a.idx, a.choice, a.elapsedMs])).toEqual([[0, 3, 5000], [1, null, 5000]]);
  });

  it("gives a bot's answers as their time passes, scored like a player's, and all of them by default", () => {
    const s = state("active", {}, { player_id: null, bot });
    expect(sideAnswers(s.m, s.them, T0 + 39_999)).toHaveLength(1);
    expect(sideAnswers(s.m, s.them, T0 + 40_000)).toHaveLength(2);
    const all = sideAnswers(s.m, s.them);
    expect(all.map((a) => a.idx)).toEqual([0, 1, 2, 3, 4]);
    expect(all[0]).toMatchObject({ idx: 0, choice: bot[0].choice, correct: true, elapsedMs: 20_000 });
    expect(all[0].points).toBeCloseTo(5 * (2 - 20_000 / problems[0].timerMs), 2);
    expect(all[1].points).toBeCloseTo(-1 * (2 - 20_000 / problems[1].timerMs), 2);
  });

  it("an old bot answer with no stored choice reads as none", () => {
    const s = state("done", {}, { player_id: null, bot: [{ correct: true, elapsedMs: 1000 }] });
    expect(sideAnswers(s.m, s.them)[0].choice).toBeNull();
  });

  it("progress: a player's current problem, a bot's answers so far, a deleted account done", () => {
    const s = state("active", { current: 3 }, { player_id: null, bot });
    expect(progress(s.m, s.me, T0)).toBe(3);
    expect(progress(s.m, s.them, T0 + 61_000)).toBe(3);
    const gone = state("active", {}, { player_id: null });
    expect(progress(gone.m, gone.them, T0)).toBe(5);
  });
});
