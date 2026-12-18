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
      <p role="status" className="card text-center">
        Check your email and open the sign-in link in this browser.
      </p>
    );
  }
  return (
    <section className="card space-y-4">
    <form action={signIn} className="space-y-4">
      <h1 className="text-2xl font-extrabold">Sign in</h1>
      <label className="block space-y-2">
        <span className="block text-muted">We&apos;ll email you a sign-in link. No password needed.</span>
        <input name="email" type="email" required autoComplete="email" className="field" placeholder="you@example.com" />
      </label>
      {typeof error === "string" && errors[error] && (
        <p role="alert" className="font-semibold text-coral-dark">{errors[error]}</p>
      )}
      <button className="btn">Email me a link</button>
    </form>
    {(await googleEnabled()) && (
      <form action={signInWithGoogle}>
        <button className="btn-quiet">Continue with Google</button>
      </form>
    )}
    </section>
  );
}
