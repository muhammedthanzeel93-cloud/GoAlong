import React from 'react';
import Link from 'next/link';

export default function BusinessDashboardPage() {
  return (
    <main style={{ maxWidth: 960, margin: '0 auto', padding: '56px 24px' }}>
      <Link href="/" style={{ color: '#145C43', fontWeight: 800, fontSize: 24, textDecoration: 'none' }}>GoAlong</Link>
      <p style={{ color: '#B85D19', fontWeight: 800, letterSpacing: 1.5, textTransform: 'uppercase', fontSize: 12, marginTop: 48 }}>For local tourism partners</p>
      <h1 style={{ color: '#145C43', fontSize: 42, lineHeight: 1.1, maxWidth: 700 }}>Help more travellers discover what makes your place special.</h1>
      <p style={{ color: '#526058', fontSize: 18, lineHeight: 1.7, maxWidth: 680 }}>GoAlong is starting with destination discovery in Malappuram. Partner tools for local guides, stays and experiences will follow after the discovery launch.</p>
      <section style={{ marginTop: 36, padding: 28, borderRadius: 16, background: '#FFFFFF', border: '1px solid #E4E9E3' }}>
        <h2 style={{ marginTop: 0 }}>Partner onboarding is not open yet</h2>
        <p style={{ color: '#526058', lineHeight: 1.7 }}>We are first building and verifying the destination catalogue. If you operate a local tourism business and want to be contacted when onboarding opens, email the team.</p>
        <a href="mailto:hello@goalong.in?subject=GoAlong%20partner%20interest" style={{ display: 'inline-block', padding: '12px 18px', borderRadius: 10, color: '#FFFFFF', background: '#145C43', textDecoration: 'none', fontWeight: 700 }}>Register partner interest</a>
      </section>
      <p style={{ color: '#7B8A82', fontSize: 12, marginTop: 40 }}>GoAlong is an independent platform and is not affiliated with a government tourism department.</p>
    </main>
  );
}
