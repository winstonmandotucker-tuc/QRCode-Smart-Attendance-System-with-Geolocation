/* eslint-disable react/prop-types */
const AttendanceSessionCard = ({ session }) => (
  <section className="attendance-session" aria-labelledby="session-title">
    <p className="attendance-session__code">{session.course_code}</p>
    <h2 id="session-title" className="attendance-session__title">{session.course_title}</h2>
    <dl className="attendance-session__details">
      <dt>Venue</dt><dd>{session.location_name}</dd>
      <dt>Closes</dt><dd>{new Date(session.ends_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</dd>
      <dt>Allowed radius</dt><dd>{session.radius_m} metres</dd>
    </dl>
  </section>
);

export default AttendanceSessionCard;
