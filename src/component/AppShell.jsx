import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAccess } from "../auth/useAccess";

/* eslint-disable react/prop-types */

function Navigation({ navigation, onNavigate }) {
  const location = useLocation();

  return (
    <nav aria-label="Workspace navigation">
      <ul className="edu-shell__nav-list">
        {navigation.map((item) => (
          <li key={item.to}>
            <Link
              className="edu-shell__nav-link"
              to={item.to}
              aria-current={location.pathname === item.to ? "page" : undefined}
              onClick={onNavigate}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function AppShell({ role, navigation, children }) {
  const { access, signOut } = useAccess();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const roleLabel = `${role.slice(0, 1).toUpperCase()}${role.slice(1)}`;
  const roleHome = `/${role}`;

  const toggleDrawerFromKeyboard = (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setDrawerOpen((open) => !open);
    }
  };

  const handleSignOut = async () => {
    setUserMenuOpen(false);
    await signOut();
  };

  return (
    <div className="edu-shell">
      <a className="edu-shell__skip-link" href="#main-content">
        Skip to main content
      </a>
      <aside className="edu-shell__sidebar">
        <Link className="edu-shell__brand" to={roleHome} aria-label={`EduTrack ${role} dashboard`}>
          <img src="/trackAS.png" alt="" />
          <span>EduTrack</span>
        </Link>
        <p className="edu-shell__role">{roleLabel}</p>
        <Navigation navigation={navigation} />
      </aside>

      <header className="edu-shell__header">
        <button
          className="edu-shell__menu-button"
          type="button"
          aria-label="Open navigation"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen((open) => !open)}
          onKeyDown={toggleDrawerFromKeyboard}
        >
          Menu
        </button>
        <Link className="edu-shell__mobile-brand" to={roleHome} aria-label={`EduTrack ${role} dashboard`}>
          <img src="/trackAS.png" alt="" />
          EduTrack
        </Link>
        <div className="edu-shell__user">
          <button
            className="edu-shell__user-button"
            type="button"
            aria-label="Open user menu"
            aria-expanded={userMenuOpen}
            onClick={() => setUserMenuOpen((open) => !open)}
          >
            <span aria-hidden="true">{access?.display_name?.slice(0, 1) || "U"}</span>
            <span className="edu-shell__user-name">{access?.display_name || "Account"}</span>
          </button>
          {userMenuOpen && (
            <div className="edu-shell__user-menu" role="menu">
              <p>{roleLabel} account</p>
              <button type="button" role="menuitem" onClick={handleSignOut}>
                Sign out
              </button>
            </div>
          )}
        </div>
      </header>

      {drawerOpen && (
        <div className="edu-shell__drawer" role="dialog" aria-label="Navigation">
          <div className="edu-shell__drawer-header">
            <span>{roleLabel} navigation</span>
            <button type="button" onClick={() => setDrawerOpen(false)} aria-label="Close navigation">
              Close
            </button>
          </div>
          <Navigation navigation={navigation} onNavigate={() => setDrawerOpen(false)} />
        </div>
      )}

      <main id="main-content" className="edu-shell__main" tabIndex="-1">
        {children}
      </main>
    </div>
  );
}
