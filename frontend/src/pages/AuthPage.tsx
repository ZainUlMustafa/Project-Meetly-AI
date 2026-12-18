import { useEffect, useState, type FormEvent } from "react";
import { AudioLines, LoaderCircle } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";

type Props = {
  client: SupabaseClient | null;
  initialError: string;
};

export default function AuthPage({ client, initialError }: Props) {
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const [notice, setNotice] = useState("");

  useEffect(() => setError(initialError), [initialError]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!client) {
      setError("Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.local first.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (mode === "sign-up") {
        const { data, error: signUpError } = await client.auth.signUp({ email, password });
        if (signUpError) throw signUpError;
        if (!data.session) {
          setNotice("Check your email to confirm your account, then sign in.");
        }
      } else {
        const { error: signInError } = await client.auth.signInWithPassword({ email, password });
        if (signInError) throw signInError;
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand">
          <span className="brand-mark"><AudioLines size={19} strokeWidth={2.5} /></span>
          <span>meetly<span className="brand-period">.</span></span>
        </div>
        <span className="eyebrow">PRIVATE MEETING WORKSPACE</span>
        <h1>{mode === "sign-up" ? "Create your account" : "Welcome back"}</h1>
        <p>Sign in to securely access your meeting transcripts and insights.</p>
        {!client && <div className="auth-error" role="alert">Configure the Supabase URL and public anon key to connect this app.</div>}
        {error && <div className="auth-error" role="alert">{error}</div>}
        {notice && <div className="auth-notice" role="status">{notice}</div>}
        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          <label>
            <span>Email</span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label>
            <span>Password</span>
            <input
              type="password"
              autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
              minLength={6}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          <button className="primary-button auth-submit" type="submit" disabled={busy || !client}>
            {busy
              ? <><LoaderCircle size={16} className="spin" /> Please wait…</>
              : mode === "sign-up" ? "Create account" : "Sign in"}
          </button>
        </form>
        <div className="auth-switch">
          {mode === "sign-up" ? "Already have an account?" : "New to Meetly?"}
          <button onClick={() => {
            setMode(mode === "sign-up" ? "sign-in" : "sign-up");
            setError("");
            setNotice("");
          }}>
            {mode === "sign-up" ? "Sign in" : "Create account"}
          </button>
        </div>
      </section>
    </main>
  );
}
