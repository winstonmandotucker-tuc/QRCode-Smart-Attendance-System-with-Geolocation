import { useEffect, useRef, useState } from "react";

/* eslint-disable react/prop-types */

const NOTE_LIMIT = 500;

export default function DecisionDialog({ person, approved, busy, onCancel, onConfirm }) {
  const [note, setNote] = useState("");
  const confirmRef = useRef(null);
  const action = approved ? "Approve" : "Reject";

  useEffect(() => {
    confirmRef.current?.focus();
  }, []);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!busy) {
      onConfirm({ approved, note: note.trim() });
    }
  };

  return (
    <div className="edu-dialog-backdrop" role="presentation">
      <section
        aria-labelledby="decision-dialog-title"
        aria-modal="true"
        className="edu-dialog"
        role="dialog"
      >
        <form onSubmit={handleSubmit}>
          <p className="edu-eyebrow">Lecturer review</p>
          <h2 id="decision-dialog-title">{action} {person.display_name}</h2>
          <p>
            {approved
              ? "This grants the lecturer access to their teaching workspace."
              : "This keeps the lecturer out of protected workspaces."}
          </p>
          <label className="edu-dialog__field" htmlFor="decision-note">
            Decision note (optional)
            <textarea
              id="decision-note"
              maxLength={NOTE_LIMIT}
              onChange={(event) => setNote(event.target.value.slice(0, NOTE_LIMIT))}
              value={note}
            />
            <span>{note.length}/{NOTE_LIMIT}</span>
          </label>
          <div className="edu-dialog__actions">
            <button className="edu-secondary-action" disabled={busy} onClick={onCancel} type="button">
              Cancel
            </button>
            <button
              className={approved ? "edu-primary-action" : "edu-danger-action"}
              disabled={busy}
              ref={confirmRef}
              type="submit"
            >
              {busy ? "Recording decision…" : `Confirm ${approved ? "approval" : "rejection"}`}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
