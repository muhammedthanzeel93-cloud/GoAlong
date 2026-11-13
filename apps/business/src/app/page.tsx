import React from 'react';
import { DESIGN_TOKENS } from '@keram/constants';

export default function BusinessDashboardPage() {
  return (
    <main style={{ maxWidth: '1440px', margin: '0 auto', padding: '32px' }}>
      <header style={{ marginBottom: '32px' }}>
        <h1 style={{ color: DESIGN_TOKENS.COLORS.PRIMARY_FOREST_GREEN, fontSize: '32px', margin: '0 0 8px 0' }}>
          Keram Partner Portal — Business Dashboard
        </h1>
        <p style={{ color: DESIGN_TOKENS.COLORS.TEXT_SECONDARY, margin: 0 }}>
          Manage your properties, daily stays, hourly availability, and bookings.
        </p>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '24px' }}>
        <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: DESIGN_TOKENS.RADII.MD, boxShadow: '0 1px 3px rgba(20,92,67,0.05)' }}>
          <h3 style={{ color: DESIGN_TOKENS.COLORS.TEXT_SECONDARY, fontSize: '14px', margin: '0 0 8px 0' }}>Today&apos;s Arrivals</h3>
          <p style={{ color: DESIGN_TOKENS.COLORS.PRIMARY_FOREST_GREEN, fontSize: '28px', fontWeight: 700, margin: 0 }}>4 Guests</p>
        </div>
        <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: DESIGN_TOKENS.RADII.MD, boxShadow: '0 1px 3px rgba(20,92,67,0.05)' }}>
          <h3 style={{ color: DESIGN_TOKENS.COLORS.TEXT_SECONDARY, fontSize: '14px', margin: '0 0 8px 0' }}>Monthly Occupancy</h3>
          <p style={{ color: DESIGN_TOKENS.COLORS.PRIMARY_FOREST_GREEN, fontSize: '28px', fontWeight: 700, margin: 0 }}>78.4%</p>
        </div>
        <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: DESIGN_TOKENS.RADII.MD, boxShadow: '0 1px 3px rgba(20,92,67,0.05)' }}>
          <h3 style={{ color: DESIGN_TOKENS.COLORS.TEXT_SECONDARY, fontSize: '14px', margin: '0 0 8px 0' }}>Pending Requests</h3>
          <p style={{ color: DESIGN_TOKENS.COLORS.ACCENT_SUNSET_TEXT, fontSize: '28px', fontWeight: 700, margin: 0 }}>3 Pending</p>
        </div>
        <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: DESIGN_TOKENS.RADII.MD, boxShadow: '0 1px 3px rgba(20,92,67,0.05)' }}>
          <h3 style={{ color: DESIGN_TOKENS.COLORS.TEXT_SECONDARY, fontSize: '14px', margin: '0 0 8px 0' }}>Gross Payout</h3>
          <p style={{ color: DESIGN_TOKENS.COLORS.PRIMARY_FOREST_GREEN, fontSize: '28px', fontWeight: 700, margin: 0 }}>₹3,48,000</p>
        </div>
      </div>
    </main>
  );
}
