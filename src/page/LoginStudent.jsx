import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { resolveAccessDestination } from "../auth/access";
import { useAccess } from "../auth/useAccess";
import AuthLayout from "../component/AuthLayout";
import Input from "../component/Input";
import { supabase } from "../utils/supabaseClient";
import { normalizeEmail } from "../utils/validation";

export default function LoginStudent() {
  const navigate = useNavigate();
  const { refresh } = useAccess();
  const lock = useRef(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: normalizeEmail(email), password });
      if (signInError) throw signInError;
      const access = await refresh();
      if (access?.role !== "student") throw new Error("wrong role");
      navigate(resolveAccessDestination(access), { replace: true });
    } catch {
      setError("We could not sign you in. Check your details and try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return <AuthLayout title="Student sign in" subtitle="Sign in, confirm your school contact, then activate your roster account." artwork="/LoginLecturer.jpg" footer={<p>New student? <Link to="/student/register">Create a student account</Link></p>}>
    <form className="edu-auth-form" noValidate onSubmit={submit}>
      {error && <div className="edu-auth-error" role="alert">{error}</div>}
      <div className="edu-auth-fields">
        <Input name="email" type="email" label="Email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
        <Input name="password" type="password" label="Password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" />
      </div>
      <button className="edu-primary-action edu-auth-submit" disabled={busy} type="submit">{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  </AuthLayout>;
}
