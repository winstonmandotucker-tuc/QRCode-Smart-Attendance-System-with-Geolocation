import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import DecisionDialog from "../component/DecisionDialog";
import AppShell from "../component/AppShell";
import PeopleTable from "../component/PeopleTable";
import RosterEntryForm from "../component/RosterEntryForm";
import { supabase } from "../utils/supabaseClient";

/* eslint-disable react/prop-types */

const adminNavigation = [
  { label: "Dashboard", to: "/admin" },
  { label: "People", to: "/admin/people" },
];

function normalizePeople(data) {
  if (!Array.isArray(data)) return [];
  return data.filter((person) => (
    person
    && typeof person.user_id === "string"
    && typeof person.display_name === "string"
    && ["pending", "active", "rejected", "suspended"].includes(person.status)
    && person.user_roles?.role === "lecturer"
  ));
}

export default function AdminPeople({ client = supabase }) {
  const [people, setPeople] = useState([]);
  const [state, setState] = useState("loading");
  const [filter, setFilter] = useState("all");
  const [decision, setDecision] = useState(null);
  const [decisionError, setDecisionError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const triggerRef = useRef(null);
  const listHeadingRef = useRef(null);

  const loadPeople = useCallback(async () => {
    setState("loading");
    const { data, error } = await client
      .from("profiles")
      .select("user_id, display_name, status, user_roles!inner(role)")
      .eq("user_roles.role", "lecturer")
      .order("created_at", { ascending: true });
    if (error) {
      setState("error");
      return;
    }
    setPeople(normalizePeople(data));
    setState("ready");
  }, [client]);

  useEffect(() => { void loadPeople(); }, [loadPeople]);

  const closeDecision = useCallback(() => {
    if (submitting) return;
    setDecision(null);
    queueMicrotask(() => triggerRef.current?.focus());
  }, [submitting]);

  const openDecision = (person, approved, trigger) => {
    triggerRef.current = trigger;
    setDecisionError(false);
    setDecision({ person, approved });
  };

  const submitDecision = async ({ approved, note }) => {
    if (!decision || submitting) return;
    setSubmitting(true);
    setDecisionError(false);
    const { error } = await client.rpc("review_lecturer", {
      p_lecturer_id: decision.person.user_id,
      p_approved: approved,
      p_note: note,
    });
    setSubmitting(false);
    if (error) {
      setDecisionError(true);
      return;
    }
    const status = approved ? "active" : "rejected";
    setPeople((current) => current.map((person) => (
      person.user_id === decision.person.user_id ? { ...person, status } : person
    )));
    setDecision(null);
    queueMicrotask(() => listHeadingRef.current?.focus());
  };

  const addRosterEntry = async (entry) => {
    let result;
    try {
      result = await client.rpc("add_student_roster_entry", entry);
    } catch {
      return false;
    }
    return !result?.error && Number.isInteger(result.data);
  };

  return (
    <AppShell role="admin" navigation={adminNavigation}>
      <section className="edu-dashboard" aria-labelledby="admin-people-title">
        <div className="edu-dashboard__intro">
          <div>
            <p className="edu-eyebrow">Administrator workspace</p>
            <h1 id="admin-people-title">People and access</h1>
            <p>Approve or reject pending lecturer registrations. Every decision is recorded by the access service.</p>
          </div>
          <Link className="edu-secondary-action" to="/admin">View summary</Link>
        </div>
        {state === "loading" && <div className="edu-dashboard__state edu-dashboard__state--skeleton" role="status">Loading lecturer reviews…</div>}
        {state === "error" && (
          <div className="edu-dashboard__state edu-dashboard__state--error" role="alert">
            <p>Unable to load lecturer reviews. Check your connection and try again.</p>
            <button className="edu-secondary-action" onClick={loadPeople} type="button">Try again</button>
          </div>
        )}
        {state === "ready" && <PeopleTable filter={filter} headingRef={listHeadingRef} onFilterChange={setFilter} onReview={openDecision} people={people} />}
        {decisionError && <div className="edu-decision-error" role="alert">Unable to record this decision. No access change was made. Try again.</div>}
        <RosterEntryForm onSubmit={addRosterEntry} />
      </section>
      {decision && <DecisionDialog approved={decision.approved} busy={submitting} onCancel={closeDecision} onConfirm={submitDecision} person={decision.person} />}
    </AppShell>
  );
}
