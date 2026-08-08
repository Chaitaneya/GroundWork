import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, changePassword, deleteAccount, updateProfile } from "../api";
import { useAuth } from "../auth";
import Button from "../components/Button";
import PasswordInput from "../components/PasswordInput";
import { useToast } from "../components/Toast";

export default function SettingsPage() {
  const { user, refreshUser, signOut } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState(user?.display_name ?? "");
  const [savingName, setSavingName] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);

  const [deleting, setDeleting] = useState(false);

  async function onSaveName(e: FormEvent) {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) return;
    setSavingName(true);
    try {
      await updateProfile(trimmed);
      await refreshUser();
      toast.success("Display name updated");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not update your name");
    } finally {
      setSavingName(false);
    }
  }

  async function onChangePassword(e: FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error("New passwords don't match");
      return;
    }
    setChangingPassword(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password changed");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not change your password");
    } finally {
      setChangingPassword(false);
    }
  }

  async function onDeleteAccount() {
    if (!confirm("Delete your account? This permanently removes every subject, topic, document, and card you own — there is no undo.")) {
      return;
    }
    if (!confirm("Really delete your account? This is your last chance to back out.")) {
      return;
    }
    setDeleting(true);
    try {
      await deleteAccount();
      signOut();
      navigate("/");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not delete your account");
      setDeleting(false);
    }
  }

  return (
    <div className="max-w-xl space-y-8">
      <h2 className="text-xl font-semibold text-ink">Settings</h2>

      <section className="card p-5">
        <h3 className="font-semibold text-ink">Profile</h3>
        <p className="mt-0.5 text-xs text-dust/80">{user?.email}</p>
        <form onSubmit={onSaveName} className="mt-4 flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-sm font-medium text-chalk">Display name</span>
            <input
              required
              maxLength={100}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg border border-edge px-3 py-2 focus:border-blue/60 focus:outline-none"
            />
          </label>
          <Button type="submit" disabled={savingName || displayName.trim() === user?.display_name}>
            {savingName ? "Saving…" : "Save"}
          </Button>
        </form>
      </section>

      <section className="card p-5">
        <h3 className="font-semibold text-ink">Change password</h3>
        <form onSubmit={onChangePassword} className="mt-4 space-y-3">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-chalk">Current password</span>
            <PasswordInput value={currentPassword} onChange={setCurrentPassword} autoComplete="current-password" />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-chalk">New password</span>
            <PasswordInput value={newPassword} onChange={setNewPassword} minLength={8} autoComplete="new-password" />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-chalk">Confirm new password</span>
            <PasswordInput value={confirmPassword} onChange={setConfirmPassword} minLength={8} autoComplete="new-password" />
          </label>
          <Button type="submit" disabled={changingPassword}>
            {changingPassword ? "Changing…" : "Change password"}
          </Button>
        </form>
      </section>

      <section className="card p-5">
        <h3 className="font-semibold text-ink">Session</h3>
        <Button variant="quiet" onClick={signOut} className="mt-4 !py-2 !text-sm">
          Sign out
        </Button>
      </section>

      <section className="card !border-rule/30 p-5">
        <h3 className="font-semibold text-[#B4231F]">Danger zone</h3>
        <p className="mt-1 text-sm text-dust">
          Permanently delete your account and everything in it — subjects, topics, documents,
          notes, flashcards, and quizzes. This cannot be undone.
        </p>
        <Button variant="danger" onClick={onDeleteAccount} disabled={deleting} className="mt-4 !py-2 !text-sm">
          {deleting ? "Deleting…" : "Delete account"}
        </Button>
      </section>
    </div>
  );
}
