import { afterAll, beforeEach, expect, it } from "vitest";
import { buildProblem } from "@/problems";
import { seedOf } from "@/lib/plan";
import { start } from "./fake-supabase.mjs";

const OLD = "00000000-0000-0000-0000-0000000000aa";
const A = "00000000-0000-0000-0000-000000000001";
const B = "00000000-0000-0000-0000-000000000002";
const oldProblems = JSON.stringify([{ templateId: "alg.slope", seed: 1, rating: 900, timerMs: 68571 }]);

const { db, url, stop } = await start({
  between: async (db) => {
    await db.exec(`insert into auth.users values ('${OLD}'); insert into profiles (id, username, rating, games) values ('${OLD}', 'old', 1095, 1);
      insert into matches (player_id, status, problems, bot_rating, bot, current, player_score, bot_score, outcome, rating_before, rating_after)
      values ('${OLD}', 'done', '${oldProblems}', 1136, '[{"correct": true, "elapsedMs": 5}]', 5, 2.16, 10, 0, 1200, 1095);
      insert into answers (match_id, idx, choice, correct, elapsed_ms, points) select id, 0, 4, false, 18327, -1.76 from matches;`);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = url;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
const { advance, leave, loadMatch, QUEUE_BOT_MS, record, tickQueue } = await import("@/lib/match");
const waited = (share: number) => Math.round((share * QUEUE_BOT_MS) / 1000); // seconds into the bot wait
const { history } = await import("@/lib/history");
const { matchView } = await import("@/lib/view");
afterAll(stop);

const one = async (q: string) => (await db.query<Record<string, never>>(q)).rows[0] as Record<string, unknown>;
const rating = async (id: string) => (await one(`select rating, games from profiles where id = '${id}'`)) as { rating: number; games: number };
const join = (id: string, waited = 0) =>
  db.exec(`insert into queue (player_id, rating, joined_at) select id, rating, now() - interval '${waited} seconds' from profiles where id = '${id}'`);
const matchOf = async (id: string) => {
  const r = await tickQueue(id);
  if (!r || !("matchId" in r)) throw new Error(`no match: ${JSON.stringify(r)}`);
  return r.matchId;
};
async function pair() {
  await join(A);
  await join(B);
  const id = await matchOf(A);
  expect(await matchOf(B)).toBe(id);
  return id;
}
async function play(id: string, player: string, right: boolean, problems = 5) {
  for (let i = 0; i < problems; i++) {
    const s = (await advance(id, player))!;
    const slot = s.m.problems[s.me.current];
    const { answerIndex } = buildProblem(slot.templateId, seedOf(slot, s.me.side));
    await record(s.m, s.me, right ? answerIndex : (answerIndex + 1) % 6, 1000, 0);
  }
  return (await advance(id, player))!;
}
const gone = (id: string, player: string, seconds: number) =>
  db.exec(`update match_players set last_seen = now() - interval '${seconds} seconds' where match_id = '${id}' and player_id = '${player}'`);

beforeEach(async () => {
  await db.exec(`delete from queue; delete from matches; delete from template_ratings; delete from profiles where id <> '${OLD}';
    insert into auth.users values ('${A}'), ('${B}') on conflict do nothing;
    insert into profiles (id, username) values ('${A}', 'alice'), ('${B}', 'bob');`);
});

// first on purpose: the other tests clear the matches table
const migrated = await history(OLD, true);
it("the migration keeps old matches", () => {
  expect(migrated).toMatchObject([{ opponent: "Bot", outcome: 0, score: 2.16, theirScore: 10, ratingBefore: 1200, ratingAfter: 1095 }]);
});

it("pairs two players and settles once both finish, zero-sum and once only", async () => {
  const id = await pair();
  expect((await play(id, A, true)).m.status).toBe("active"); // waits for B
  const end = await play(id, B, false);
  expect(end.m.status).toBe("done");
  expect([end.them.outcome, end.me.outcome]).toEqual([1, 0]);
  const [a, b] = [await rating(A), await rating(B)];
  expect(a.rating).toBeGreaterThan(1200);
  expect(a.rating - 1200).toBeCloseTo(1200 - b.rating, 6);
  await advance(id, A);
  expect(await rating(A)).toEqual(a);
  expect(a.games).toBe(1);
  expect((await one("select count(*)::int as n from template_ratings")).n).toBe(new Set(end.m.problems.map((p) => p.templateId)).size);
});

it("only pairs within range: ±100 at first, widening to ±300 by the time a bot comes", async () => {
  await db.exec(`update profiles set rating = 1450 where id = '${B}'`);
  await join(A);
  await join(B);
  expect(await tickQueue(A)).toHaveProperty("waitedMs");
  await db.exec(`update queue set joined_at = now() - interval '${waited(0.85)} seconds' where player_id = '${A}'`); // ±270
  expect(await tickQueue(A)).toHaveProperty("matchId");
});

it("gives a bot after the wait, not before, and ignores players who closed the queue page", async () => {
  await join(B);
  await db.exec("update queue set seen_at = now() - interval '1 minute'");
  await join(A, waited(0.9));
  expect(await tickQueue(A)).toHaveProperty("waitedMs");
  await db.exec(`update queue set joined_at = now() - interval '${waited(1) + 1} seconds' where player_id = '${A}'`);
  const m = (await loadMatch(await matchOf(A)))!;
  expect(m.sides[1].bot).toHaveLength(5);
  m.sides[1].bot!.forEach((b, i) => {
    const { answerIndex } = buildProblem(m.problems[i].templateId, seedOf(m.problems[i], 1));
    expect(b.choice).toBeGreaterThanOrEqual(0);
    expect(b.choice).toBeLessThan(6);
    expect(b.choice === answerIndex).toBe(b.correct);
  });
  expect(m.sides[1].rating_before).toBeLessThanOrEqual(1200);
  // the match isn't settled until the bot is done too
  expect((await play(m.id, A, true)).m.status).toBe("active");
  await db.exec("update matches set started_at = now() - interval '1 hour'");
  expect((await advance(m.id, A))!.m.status).toBe("done");
});

it("dropping out for 30s before answering cancels the match for free, 3 times a day", async () => {
  for (let i = 0; i < 4; i++) {
    const id = await pair();
    await advance(id, A);
    await gone(id, B, 29);
    expect((await advance(id, A))!.m.status).toBe("active");
    await gone(id, B, 31);
    expect((await advance(id, A))!.m.status).toBe(i < 3 ? "cancelled" : "done");
    if (i < 3) expect(await rating(A)).toEqual({ rating: 1200, games: 0 });
  }
  expect((await rating(B)).rating).toBeLessThan(1200);
  expect((await rating(A)).rating).toBeGreaterThan(1200);
});

it("dropping out after an answer is a loss, even when ahead and even when the dropper looks first", async () => {
  const id = await pair();
  await play(id, B, true, 2);
  await gone(id, B, 40);
  await gone(id, A, 35);
  const s = (await advance(id, B))!;
  expect([s.m.status, s.me.forfeit, s.me.outcome, s.them.outcome]).toEqual(["done", true, 0, 1]);
});

it("finishing and closing the page is never a drop-out", async () => {
  const id = await pair();
  await play(id, A, true);
  await gone(id, A, 500);
  expect((await play(id, B, false)).them.outcome).toBe(1);
});

it("passing by on the home page neither starts a problem nor counts as rejoining", async () => {
  const id = await pair();
  await gone(id, A, 20);
  const before = await one(`select last_seen, shown_at from match_players where player_id = '${A}'`);
  await advance(id, A, false);
  expect(await one(`select last_seen, shown_at from match_players where player_id = '${A}'`)).toEqual(before);
});

it("skips a problem whose timer ran out and shows the next one", async () => {
  const id = await pair();
  await advance(id, A);
  await db.exec(`update match_players set shown_at = now() - interval '10 minutes' where player_id = '${A}'`);
  const s = (await advance(id, A))!;
  expect(s.me.current).toBe(1);
  expect(s.me.shown_at).not.toBeNull();
  expect(s.m.answers).toMatchObject([{ choice: null, points: 0 }]);
});

it("quitting by hand follows the same rule, and outsiders see nothing", async () => {
  const id = await pair();
  expect(await advance(id, OLD)).toBeNull();
  const s = await play(id, A, true, 1);
  await leave(s.m, s.me);
  expect((await advance(id, A))!.me).toMatchObject({ forfeit: true, outcome: 0 });
});

it("anonymous matches don't give the player away on either profile", async () => {
  await db.exec(`update profiles set anonymous = true where id = '${A}'`);
  const id = await pair();
  await play(id, A, true);
  await play(id, B, false);
  expect((await history(B, false))[0].opponent).toBe("Anonymous");
  expect(await history(A, false)).toEqual([]);
  expect((await history(A, true))[0].opponent).toBe("bob");
});

it("coming back to a queue left long ago starts over instead of giving an instant bot", async () => {
  await join(A, 600);
  await db.exec(`update queue set seen_at = now() - interval '5 minutes'`);
  expect(await tickQueue(A)).toBeNull();
  expect(await one("select count(*)::int as n from queue")).toEqual({ n: 0 });
  expect(await one("select count(*)::int as n from matches")).toEqual({ n: 0 });
});

it("a player taken by the opponent's tick learns of the match, not that they left the queue", async () => {
  const id = await pair(); // B's queue row was deleted by A's tick; B's next tick must still find the match
  await db.exec(`delete from queue`);
  expect(await tickQueue(B)).toEqual({ matchId: id });
});

it("the view leaks no answers at any point of a real match, then shows them all", async () => {
  const id = await pair();
  const leaks = /answerIndex|choice|correct|points|score/;
  for (let i = 0; i < 5; i++) {
    for (const p of [A, B]) expect(JSON.stringify(matchView((await advance(id, p))!, Date.now(), null))).not.toMatch(leaks);
    await play(id, A, true, 1);
    await play(id, B, false, 1);
  }
  const v = matchView((await advance(id, A))!, Date.now(), "bob");
  expect(v.result!.rows.map((r) => r.choice === r.answerIndex)).toEqual([true, true, true, true, true]);
  expect(v.result!.rows.every((r) => r.theirs?.correct === false)).toBe(true);
});

it("each player gets their own numbers, scored against their own answer", async () => {
  const id = await pair();
  const m = (await loadMatch(id))!;
  expect(m.problems.every((p) => "seeds" in p && p.seeds[0] !== p.seeds[1])).toBe(true);
  const b = await play(id, B, true);
  expect(b.m.answers.filter((a) => a.side === 1).map((a) => a.correct)).toEqual([true, true, true, true, true]);
});
