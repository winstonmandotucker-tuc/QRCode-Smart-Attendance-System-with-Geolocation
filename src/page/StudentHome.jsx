import AppShell from "../component/AppShell";

const studentNavigation = [
  { label: "Attendance", to: "/student" },
];

export default function StudentHome() {
  return (
    <AppShell role="student" navigation={studentNavigation}>
      <section className="edu-dashboard" aria-labelledby="student-home-title">
        <div className="edu-dashboard__intro">
          <div>
            <p className="edu-eyebrow">Student workspace</p>
            <h1 id="student-home-title">Your attendance</h1>
            <p>Attendance records will appear here after your first verified check-in.</p>
          </div>
        </div>
        <div className="edu-dashboard__state">
          <h2>No attendance activity yet</h2>
          <p>When a lecturer opens an attendance session, scan its QR code and follow the verification steps.</p>
        </div>
      </section>
    </AppShell>
  );
}
