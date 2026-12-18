import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import AuthPage from "./pages/AuthPage";
import WorkspacePage from "./pages/WorkspacePage";
import { supabase } from "./services/supabase";

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let active = true;
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      setAuthError(error?.message ?? "");
      setUser(data.session?.user ?? null);
      setAuthLoading(false);
    }).catch((error: unknown) => {
      if (!active) return;
      setAuthError(error instanceof Error ? error.message : "Unable to read your session.");
      setAuthLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) setAuthError("");
      setUser(session?.user ?? null);
      setAuthLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  if (authLoading) {
    return <div className="auth-loading"><LoaderCircle size={22} className="spin" />Checking your session…</div>;
  }
  if (!supabase || !user) return <AuthPage client={supabase} initialError={authError} />;
  return <WorkspacePage user={user} />;
}
