import { useState } from "react";
import { validateStudentRosterEntry } from "../utils/validation";

/* eslint-disable react/prop-types */

const INITIAL_VALUES = {
  studentId: "",
  fullName: "",
  email: "",
  phoneNumber: "",
};

export default function RosterEntryForm({ onSubmit }) {
  const [values, setValues] = useState(INITIAL_VALUES);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const change = (field) => (event) => {
    setValues((current) => ({ ...current, [field]: event.target.value }));
    setErrors((current) => ({ ...current, [field]: undefined, contact: undefined }));
    setSubmitError("");
    setSuccess(false);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    const result = validateStudentRosterEntry(values);
    if (Object.keys(result.errors).length > 0) {
      setErrors(result.errors);
      setSuccess(false);
      return;
    }

    setSubmitting(true);
    setSubmitError("");
    const added = await onSubmit({
      p_student_id: result.values.studentId,
      p_full_name: result.values.fullName,
      p_email: result.values.email,
      p_phone_number: result.values.phoneNumber,
    });
    setSubmitting(false);

    if (!added) {
      setSubmitError("Unable to add this roster entry. Check the details and try again.");
      return;
    }

    setValues(INITIAL_VALUES);
    setErrors({});
    setSuccess(true);
  };

  return (
    <section className="edu-roster" aria-labelledby="roster-entry-title">
      <div className="edu-roster__heading">
        <div>
          <p className="edu-eyebrow">Student roster</p>
          <h2 id="roster-entry-title">Add one student</h2>
        </div>
        <p>Activation requires a matching verified school email or phone. Do not add a contact the student cannot verify.</p>
      </div>
      <form className="edu-roster__form" noValidate onSubmit={submit}>
        <label htmlFor="roster-student-id">
          Student ID
          <input aria-invalid={Boolean(errors.studentId)} id="roster-student-id" onChange={change("studentId")} value={values.studentId} />
          {errors.studentId && <span className="edu-field-error">{errors.studentId}</span>}
        </label>
        <label htmlFor="roster-full-name">
          Student full name
          <input aria-invalid={Boolean(errors.fullName)} id="roster-full-name" onChange={change("fullName")} value={values.fullName} />
          {errors.fullName && <span className="edu-field-error">{errors.fullName}</span>}
        </label>
        <label htmlFor="roster-email">
          Verified school email
          <input aria-invalid={Boolean(errors.email)} id="roster-email" inputMode="email" onChange={change("email")} type="email" value={values.email} />
          {errors.email && <span className="edu-field-error">{errors.email}</span>}
        </label>
        <label htmlFor="roster-phone">
          Verified school phone
          <input aria-invalid={Boolean(errors.phoneNumber)} id="roster-phone" inputMode="tel" onChange={change("phoneNumber")} type="tel" value={values.phoneNumber} />
          {errors.phoneNumber && <span className="edu-field-error">{errors.phoneNumber}</span>}
        </label>
        {errors.contact && <p className="edu-field-error" role="alert">{errors.contact}</p>}
        {submitError && <p className="edu-decision-error" role="alert">{submitError}</p>}
        {success && <p className="edu-roster__success" role="status">Roster entry added.</p>}
        <button className="edu-primary-action" disabled={submitting} type="submit">
          {submitting ? "Adding roster entry…" : "Add roster entry"}
        </button>
      </form>
    </section>
  );
}
