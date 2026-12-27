import { GoogleLogin, GoogleOAuthProvider } from "@react-oauth/google";
import { useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError } from "../api";
import { useAuth } from "../auth";
import { useToast } from "./Toast";

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

/** Google's own button. Copies without a Google client id show nothing here,
 *  so nobody meets a button that can't work. */
export default function GoogleSignInButton() {
  const { signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // Google draws the button in a frame and needs its width in pixels.
  useLayoutEffect(() => setWidth(Math.min(400, box.current?.clientWidth ?? 0)), []);
  if (!CLIENT_ID) return null;
  const failed = () => toast.error("Google sign-in didn’t work. Try again, or use your email.");

  return (
    <div className="mt-5 border-t border-line pt-5">
      <div ref={box} className="flex min-h-11 justify-center [color-scheme:light]">
        {/* Google decides how it looks inside. We only give it our corners. */}
        {width > 0 && (
          <div
            className="relative h-10 overflow-hidden rounded-[0.625rem] after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_0_0_1px_var(--color-line)] focus-within:outline-[2.5px] focus-within:outline-offset-2 focus-within:outline-pen"
            style={{ width }}
          >
            <GoogleOAuthProvider clientId={CLIENT_ID}>
              <GoogleLogin
                theme={matchMedia("(prefers-color-scheme: dark)").matches ? "filled_black" : "outline"}
                shape="rectangular"
                size="large"
                text="continue_with"
                width={width}
                onSuccess={async ({ credential }) => {
                  if (!credential) return failed();
                  try {
                    await signInWithGoogle(credential);
                    navigate("/dashboard");
                  } catch (err) {
                    if (err instanceof ApiError) toast.error(err.message);
                    else failed();
                  }
                }}
                onError={failed}
              />
            </GoogleOAuthProvider>
          </div>
        )}
      </div>
    </div>
  );
}
