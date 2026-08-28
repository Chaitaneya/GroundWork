import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ApiError, forgotPassword } from "../api";
import AuthShell from "../components/AuthShell";
import Button from "../components/Button";

export default function ForgotPasswordPage() {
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
      // Same confirmation whether or not the email has an account — the
      // backend never reveals that, so neither does this page.
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach the server");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle={sent ? "Check your inbox" : "We'll email you a link"}
      footer={
        <Link to="/login" className="font-medium text-blue hover:underline">
          Back to sign in
        </Link>
      }
    >
      {sent ? (
        <p className="text-sm leading-relaxed text-chalk">
          If an account exists for <span className="font-medium text-ink">{email}</span>, we've
          sent a link to reset the password. It expires in 30 minutes.
        </p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-chalk">Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-edge px-3 py-2 focus:border-blue/60 focus:outline-none"
            />
          </label>
          {error && <p className="text-sm text-[#B4231F]">{error}</p>}
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "Sending…" : "Send reset link"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
