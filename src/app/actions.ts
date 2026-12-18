"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { buildProblem } from "@/problems";
import { points, PROBLEMS_PER_MATCH } from "@/lib/game";
import { activeMatchId, advance, leave, must, progress, record, tickQueue, type MatchData, type SideRow } from "@/lib/match";
import { admin, currentUser, userClient } from "@/lib/supabase";
import { mathToHtml, texToHtml } from "@/lib/tex";

async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}

// ---------- auth & profile ----------

const callbackUrl = async () => `${(await headers()).get("origin")}/auth/callback`;

export async function signIn(form: FormData) {
  const email = String(form.get("email") ?? "").trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) redirect("/login?error=email");
  const { error } = await (await userClient()).auth.signInWithOtp({ email, options: { emailRedirectTo: await callbackUrl() } });
  redirect(error ? "/login?error=send" : "/login?sent=1");
}

export async function signInWithGoogle() {
  const { data } = await (await userClient()).auth.signInWithOAuth({ provider: "google", options: { redirectTo: await callbackUrl() } });
  redirect(data.url ?? "/login?error=link");
}

export async function signOut() {
  await (await userClient()).auth.signOut();
  redirect("/");
}

export async function setUsername(form: FormData) {
  const user = await requireUser();
  const username = String(form.get("username") ?? "").trim();
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) redirect("/?error=format");
  const { error } = await admin().from("profiles").insert({ id: user.id, username });
  if (error) redirect(error.code === "23505" ? "/?error=taken" : "/?error=unknown");
  redirect("/");
}

export async function setAnonymous(anonymous: boolean) {
  const user = await requireUser();
  must(await admin().from("profiles").update({ anonymous }).eq("id", user.id));
  revalidatePath("/");
}

// ---------- queue ----------

export async function joinQueue() {
  const user = await requireUser();
  const db = admin();
  const profile = must(await db.from("profiles").select("rating").eq("id", user.id).maybeSingle());
  if (!profile) redirect("/");

  // one match at a time: also blocks queueing while the last result is pending (spec §1)
  const active = await activeMatchId(user.id);
  if (active) {
    await advance(active, user.id, false);
    if (await activeMatchId(user.id)) redirect(`/match/${active}`);
  }
  const now = new Date().toISOString();
  must(await db.from("queue").upsert({ player_id: user.id, rating: profile.rating, joined_at: now, seen_at: now }));
  redirect("/play");
}

export async function pollQueue() {
  return tickQueue((await requireUser()).id);
}

export async function leaveQueue() {
  const user = await requireUser();
  must(await admin().from("queue").delete().eq("player_id", user.id));
  redirect("/");
}

// ---------- match ----------

export type MatchView = {
  status: MatchData["status"];
  current: number;
  total: number;
  opponent: { name: string; rating: number | null; progress: number };
  problem: { idx: number; html: string; options: string[]; timerMs: number; remainingMs: number } | null;
  result: {
    outcome: number;
    youLeft: boolean;
    theyLeft: boolean;
    vsBot: boolean;
    yourScore: number;
    theirScore: number;
    ratingBefore: number;
    ratingAfter: number;
    rows: {
      html: string;
      options: string[];
      answerIndex: number;
      choice: number | null;
      points: number;
      elapsedMs: number;
      theirs: { choice: number | null; correct: boolean | null; points: number } | null; // null: never got to it
    }[];
  } | null;
};

/** What this player may see. Right answers and the opponent's results only appear once the match is done. */
async function describe({ m, me, them }: { m: MatchData; me: SideRow; them: SideRow }): Promise<MatchView> {
  const done = m.status === "done";
  let name = done && them.bot ? "Bot" : "Anonymous";
  const known = !them.bot && !them.anonymous && them.player_id;
  if (known) name = must(await admin().from("profiles").select("username").eq("id", known).maybeSingle())?.username ?? name;

  const view: MatchView = {
    status: m.status,
    current: me.current,
    total: PROBLEMS_PER_MATCH,
    opponent: { name, rating: known ? them.rating_before : null, progress: progress(m, them) },
    problem: null,
    result: null,
  };
  const render = (i: number) => {
    const p = buildProblem(m.problems[i].templateId, m.problems[i].seed);
    return { html: texToHtml(p.tex), options: p.options.map(mathToHtml), answerIndex: p.answerIndex };
  };

  if (m.status === "active" && me.current < PROBLEMS_PER_MATCH && me.shown_at) {
    const { html, options } = render(me.current);
    const { timerMs } = m.problems[me.current];
    const remainingMs = Math.max(0, timerMs - (Date.now() - Date.parse(me.shown_at)));
    view.problem = { idx: me.current, html, options, timerMs, remainingMs };
  }
  if (done) {
    view.result = {
      outcome: me.outcome!,
      youLeft: me.forfeit,
      theyLeft: them.forfeit,
      vsBot: !!them.bot,
      yourScore: me.score!,
      theirScore: them.score!,
      ratingBefore: me.rating_before,
      ratingAfter: me.rating_after ?? me.rating_before,
      rows: m.problems.map((slot, i) => {
        const mine = m.answers.find((a) => a.side === me.side && a.idx === i);
        const answer = m.answers.find((a) => a.side === them.side && a.idx === i);
        const bot = them.bot?.[i];
        return {
          ...render(i),
          choice: mine?.choice ?? null,
          points: mine?.points ?? 0,
          elapsedMs: mine?.elapsed_ms ?? 0,
          theirs: bot
            ? { choice: bot.choice ?? null, correct: bot.correct, points: points(bot.correct, bot.elapsedMs, slot.timerMs) }
            : answer
              ? { choice: answer.choice, correct: answer.correct, points: answer.points }
              : null,
        };
      }),
    };
  }
  return view;
}

export async function getMatch(id: string): Promise<MatchView | null> {
  const user = await requireUser();
  const state = await advance(id, user.id);
  return state && describe(state);
}

export async function submitAnswer(id: string, idx: number, choice: number | null, awayMs: number): Promise<MatchView | null> {
  const user = await requireUser();
  const valid = choice === null || (Number.isInteger(choice) && choice >= 0 && choice < 6);
  const state = await advance(id, user.id);
  if (valid && state?.m.status === "active" && state.me.current === idx && state.me.shown_at) {
    const elapsed = Date.now() - Date.parse(state.me.shown_at);
    const away = Number.isFinite(awayMs) ? Math.min(Math.max(0, Math.round(awayMs)), elapsed) : 0;
    await record(state.m, state.me, choice, elapsed, away);
  }
  return getMatch(id);
}

export async function leaveMatch(id: string) {
  const user = await requireUser();
  const state = await advance(id, user.id);
  // finished: leaving is fine, the result arrives later
  if (!state || state.m.status !== "active" || state.me.current >= PROBLEMS_PER_MATCH) redirect("/");
  await leave(state.m, state.me);
  redirect(`/match/${id}`);
}
