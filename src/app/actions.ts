"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PROBLEMS_PER_MATCH } from "@/lib/game";
import { activeMatchId, advance, leave, must, record, tickQueue, type MatchState } from "@/lib/match";
import { admin, currentUser, userClient } from "@/lib/supabase";
import { matchView, opponentAccount, type MatchView } from "@/lib/view";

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

/** The match as this player may see it. Only the opponent's username needs the database. */
async function view(state: MatchState): Promise<MatchView> {
  const id = opponentAccount(state);
  const username = id && must(await admin().from("profiles").select("username").eq("id", id).maybeSingle())?.username;
  return matchView(state, Date.now(), username ?? null);
}

export async function getMatch(id: string): Promise<MatchView | null> {
  const user = await requireUser();
  const state = await advance(id, user.id);
  return state && view(state);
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
