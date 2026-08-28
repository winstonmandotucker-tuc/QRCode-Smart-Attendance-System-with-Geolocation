import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { AccessErrorState, LoadingAccessState } from "../component/AccessState";
import { useAccess } from "../auth/useAccess";
import { supabase } from "../utils/supabaseClient";
import { normalizeStudentId, validateMatricNumber } from "../utils/validation";

/* eslint-disable react/prop-types */

const ACTIVATION_ERROR = "We could not activate this account. Check your student ID and verified school contact, then try again.";

export default function StudentActivate({ client = supabase }) {
  const { access, state, refresh, signOut } = useAccess();
  const navigate = useNavigate();
  const [studentId, setStudentId] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (state === "loading") return <LoadingAccessState />;
  if (state === "error") return <AccessErrorState onRetry={refresh} onSignOut={signOut} />;
  if (state === "anonymous") return <Navigate replace to="/loginLecturer" />;
  if (state === "ready" && access?.role === "student" && access.status === "active") {
    return <Navigate replace to="/student" />;
  }
  if (state !== "ready") return <Navigate replace to="/account/denied" />;

  const submit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    const normalizedStudentId = normalizeStudentId(studentId);
    if (!validateMatricNumber(normalizedStudentId)) {
      setError("Enter the student ID exactly as it appears on your school roster.");
      return;
    }

    setSubmitting(true);
    setError("");
    let result;
    try {
      result = await client.rpc("activate_student_account", { p_student_id: normalizedStudentId });
    } catch {
      result = { error: true };
    }

    if (result?.error) {
      setSubmitting(false);
      setError(ACTIVATION_ERROR);
      return;
    }

    let nextAccess;
    try {
      nextAccess = await refresh();
    } catch {
      nextAccess = null;
    }
    setSubmitting(false);

    if (nextAccess?.role !== "student" || nextAccess.status !== "active") {
      setError("We could not confirm account activation. Check your connection and try again.");
      return;
    }

    navigate("/student", { replace: true });
  };

  return (
    <main className="edu-activation">
      <section className="edu-activation__card" aria-labelledby="student-activation-title">
        <p className="edu-eyebrow">Student account</p>
        <h1 id="student-activation-title">Activate your account</h1>
        <p>Enter your school student ID. We securely compare it with the verified email or phone number on your school roster.</p>
        <form noValidate onSubmit={submit}>
          <label htmlFor="student-activation-id">
            Student ID
            <input aria-invalid={Boolean(error)} autoComplete="off" id="student-activation-id" onChange={(event) => { setStudentId(event.target.value); setError(""); }} value={studentId} />
          </label>
          {error && <p className="edu-activation__error" role="alert">{error}</p>}
          <button className="edu-primary-action" disabled={submitting} type="submit">
            {submitting ? "Activating account…" : "Activate account"}
          </button>
        </form>
        <p className="edu-activation__note">Your email address and phone number are never entered on this page or used as a free-form claim.</p>
      </section>
    </main>
  );
}
