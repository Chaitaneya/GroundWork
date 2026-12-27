import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ApiError, registerUser } from "../api";
import { SlowNote, useAuth } from "../auth";
import AuthShell from "../components/AuthShell";
import Button from "../components/Button";
import Field from "../components/Field";
import GoogleSignInButton from "../components/GoogleSignInButton";
import PasswordInput from "../components/PasswordInput";
import { useTitle } from "../title";

export default function RegisterPage() {
  useTitle("Create an account");
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await registerUser(email, password, displayName);
      await signIn(email, password);
      navigate("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The server didn’t answer. It may be waking up, so try again in a minute.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="Keep what you study."
      subtitle="An account saves your files and brings cards back when you’re about to forget them. Free."
      footer={
        <>
          Already have one?{" "}
          <Link to="/login" className="link">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Name">
          <input required maxLength={100} autoComplete="name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="field" />
        </Field>
        <Field label="Email">
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="field" />
        </Field>
        {/* One box with a Show button. Typing it twice adds work and no safety. */}
        <Field label="Password" hint="8 characters or more">
          <PasswordInput value={password} onChange={setPassword} minLength={8} autoComplete="new-password" />
        </Field>
        {error && <p role="alert" className="text-ui text-bad">{error}</p>}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Creating your account" : "Create account"}
        </Button>
        {busy && <SlowNote />}
      </form>
      <GoogleSignInButton />
    </AuthShell>
  );
}
