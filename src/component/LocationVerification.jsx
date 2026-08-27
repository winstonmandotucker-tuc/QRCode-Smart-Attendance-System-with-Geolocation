const LocationVerification = () => (
  <section className="attendance-verifying" role="status" aria-live="polite">
    <div className="attendance-radar" aria-hidden="true"><span /></div>
    <h2>Verifying your location…</h2>
    <p>Checking GPS accuracy and distance from the class venue.</p>
  </section>
);

export default LocationVerification;
