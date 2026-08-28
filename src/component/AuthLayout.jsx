import { Link } from "react-router-dom";

/* eslint-disable react/prop-types */

export default function AuthLayout({
  children,
  title,
  subtitle,
  artwork,
  artworkAlt = "",
  footer,
}) {
  return (
    <main className="edu-auth-page">
      <section className="edu-auth-panel" aria-labelledby="auth-title">
        <Link className="edu-auth-brand" to="/" aria-label="EduTrack home">
          <img src="/trackAS.png" alt="EduTrack" />
          <span>EduTrack</span>
        </Link>
        <div className="edu-auth-intro">
          <p className="edu-eyebrow">Clear Academic</p>
          <h1 id="auth-title">{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {children}
        {footer && <div className="edu-auth-footer">{footer}</div>}
      </section>
      <aside className="edu-auth-artwork" aria-hidden={artworkAlt ? undefined : true}>
        <img src={artwork} alt={artworkAlt} />
      </aside>
    </main>
  );
}
