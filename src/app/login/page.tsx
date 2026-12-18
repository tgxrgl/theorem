import { signIn, signInWithGoogle } from "../actions";

const errors: Record<string, string> = {
  email: "That doesn't look like an email address.",
  send: "Couldn't send the link. Wait a minute and try again.",
  link: "That sign-in didn't work. Open the link in the same browser you asked for it from, or try again.",
};

/** The button appears by itself once Google is switched on in the Supabase dashboard. */
async function googleEnabled() {
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
  }).catch(() => null);
  return !!res?.ok && !!(await res.json()).external?.google;
}

export default async function Login({ searchParams }: PageProps<"/login">) {
  const { sent, error } = await searchParams;
  if (sent) {
    return (
      <section role="status" className="card mx-auto mt-6 max-w-md space-y-2">
        <h1 className="text-3xl font-extrabold tracking-tight">Check your email</h1>
        <p className="text-muted">Open the sign-in link in this browser.</p>
      </section>
    );
  }
  return (
    <section className="card mx-auto mt-6 max-w-md space-y-5">
    <form action={signIn} className="space-y-5">
      <h1 className="text-3xl font-extrabold tracking-tight">Sign in</h1>
      <label className="block space-y-2">
        <span className="block text-muted">We&apos;ll email you a sign-in link. No password needed.</span>
        <input name="email" type="email" required autoComplete="email" className="field" placeholder="you@example.com" />
      </label>
      {typeof error === "string" && errors[error] && (
        <p role="alert" className="font-semibold text-coral-dark">{errors[error]}</p>
      )}
      <button className="btn w-full">Email me a link</button>
    </form>
    {(await googleEnabled()) && (
      <form action={signInWithGoogle}>
        <button className="btn-quiet w-full border-2 border-sage/60">Continue with Google</button>
      </form>
    )}
    </section>
  );
}
