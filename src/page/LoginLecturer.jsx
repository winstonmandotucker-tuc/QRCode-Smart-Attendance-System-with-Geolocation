import { useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { resolvePostLoginDestination } from "../auth/access";
import { useAccess } from "../auth/useAccess";
import AuthLayout from "../component/AuthLayout";
import Input from "../component/Input";
import { supabase } from "../utils/supabaseClient";
import { normalizeEmail } from "../utils/validation";

const loginFailure = "We could not sign you in. Check your details and try again.";

export default function LoginLecturer() {
  const navigate = useNavigate();
  const location = useLocation();
  const { refresh } = useAccess();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const submitLock = useRef(false);

  const handleLogin = async (event) => {
    event.preventDefault();
    if (submitLock.current) return;

    submitLock.current = true;
    setIsLoading(true);
    setError("");

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: normalizeEmail(email),
        password,
      });
      if (signInError) throw signInError;

      const access = await refresh();
      const destination = resolvePostLoginDestination(
        access,
        location.state?.from,
      );
      toast.success("Signed in.");
      navigate(destination, { replace: true });
    } catch {
      setError(loginFailure);
    } finally {
      submitLock.current = false;
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in with your lecturer account to continue."
      artwork="/LoginLecturer.jpg"
      footer={<p>New to EduTrack? <Link to="/registerLecturer">Create a lecturer account</Link></p>}
    >
      <form className="edu-auth-form" noValidate onSubmit={handleLogin}>
        {error && <div className="edu-auth-error" role="alert" tabIndex="-1">{error}</div>}
        <div className="edu-auth-fields">
          <Input name="email" type="email" label="Email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
          <Input name="password" type="password" label="Password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" />
        </div>
        <button className="edu-primary-action edu-auth-submit" type="submit" disabled={isLoading}>
          {isLoading ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AuthLayout>
  );
}
