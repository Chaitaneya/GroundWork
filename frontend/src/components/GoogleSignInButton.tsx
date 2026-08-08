import { GoogleLogin, GoogleOAuthProvider } from "@react-oauth/google";
import { useNavigate } from "react-router-dom";
import { ApiError } from "../api";
import { useAuth } from "../auth";
import { useToast } from "./Toast";
import { GoogleIcon } from "./icons";

// Set once real credentials exist (docs/v2-plan.md Step 3a) — until then
// this stays undefined and the button below degrades to a clear, inert
// placeholder instead of mounting a widget that can't actually work.
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

function ConfiguredButton({ clientId }: { clientId: string }) {
  const { signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  return (
    <GoogleOAuthProvider clientId={clientId}>
      <GoogleLogin
        theme="outline"
        shape="rectangular"
        text="continue_with"
        width="320"
        onSuccess={async (response) => {
          if (!response.credential) {
            toast.error("Google didn't return a credential — try again.");
            return;
          }
          try {
            await signInWithGoogle(response.credential);
            navigate("/dashboard");
          } catch (err) {
            toast.error(err instanceof ApiError ? err.message : "Google sign-in failed");
          }
        }}
        onError={() => toast.error("Google sign-in failed")}
      />
    </GoogleOAuthProvider>
  );
}

/** Shown until VITE_GOOGLE_CLIENT_ID is set — same size and position the
 *  real button will occupy, so the layout doesn't shift once it's live. */
function PlaceholderButton() {
  const toast = useToast();
  return (
    <button
      type="button"
      onClick={() => toast.error("Google sign-in isn't set up yet — use email and password below.")}
      className="btn-quiet flex w-full items-center justify-center gap-2.5 !py-2.5"
    >
      <GoogleIcon />
      Continue with Google
    </button>
  );
}

export default function GoogleSignInButton() {
  return CLIENT_ID ? <ConfiguredButton clientId={CLIENT_ID} /> : <PlaceholderButton />;
}
