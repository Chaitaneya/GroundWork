import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError, resetPassword } from "../api";
import AuthShell from "../components/AuthShell";
import Button from "../components/Button";
import PasswordInput from "../components/PasswordInput";
import { useToast } from "../components/Toast";

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const navigate = useNavigate();
  const toast = useToast();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mismatch = confirm.length > 0 && confirm !== password;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError("Passwords do not match");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await resetPassword(token, password);
      toast.success("Password reset — sign in with your new password.");
      navigate("/login");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach the server");
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <AuthShell
        title="This link is incomplete"
        subtitle="It's missing its reset token"
        footer={
          <Link to="/login" className="font-medium text-blue hover:underline">
            Back to sign in
          </Link>
        }
      >
        <div className="space-y-4 text-center">
          <p className="text-sm leading-relaxed text-chalk">
            Copy the link straight from the email, or request a new one.
          </p>
          <Link
            to="/forgot-password"
            className="inline-block text-sm font-medium text-blue hover:underline"
          >
            Request a new link
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Then sign in with it"
      footer={
        <Link to="/login" className="font-medium text-blue hover:underline">
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-chalk">
            New password <span className="font-normal text-dust/80">(min 8 characters)</span>
          </span>
          <PasswordInput
            value={password}
            onChange={setPassword}
            minLength={8}
            autoComplete="new-password"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-chalk">Confirm password</span>
          <PasswordInput
            value={confirm}
            onChange={setConfirm}
            minLength={8}
            autoComplete="new-password"
          />
          {mismatch && <p className="mt-1 text-sm text-[#B4231F]">Passwords do not match</p>}
        </label>
        {error && <p className="text-sm text-[#B4231F]">{error}</p>}
        <Button type="submit" disabled={busy || mismatch} className="w-full">
          {busy ? "Resetting…" : "Reset password"}
        </Button>
      </form>
    </AuthShell>
  );
}
