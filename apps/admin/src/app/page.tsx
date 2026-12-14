import React from 'react';

export default function AdminOverviewPage() {
  return (
    <main style={{ maxWidth: 960, margin: '0 auto', padding: '56px 24px' }}>
      <p style={{ color: '#145C43', fontWeight: 850, fontSize: 24, margin: 0 }}>GoAlong</p>
      <p style={{ color: '#B85D19', fontWeight: 800, letterSpacing: 1.5, textTransform: 'uppercase', fontSize: 12, marginTop: 48 }}>Private operations</p>
      <h1 style={{ color: '#145C43', fontSize: 40, lineHeight: 1.1 }}>Destination quality and platform operations</h1>
      <p style={{ color: '#526058', fontSize: 17, lineHeight: 1.7 }}>This is the internal GoAlong administration application. Destination moderation and publishing workflows are available in the backend, but the authenticated admin interface is not yet implemented.</p>
      <section style={{ marginTop: 32, padding: 24, borderRadius: 16, background: '#FFFFFF', border: '1px solid #E4E9E3' }}>
        <h2 style={{ marginTop: 0 }}>Access is not enabled</h2>
        <p style={{ color: '#526058', lineHeight: 1.7 }}>Do not expose this application as a public administration service until authentication, role-based access checks and administrator MFA are implemented and tested.</p>
      </section>
    </main>
  );
}
