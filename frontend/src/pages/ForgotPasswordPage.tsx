import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ApiError, forgotPassword } from "../api";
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
    <main className="flex min-h-screen items-center justify-center bg-transparent px-4">
      <div className="w-full max-w-sm">
        <h1 className="mb-1 text-center text-2xl font-bold text-ink">Groundwork</h1>
        <p className="mb-6 text-center text-dust">Reset your password</p>
        {sent ? (
          <div className="card space-y-4 p-6 text-center">
            <p className="text-sm text-chalk">
              If an account exists for <span className="font-medium text-ink">{email}</span>,
              we've sent a link to reset the password. It expires in 30 minutes.
            </p>
            <Link to="/login" className="text-sm font-medium text-blue hover:underline">
              Back to sign in
            </Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="card space-y-4 p-6">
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
        <p className="mt-4 text-center text-sm text-dust">
          <Link to="/login" className="font-medium text-blue hover:underline">
            Back to sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
