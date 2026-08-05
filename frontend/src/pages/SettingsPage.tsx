import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, changePassword, deleteAccount, updateProfile } from "../api";
import { useAuth } from "../auth";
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

      <section className="rounded-xl border border-edge bg-lamp p-5 shadow-sm">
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
          <button
            type="submit"
            disabled={savingName || displayName.trim() === user?.display_name}
            className="rounded-lg bg-blue px-4 py-2 font-medium text-white hover:bg-bluedark disabled:opacity-50"
          >
            {savingName ? "Saving…" : "Save"}
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-edge bg-lamp p-5 shadow-sm">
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
          <button
            type="submit"
            disabled={changingPassword}
            className="rounded-lg bg-blue px-4 py-2 font-medium text-white hover:bg-bluedark disabled:opacity-50"
          >
            {changingPassword ? "Changing…" : "Change password"}
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-edge bg-lamp p-5 shadow-sm">
        <h3 className="font-semibold text-ink">Session</h3>
        <button onClick={signOut} className="btn-quiet mt-4 px-4 py-2 text-sm">
          Sign out
        </button>
      </section>

      <section className="rounded-xl border border-rule/30 bg-lamp p-5 shadow-sm">
        <h3 className="font-semibold text-[#B4231F]">Danger zone</h3>
        <p className="mt-1 text-sm text-dust">
          Permanently delete your account and everything in it — subjects, topics, documents,
          notes, flashcards, and quizzes. This cannot be undone.
        </p>
        <button
          onClick={onDeleteAccount}
          disabled={deleting}
          className="mt-4 rounded-lg bg-lamp px-4 py-2 text-sm font-medium text-[#B4231F] ring-1 ring-rule/40 hover:bg-rule/15 disabled:opacity-50"
        >
          {deleting ? "Deleting…" : "Delete account"}
        </button>
      </section>
    </div>
  );
}
