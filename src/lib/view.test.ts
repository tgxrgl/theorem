import { describe, expect, it } from "vitest";
import { buildProblem } from "@/problems";
import { timerMs } from "./game";
import { progress, sideAnswers, type AnswerRow, type MatchData, type MatchState, type SideRow } from "./match";
import { matchView, opponentAccount } from "./view";

const T0 = Date.parse("2026-12-18T12:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();
const ids = ["alg.linear-one-side", "alg.slope", "alg.arithmetic-sequence", "alg.slope", "alg.linear-one-side"];
const problems = ids.map((templateId, i) => ({ templateId, seed: 100 + i, rating: 800 + 100 * i, timerMs: timerMs(800 + 100 * i) }));

const side = (n: number, over: Partial<SideRow> = {}): SideRow => ({
  match_id: "m", side: n, player_id: `p${n}`, bot: null, anonymous: false, started_at: iso(T0), active: true, current: 0,
  shown_at: null, last_seen: iso(T0), rating_before: 1200 + n, rating_after: null, score: null, outcome: null, forfeit: false, ...over,
});
const answer = (s: number, idx: number, choice: number | null): AnswerRow => {
  const correct = choice === null ? null : choice === buildProblem(problems[idx].templateId, problems[idx].seed).answerIndex;
  return { side: s, idx, choice, correct, elapsed_ms: 5000, points: correct ? 9 : correct === false ? -1.8 : 0 };
};
const state = (status: MatchData["status"], me: Partial<SideRow>, them: Partial<SideRow>, answers: AnswerRow[] = []): MatchState => {
  const m: MatchData = { id: "m", status, problems, started_at: iso(T0), sides: [side(0, me), side(1, them)], answers };
  return { m, me: m.sides[0], them: m.sides[1] };
};
const bot = problems.map((p, i) => ({ correct: i % 2 === 0, elapsedMs: 20_000, choice: i % 2 === 0 ? buildProblem(p.templateId, p.seed).answerIndex : 0 }));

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
