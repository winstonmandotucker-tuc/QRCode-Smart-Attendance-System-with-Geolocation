/* eslint-disable react/prop-types */

const FILTERS = ["pending", "active", "rejected", "suspended"];

function statusLabel(status) {
  return `${status.slice(0, 1).toUpperCase()}${status.slice(1)}`;
}

export default function PeopleTable({ people, filter, headingRef, onFilterChange, onReview, onSuspension }) {
  const visiblePeople = filter === "all"
    ? people
    : people.filter((person) => person.status === filter);

  return (
    <section className="edu-people" aria-labelledby="lecturer-list-title">
      <div className="edu-people__heading">
        <div>
          <p className="edu-eyebrow">Access review</p>
          <h2 id="lecturer-list-title" ref={headingRef} tabIndex="-1">Lecturers</h2>
        </div>
        <label className="edu-people__filter" htmlFor="lecturer-status-filter">
          Show status
          <select id="lecturer-status-filter" onChange={(event) => onFilterChange(event.target.value)} value={filter}>
            <option value="all">All lecturers</option>
            {FILTERS.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
          </select>
        </label>
      </div>
      {visiblePeople.length === 0 ? (
        <div className="edu-dashboard__state">
          <h3>{filter === "pending" || filter === "all" ? "No lecturers are awaiting review" : "No lecturers match this filter"}</h3>
          <p>New lecturer registrations will appear here when administrator review is required.</p>
        </div>
      ) : (
        <div className="edu-people__rows" role="list">
          {visiblePeople.map((person) => (
            <article className="edu-person-row" key={person.user_id} role="listitem">
              <div>
                <h3>{person.display_name}</h3>
                <p>Lecturer</p>
              </div>
              <span className={`edu-status edu-status--${person.status}`}>{statusLabel(person.status)}</span>
              {person.status === "pending" && (
                <div className="edu-person-row__actions">
                  <button className="edu-secondary-action" onClick={(event) => onReview(person, false, event.currentTarget)} type="button">
                    Reject {person.display_name}
                  </button>
                  <button className="edu-primary-action" onClick={(event) => onReview(person, true, event.currentTarget)} type="button">
                    Approve {person.display_name}
                  </button>
                </div>
              )}
              {(person.status === "active" || person.status === "suspended") && (
                <div className="edu-person-row__actions">
                  <button className={person.status === "active" ? "edu-danger-action" : "edu-primary-action"} onClick={(event) => onSuspension(person, person.status === "active", event.currentTarget)} type="button">
                    {person.status === "active" ? `Suspend ${person.display_name}` : `Restore ${person.display_name}`}
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
