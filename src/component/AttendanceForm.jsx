/* eslint-disable react/prop-types */
const AttendanceForm = ({ values, errors, isSubmitting, onChange, onSubmit, errorMessage }) => (
  <form onSubmit={onSubmit} noValidate className="attendance-form">
    {errorMessage && <div className="attendance-alert" role="alert" tabIndex="-1">{errorMessage}</div>}
    <div className="attendance-field">
      <label htmlFor="attendance-name">Full name</label>
      <input
        id="attendance-name"
        name="name"
        value={values.name}
        onChange={onChange}
        autoComplete="name"
        maxLength="120"
        aria-invalid={Boolean(errors.name)}
        aria-describedby={errors.name ? "name-error" : undefined}
      />
      {errors.name && <p id="name-error" className="attendance-field__error">{errors.name}</p>}
    </div>
    <div className="attendance-field">
      <label htmlFor="attendance-matric">Matriculation number</label>
      <input
        id="attendance-matric"
        name="matricNumber"
        value={values.matricNumber}
        onChange={onChange}
        autoComplete="off"
        maxLength="32"
        aria-invalid={Boolean(errors.matricNumber)}
        aria-describedby={errors.matricNumber ? "matricNumber-error" : undefined}
      />
      {errors.matricNumber && <p id="matricNumber-error" className="attendance-field__error">{errors.matricNumber}</p>}
    </div>
    <p className="attendance-privacy">Your precise location is requested only when you submit. It is checked against the class location and retained with the attendance record according to your school&apos;s attendance policy.</p>
    <button type="submit" className="attendance-primary" disabled={isSubmitting}>
      {isSubmitting ? "Verifying location…" : "Verify location & mark attendance"}
    </button>
  </form>
);

export default AttendanceForm;
