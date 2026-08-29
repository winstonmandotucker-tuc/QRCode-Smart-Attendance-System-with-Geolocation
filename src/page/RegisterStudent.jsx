import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthLayout from "../component/AuthLayout";
import Input from "../component/Input";
import { supabase } from "../utils/supabaseClient";
import { normalizeEmail, normalizeText } from "../utils/validation";

const GENERIC_ERROR = "Unable to create your account. Check the details and try again.";

export default function RegisterStudent() {
  const navigate = useNavigate();
  const lock = useRef(false);
  const [form, setForm] = useState({ fullName: "", email: "", password: "", confirmPassword: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    if (lock.current) return;
    const fullName = normalizeText(form.fullName);
    const email = normalizeEmail(form.email);
    if (fullName.length < 2 || fullName.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || form.password.length < 12 || form.password !== form.confirmPassword) {
      setError("Enter a valid name, school email, and matching password of at least 12 characters.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password: form.password,
        options: { data: { account_intent: "student", full_name: fullName } },
      });
      if (signUpError || !data?.user) throw signUpError;
      navigate("/student/activate", { replace: true });
    } catch {
      setError(GENERIC_ERROR);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return <AuthLayout title="Create student account" subtitle="Use a verified school email, then activate with your roster ID." artwork="/registerImg.jpg" footer={<p>Already registered? <Link to="/student/login">Sign in</Link></p>}>
    <form className="edu-auth-form" noValidate onSubmit={submit}>
      {error && <div className="edu-auth-error" role="alert">{error}</div>}
      <div className="edu-auth-fields">
        <Input name="fullName" type="text" label="Full name" value={form.fullName} onChange={update("fullName")} autoComplete="name" maxLength={120} />
        <Input name="email" type="email" label="School email" value={form.email} onChange={update("email")} autoComplete="email" />
        <Input name="password" type="password" label="Password" value={form.password} onChange={update("password")} autoComplete="new-password" minLength={12} />
        <Input name="confirmPassword" type="password" label="Confirm password" value={form.confirmPassword} onChange={update("confirmPassword")} autoComplete="new-password" minLength={12} />
      </div>
      <button className="edu-primary-action edu-auth-submit" disabled={busy} type="submit">{busy ? "Creating account…" : "Create student account"}</button>
      <p className="edu-auth-note">Confirm your school email before activation. Your roster record—not this form—decides student access.</p>
    </form>
  </AuthLayout>;
}
