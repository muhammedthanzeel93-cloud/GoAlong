import React from 'react';
import { DESIGN_TOKENS } from '@keram/constants';

export default function AdminOverviewPage() {
  return (
    <main style={{ maxWidth: '1440px', margin: '0 auto', padding: '32px' }}>
      <header style={{ marginBottom: '32px' }}>
        <h1 style={{ color: DESIGN_TOKENS.COLORS.PRIMARY_FOREST_GREEN, fontSize: '32px', margin: '0 0 8px 0' }}>
          Kerala RT Mission — State Governance & Admin Desk
        </h1>
        <p style={{ color: DESIGN_TOKENS.COLORS.TEXT_SECONDARY, margin: 0 }}>
          Centralized monitoring of tourist density, gem verifications, post moderation, and Kudumbashree disbursements.
        </p>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '24px' }}>
        <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: DESIGN_TOKENS.RADII.MD, boxShadow: '0 1px 3px rgba(20,92,67,0.05)' }}>
          <h3 style={{ color: DESIGN_TOKENS.COLORS.TEXT_SECONDARY, fontSize: '14px', margin: '0 0 8px 0' }}>Active In-State Travellers</h3>
          <p style={{ color: DESIGN_TOKENS.COLORS.PRIMARY_FOREST_GREEN, fontSize: '28px', fontWeight: 700, margin: 0 }}>142,580</p>
        </div>
        <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: DESIGN_TOKENS.RADII.MD, boxShadow: '0 1px 3px rgba(20,92,67,0.05)' }}>
          <h3 style={{ color: DESIGN_TOKENS.COLORS.TEXT_SECONDARY, fontSize: '14px', margin: '0 0 8px 0' }}>Ecological Saturation</h3>
          <p style={{ color: DESIGN_TOKENS.COLORS.PRIMARY_FOREST_GREEN, fontSize: '28px', fontWeight: 700, margin: 0 }}>64.2%</p>
        </div>
        <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: DESIGN_TOKENS.RADII.MD, boxShadow: '0 1px 3px rgba(20,92,67,0.05)' }}>
          <h3 style={{ color: DESIGN_TOKENS.COLORS.TEXT_SECONDARY, fontSize: '14px', margin: '0 0 8px 0' }}>Kudumbashree Pool</h3>
          <p style={{ color: DESIGN_TOKENS.COLORS.PRIMARY_FOREST_GREEN, fontSize: '28px', fontWeight: 700, margin: 0 }}>₹1.84 Cr</p>
        </div>
        <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: DESIGN_TOKENS.RADII.MD, boxShadow: '0 1px 3px rgba(20,92,67,0.05)' }}>
          <h3 style={{ color: DESIGN_TOKENS.COLORS.TEXT_SECONDARY, fontSize: '14px', margin: '0 0 8px 0' }}>Pending Gem Audits</h3>
          <p style={{ color: DESIGN_TOKENS.COLORS.ACCENT_SUNSET_TEXT, fontSize: '28px', fontWeight: 700, margin: 0 }}>38 Submissions</p>
        </div>
      </div>
    </main>
  );
}
