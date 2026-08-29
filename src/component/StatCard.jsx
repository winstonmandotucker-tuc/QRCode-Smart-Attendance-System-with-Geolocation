/* eslint-disable react/prop-types */

export default function StatCard({ label, value, detail }) {
  return (
    <article className="edu-stat-card">
      <p>{label}</p>
      <strong>{value}</strong>
      {detail && <span>{detail}</span>}
    </article>
  );
}
