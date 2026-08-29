import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppShell from "../component/AppShell";
import StatCard from "../component/StatCard";
import { supabase } from "../utils/supabaseClient";

/* eslint-disable react/prop-types */

const adminNavigation = [
  { label: "Dashboard", to: "/admin" },
  { label: "People", to: "/admin/people" },
];

const SUMMARY_FIELDS = [
  ["pending_lecturers", "Pending lecturers", "Need a decision"],
  ["active_lecturers", "Active lecturers", "Approved teaching accounts"],
  ["active_students", "Active students", "Roster-linked accounts"],
  ["suspended_accounts", "Suspended accounts", "Access currently blocked"],
];

function validSummary(data) {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object") return null;
  const values = Object.fromEntries(SUMMARY_FIELDS.map(([key]) => [key, Number(row[key])]));
  return Object.values(values).every((value) => Number.isInteger(value) && value >= 0) ? values : null;
}

export default function AdminDashboard({ client = supabase }) {
  const [summary, setSummary] = useState(null);
  const [state, setState] = useState("loading");

  const loadSummary = useCallback(async () => {
    setState("loading");
    const { data, error } = await client.rpc("get_admin_access_summary");
    const nextSummary = error ? null : validSummary(data);
    if (!nextSummary) {
      setState("error");
      return;
    }
    setSummary(nextSummary);
    setState("ready");
  }, [client]);

  useEffect(() => { void loadSummary(); }, [loadSummary]);

  return (
    <AppShell role="admin" navigation={adminNavigation}>
      <section className="edu-dashboard" aria-labelledby="admin-dashboard-title">
        <div className="edu-dashboard__intro">
          <div>
            <p className="edu-eyebrow">Administrator workspace</p>
            <h1 id="admin-dashboard-title">Institution access</h1>
            <p>Review institution-wide account health and act on lecturer registrations.</p>
          </div>
          <Link className="edu-primary-action" to="/admin/people">Review lecturers</Link>
        </div>
        {state === "loading" && <div className="edu-dashboard__state edu-dashboard__state--skeleton" aria-live="polite" role="status">Loading institution access summary…</div>}
        {state === "error" && (
          <div className="edu-dashboard__state edu-dashboard__state--error" role="alert">
            <p>Unable to load the access summary. Check your connection and try again.</p>
            <button className="edu-secondary-action" onClick={loadSummary} type="button">Try again</button>
          </div>
        )}
        {state === "ready" && (
          <>
            {Object.values(summary).every((value) => value === 0) && (
              <div className="edu-dashboard__state">
                <h2>No access activity yet</h2>
                <p>Review lecturer registrations here as they arrive.</p>
              </div>
            )}
            <div className="edu-stat-grid" aria-label="Institution access summary">
              {SUMMARY_FIELDS.map(([key, label, detail]) => <StatCard detail={detail} key={key} label={label} value={summary[key]} />)}
            </div>
          </>
        )}
      </section>
    </AppShell>
  );
}
