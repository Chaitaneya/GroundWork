import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ApiError, forgotPassword } from "../api";
import AuthShell from "../components/AuthShell";
import Button from "../components/Button";
import Field from "../components/Field";
import { useTitle } from "../title";

export default function ForgotPasswordPage() {
  useTitle("Reset your password");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await forgotPassword(email.trim());
      // The same message whether or not the address has an account, so this
      // page can't be used to find out who does.
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The server didn’t answer. Try again in a minute.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={sent ? "Check your inbox." : "Reset your password."}
      subtitle={sent ? `If ${email} has an account, a link is on its way. It works for 30 minutes.` : "We’ll email you a link to pick a new one."}
      footer={
        <Link to="/login" className="link">
          Back to sign in
        </Link>
      }
    >
      {sent ? (
        <Button variant="quiet" onClick={() => setSent(false)} className="w-full">
          Use another address
        </Button>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Email">
            <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="field" />
          </Field>
          {error && <p role="alert" className="text-ui text-bad">{error}</p>}
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "Sending" : "Send the link"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
