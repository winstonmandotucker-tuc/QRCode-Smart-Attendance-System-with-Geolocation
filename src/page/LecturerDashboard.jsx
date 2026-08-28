import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../utils/supabaseClient";
import AppShell from "../component/AppShell";
import StatCard from "../component/StatCard";

/* eslint-disable react/prop-types */

const lecturerNavigation = [
  { label: "Dashboard", to: "/lecturer" },
  { label: "Schedule class", to: "/classSchedule" },
  { label: "Previous classes", to: "/previousClass" },
];

function attendanceCount(classItem) {
  const count = classItem.attendance?.[0]?.count;
  return Number.isFinite(count) ? count : 0;
}

function isSameLocalDay(first, second) {
  return first.getFullYear() === second.getFullYear()
    && first.getMonth() === second.getMonth()
    && first.getDate() === second.getDate();
}

function formatClassTime(value) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function ClassRow({ classItem, now }) {
  const startsAt = new Date(classItem.starts_at);
  const endsAt = new Date(classItem.ends_at);
  const active = classItem.is_active !== false && startsAt <= now && endsAt >= now;
  const attendees = attendanceCount(classItem);

  return (
    <article className="edu-class-row">
      <div>
        <p className="edu-class-row__code">{classItem.course_code}</p>
        <h2>{classItem.course_title}</h2>
        <p>{classItem.location_name} · {formatClassTime(classItem.starts_at)}</p>
      </div>
      <div className="edu-class-row__meta">
        <span className={active ? "edu-status edu-status--active" : "edu-status"}>
          {active ? "Active now" : "Scheduled"}
        </span>
        <span>{attendees} {attendees === 1 ? "attendee" : "attendees"}</span>
      </div>
    </article>
  );
}

export default function LecturerDashboard({ client = supabase, now = new Date() }) {
  const [classes, setClasses] = useState([]);
  const [state, setState] = useState("loading");

  const loadClasses = useCallback(async () => {
    setState("loading");
    // RLS scopes this query to the authenticated lecturer's own classes.
    const { data, error } = await client
      .from("classes")
      .select("course_id, course_code, course_title, location_name, starts_at, ends_at, is_active, attendance(count)")
      .order("starts_at", { ascending: true });

    if (error) {
      setState("error");
      return;
    }

    setClasses(Array.isArray(data) ? data : []);
    setState("ready");
  }, [client]);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  const overview = useMemo(() => {
    const upcoming = classes.filter((classItem) => new Date(classItem.ends_at) >= now);
    const today = upcoming.filter((classItem) => isSameLocalDay(new Date(classItem.starts_at), now));
    const active = upcoming.filter((classItem) => {
      const startsAt = new Date(classItem.starts_at);
      const endsAt = new Date(classItem.ends_at);
      return classItem.is_active !== false && startsAt <= now && endsAt >= now;
    });
    const attendees = upcoming.reduce((total, classItem) => total + attendanceCount(classItem), 0);
    return { upcoming, today, active, attendees };
  }, [classes, now]);

  return (
    <AppShell role="lecturer" navigation={lecturerNavigation}>
      <section className="edu-dashboard" aria-labelledby="lecturer-dashboard-title">
        <div className="edu-dashboard__intro">
          <div>
            <p className="edu-eyebrow">Lecturer workspace</p>
            <h1 id="lecturer-dashboard-title">Your teaching day</h1>
            <p>Review your scheduled classes and start a secure attendance session when you are ready.</p>
          </div>
          <Link className="edu-primary-action" to="/classSchedule">Schedule a class</Link>
        </div>

        {state === "loading" && (
          <div className="edu-dashboard__state" role="status" aria-live="polite">
            Loading your classes…
          </div>
        )}

        {state === "error" && (
          <div className="edu-dashboard__state edu-dashboard__state--error" role="alert">
            <p>Unable to load your classes. Check your connection and try again.</p>
            <button className="edu-secondary-action" type="button" onClick={loadClasses}>Try again</button>
          </div>
        )}

        {state === "ready" && classes.length === 0 && (
          <div className="edu-dashboard__state">
            <h2>No classes scheduled yet</h2>
            <p>Schedule your first class to create a time-limited attendance session.</p>
          </div>
        )}

        {state === "ready" && classes.length > 0 && overview.upcoming.length === 0 && (
          <div className="edu-dashboard__state">
            <h2>No upcoming classes</h2>
            <p>Your previous classes remain available in the class history.</p>
          </div>
        )}

        {state === "ready" && overview.upcoming.length > 0 && (
          <>
            <div className="edu-stat-grid" aria-label="Class summary">
              <StatCard label="Classes today" value={overview.today.length} detail="Scheduled for today" />
              <StatCard label="Active sessions" value={overview.active.length} detail="Open right now" />
              <StatCard label="Attendance recorded" value={overview.attendees} detail="Across your classes" />
            </div>
            <section className="edu-class-list" aria-labelledby="upcoming-classes-title">
              <div className="edu-class-list__heading">
                <div>
                  <p className="edu-eyebrow">Schedule</p>
                  <h2 id="upcoming-classes-title">Today and upcoming</h2>
                </div>
                <Link to="/previousClass">View previous classes</Link>
              </div>
              <div>
                {overview.upcoming.map((classItem) => <ClassRow key={classItem.course_id} classItem={classItem} now={now} />)}
              </div>
            </section>
          </>
        )}
      </section>
    </AppShell>
  );
}
