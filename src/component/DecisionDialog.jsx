import { useEffect, useRef, useState } from "react";

/* eslint-disable react/prop-types */

const NOTE_LIMIT = 500;
const FOCUSABLE_CONTROLS = [
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "a[href]",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

export default function DecisionDialog({ person, approved, action: actionOverride, busy, confirmLabel, message, onCancel, onConfirm }) {
  const [note, setNote] = useState("");
  const confirmRef = useRef(null);
  const dialogRef = useRef(null);
  const action = actionOverride ?? (approved ? "Approve" : "Reject");
  const fallbackConfirm = `Confirm ${approved ? "approval" : "rejection"}`;

  useEffect(() => {
    confirmRef.current?.focus();
  }, []);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!busy) {
      onConfirm({ approved, note: note.trim() });
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === "Escape") {
      if (!busy) {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }
      return;
    }

    if (event.key !== "Tab") return;

    const controls = Array.from(
      dialogRef.current?.querySelectorAll(FOCUSABLE_CONTROLS) ?? [],
    );
    if (controls.length === 0) {
      event.preventDefault();
      dialogRef.current?.focus();
      return;
    }

    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && (document.activeElement === first || !controls.includes(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !controls.includes(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="edu-dialog-backdrop" role="presentation">
      <section
        aria-labelledby="decision-dialog-title"
        aria-modal="true"
        className="edu-dialog"
        onKeyDown={handleKeyDown}
        ref={dialogRef}
        role="dialog"
        tabIndex="-1"
      >
        <form onSubmit={handleSubmit}>
          <p className="edu-eyebrow">Lecturer review</p>
          <h2 id="decision-dialog-title">{action} {person.display_name}</h2>
          <p>
            {message ?? (approved
              ? "This grants the lecturer access to their teaching workspace."
              : "This keeps the lecturer out of protected workspaces.")}
          </p>
          <label className="edu-dialog__field" htmlFor="decision-note">
            Decision note (optional)
            <textarea
              id="decision-note"
              disabled={busy}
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
              {busy ? "Recording decision…" : (confirmLabel ?? fallbackConfirm)}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
