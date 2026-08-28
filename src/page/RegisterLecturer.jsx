import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import AuthLayout from "../component/AuthLayout";
import Input from "../component/Input";
import { supabase } from "../utils/supabaseClient";
import {
  friendlyError,
  normalizeEmail,
  normalizePhone,
  normalizeText,
  validateLecturerRegistration,
} from "../utils/validation";

/* eslint-disable react/prop-types */

const emptyRegistration = {
  fullName: "",
  email: "",
  phoneNumber: "",
  password: "",
  confirmPassword: "",
};

function ErrorSummary({ errors }) {
  const messages = Object.values(errors).filter(Boolean);
  if (!messages.length) return null;

  return (
    <div className="edu-auth-error" role="alert" tabIndex="-1">
      <p>Please correct the following:</p>
      <ul>{messages.map((message) => <li key={message}>{message}</li>)}</ul>
    </div>
  );
}

export default function RegisterLecturer() {
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyRegistration);
  const [errors, setErrors] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const submitLock = useRef(false);

  const updateField = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const handleRegister = async (event) => {
    event.preventDefault();
    if (submitLock.current) return;

    const nextErrors = validateLecturerRegistration(form);
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }

    submitLock.current = true;
    setIsLoading(true);
    setErrors({});

    try {
      const { data, error } = await supabase.auth.signUp({
        email: normalizeEmail(form.email),
        password: form.password,
        options: {
          data: {
            account_intent: "lecturer",
            full_name: normalizeText(form.fullName),
            phone_number: normalizePhone(form.phoneNumber),
          },
        },
      });

      if (error || !data?.user) {
        throw error ?? new Error("Registration did not complete.");
      }

      toast.success("Registration submitted for review.");
      navigate("/account/pending", {
        replace: true,
        state: { registrationSubmitted: true },
      });
    } catch (error) {
      setErrors({
        form: friendlyError(
          error,
          "Unable to create your account. Check the details and try again.",
        ),
      });
    } finally {
      submitLock.current = false;
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Create lecturer account"
      subtitle="Register your school details for administrator review."
      artwork="/registerImg.jpg"
      footer={<p>Already registered? <Link to="/loginLecturer">Sign in</Link></p>}
    >
      <form className="edu-auth-form" noValidate onSubmit={handleRegister}>
        <ErrorSummary errors={errors} />
        <div className="edu-auth-fields">
          <div>
            <Input name="fullName" type="text" label="Full name" value={form.fullName} onChange={updateField("fullName")} autoComplete="name" maxLength={120} ariaInvalid={Boolean(errors.fullName)} ariaDescribedBy={errors.fullName ? "fullName-error" : undefined} />
            {errors.fullName && <p id="fullName-error" className="edu-field-error">{errors.fullName}</p>}
          </div>
          <div>
            <Input name="email" type="email" label="School email" value={form.email} onChange={updateField("email")} autoComplete="email" ariaInvalid={Boolean(errors.email)} ariaDescribedBy={errors.email ? "email-error" : undefined} />
            {errors.email && <p id="email-error" className="edu-field-error">{errors.email}</p>}
          </div>
          <div>
            <Input name="phoneNumber" type="tel" label="Phone number" value={form.phoneNumber} onChange={updateField("phoneNumber")} autoComplete="tel" maxLength={32} ariaInvalid={Boolean(errors.phoneNumber)} ariaDescribedBy={errors.phoneNumber ? "phoneNumber-error" : undefined} />
            {errors.phoneNumber && <p id="phoneNumber-error" className="edu-field-error">{errors.phoneNumber}</p>}
          </div>
          <div>
            <Input name="password" type="password" label="Password" value={form.password} onChange={updateField("password")} autoComplete="new-password" minLength={12} ariaInvalid={Boolean(errors.password)} ariaDescribedBy={errors.password ? "password-error" : undefined} />
            {errors.password && <p id="password-error" className="edu-field-error">{errors.password}</p>}
          </div>
          <div>
            <Input name="confirmPassword" type="password" label="Confirm password" value={form.confirmPassword} onChange={updateField("confirmPassword")} autoComplete="new-password" minLength={12} ariaInvalid={Boolean(errors.confirmPassword)} ariaDescribedBy={errors.confirmPassword ? "confirmPassword-error" : undefined} />
            {errors.confirmPassword && <p id="confirmPassword-error" className="edu-field-error">{errors.confirmPassword}</p>}
          </div>
        </div>
        <button className="edu-primary-action edu-auth-submit" type="submit" disabled={isLoading}>
          {isLoading ? "Creating account…" : "Create account"}
        </button>
        <p className="edu-auth-note">After you register, confirm your email if your school requires it. An administrator must also approve your lecturer account before you can use teaching tools.</p>
      </form>
    </AuthLayout>
  );
}
