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
      <form action={joinQueue} className="card mx-auto mt-6 max-w-md space-y-5">
        <p className="text-lg">You&apos;re not in the queue.</p>
        <button className="btn">Play ranked</button>
      </form>
    );
  }
  const s = Math.floor(waitedMs / 1000);
  return (
    <section className="card mx-auto mt-6 max-w-md space-y-6 text-center">
      <h1 className="text-3xl font-extrabold tracking-tight">Finding an opponent…</h1>
      <div className="relative mx-auto grid size-40 place-items-center">
        <span aria-hidden="true" className="absolute inset-0 rounded-full border-4 border-sage/40" />
        <span aria-hidden="true" className="absolute inset-0 animate-spin rounded-full border-4 border-transparent border-t-leaf [animation-duration:2.4s]" />
        <p className="text-5xl font-extrabold tabular-nums">
          {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
        </p>
      </div>
      <p role="status" className="text-muted">
        {state === "offline" ? "Connection trouble. Still trying…" : "You're in the queue."}
      </p>
      <form action={leaveQueue}>
        <button className="btn-quiet">Cancel</button>
      </form>
    </section>
  );
}
