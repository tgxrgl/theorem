"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { joinQueue, leaveQueue, pollQueue } from "@/app/actions";

export function Queue() {
  const router = useRouter();
  const [waitedMs, setWaitedMs] = useState(0);
  const [state, setState] = useState<"waiting" | "offline" | "gone">("waiting");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const tick = async () => {
      try {
        const r = await pollQueue();
        if (stopped) return;
        if (!r) return setState("gone");
        if ("matchId" in r) return router.replace(`/match/${r.matchId}`);
        setWaitedMs(r.waitedMs);
        setState("waiting");
      } catch {
        if (stopped) return;
        setState("offline");
      }
      timer = setTimeout(tick, 2000);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [router]);

  if (state === "gone") {
    return (
      <form action={joinQueue} className="card space-y-4 text-center">
        <p>You&apos;re not in the queue.</p>
        <button className="btn">Play ranked</button>
      </form>
    );
  }
  const s = Math.floor(waitedMs / 1000);
  return (
    <section className="card space-y-4 text-center">
      <h1 className="text-2xl font-extrabold">Finding an opponent…</h1>
      <p className="text-3xl font-extrabold tabular-nums">
        {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
      </p>
      <p role="status" className="text-muted">
        {state === "offline" ? "Connection trouble. Still trying…" : "Looking near your rating first, then wider. This takes 2 minutes at most."}
      </p>
      <form action={leaveQueue}>
        <button className="btn-quiet">Cancel</button>
      </form>
    </section>
  );
}
