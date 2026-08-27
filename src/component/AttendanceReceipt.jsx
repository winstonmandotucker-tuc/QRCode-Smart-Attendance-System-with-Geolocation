/* eslint-disable react/prop-types */
const AttendanceReceipt = ({ receipt, student, headingRef }) => (
  <section className="attendance-receipt">
    <div className="attendance-receipt__check" aria-hidden="true">✓</div>
    <h2 ref={headingRef} tabIndex="-1">Attendance recorded</h2>
    <p>You&apos;re checked in for this class.</p>
    <dl>
      <dt>Student</dt><dd>{student.name}</dd>
      <dt>Matric no.</dt><dd>{student.matricNumber}</dd>
      <dt>Course</dt><dd>{receipt.course_code} — {receipt.course_title}</dd>
      <dt>Recorded</dt><dd>{new Date(receipt.recorded_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</dd>
    </dl>
  </section>
);

export default AttendanceReceipt;
