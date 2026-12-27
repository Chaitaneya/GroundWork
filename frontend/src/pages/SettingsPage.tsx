import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, changePassword, deleteAccount, updateProfile } from "../api";
import { useAuth } from "../auth";
import Button from "../components/Button";
import Field from "../components/Field";
import PasswordInput from "../components/PasswordInput";
import { useToast } from "../components/Toast";
import { useTitle } from "../title";

export default function SettingsPage() {
  useTitle("Settings");
  const { user, refreshUser, signOut } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState(user?.display_name ?? "");
  const [savingName, setSavingName] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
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
      toast.success("Name saved");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Your name didn’t save. Try again.");
    } finally {
      setSavingName(false);
    }
  }

  // Someone who has only used Google so far.
  const noPassword = user?.has_password === false;

  async function onChangePassword(e: FormEvent) {
    e.preventDefault();
    setChangingPassword(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      await refreshUser();
      toast.success(noPassword ? "Password added. Google and your password both work now." : "Password changed. Your other devices are signed out.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Your password didn’t change. Try again.");
    } finally {
      setChangingPassword(false);
    }
  }

  async function onDeleteAccount() {
    const email = user?.email ?? "";
    const typed = prompt(`This deletes every file, card, note and quiz you have. You can’t undo it.\n\nType ${email} to go ahead.`);
    if (typed === null) return;
    if (typed.trim().toLowerCase() !== email.toLowerCase()) {
      toast.error("Nothing was deleted. The address didn’t match.");
      return;
    }
    setDeleting(true);
    try {
      await deleteAccount();
      signOut();
      navigate("/");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Your account is still here. Try again.");
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="pt-3 pb-6 title">Settings</h1>
      <div className="space-y-3">
        <section className="sheet p-6 sm:p-8">
          <h2 className="text-heading font-semibold">You</h2>
          <p className="mt-1 text-ui text-quiet">{user?.email}</p>
          <form onSubmit={onSaveName} className="mt-5 flex items-end gap-2">
            <div className="flex-1">
              <Field label="Name">
                <input required maxLength={100} autoComplete="name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="field" />
              </Field>
            </div>
            <Button type="submit" disabled={savingName || displayName.trim() === user?.display_name}>
              {savingName ? "Saving" : "Save"}
            </Button>
          </form>
        </section>

        <section className="sheet p-6 sm:p-8">
          <h2 className="text-heading font-semibold">{noPassword ? "Add a password" : "Password"}</h2>
          {noPassword && <p className="mt-1 text-ui">You sign in with Google. Add a password, and your email address works too.</p>}
          <form onSubmit={onChangePassword} className="mt-5 space-y-4">
            {!noPassword && (
              <Field label="Current password">
                <PasswordInput value={currentPassword} onChange={setCurrentPassword} autoComplete="current-password" />
              </Field>
            )}
            <Field label="New password" hint="8 characters or more">
              <PasswordInput value={newPassword} onChange={setNewPassword} minLength={8} autoComplete="new-password" />
            </Field>
            <Button type="submit" disabled={changingPassword}>
              {changingPassword ? "Saving" : noPassword ? "Add password" : "Change password"}
            </Button>
          </form>
        </section>

        <section className="sheet flex flex-wrap items-center justify-between gap-4 p-6 sm:p-8">
          <div>
            <h2 className="text-heading font-semibold">Sign out</h2>
            <p className="mt-1 text-ui">On this device. Your library stays.</p>
          </div>
          <Button variant="quiet" onClick={signOut}>Sign out</Button>
        </section>

        <section className="sheet flex flex-wrap items-center justify-between gap-4 p-6 sm:p-8">
          <div>
            <h2 className="text-heading font-semibold">Delete your account</h2>
            <p className="mt-1 max-w-[44ch] text-ui">Your files, notes, cards and quizzes go with it. You can’t undo this.</p>
          </div>
          <Button variant="danger" onClick={onDeleteAccount} disabled={deleting}>
            {deleting ? "Deleting" : "Delete account"}
          </Button>
        </section>
      </div>
    </div>
  );
}
