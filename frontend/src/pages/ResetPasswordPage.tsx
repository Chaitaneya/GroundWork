import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ApiError, resetPassword } from "../api";
import { useAuth } from "../auth";
import AuthShell from "../components/AuthShell";
import Button from "../components/Button";
import Field from "../components/Field";
import PasswordInput from "../components/PasswordInput";
import { useToast } from "../components/Toast";
import { useTitle } from "../title";

const signIn = (
  <Link to="/login" className="link">
    Back to sign in
  </Link>
);

export default function ResetPasswordPage() {
  useTitle("A new password");
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get("token") ?? "");
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The token can change your password, so take it out of the address bar and
  // the browser history.
  useEffect(() => void navigate("/reset-password", { replace: true }), [navigate]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await resetPassword(token, password);
      signOut(); // the change ended every sign-in, also the one here
      toast.success("Password changed. Sign in with the new one.");
      navigate("/login");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The server didn’t answer. Try again in a minute.");
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <AuthShell title="This link is cut short." subtitle="Copy the whole link from the email, or ask for a new one." footer={signIn}>
        <Button href="/forgot-password" className="w-full">Send a new link</Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Pick a new password." subtitle="Then sign in with it." footer={signIn}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="New password" hint="8 characters or more">
          <PasswordInput value={password} onChange={setPassword} minLength={8} autoComplete="new-password" />
        </Field>
        {error && <p role="alert" className="text-ui text-bad">{error}</p>}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Saving" : "Save new password"}
        </Button>
      </form>
    </AuthShell>
  );
}
