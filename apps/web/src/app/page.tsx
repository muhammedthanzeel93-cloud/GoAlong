import React from 'react';
import { KERALA_DISTRICTS, DESIGN_TOKENS } from '@keram/constants';

export default function WebHomePage() {
  return (
    <main style={{ maxWidth: '1280px', margin: '0 auto', padding: '48px 24px' }}>
      <header style={{ marginBottom: '40px', borderBottom: `1px solid ${DESIGN_TOKENS.COLORS.SURFACE_DIM}`, paddingBottom: '24px' }}>
        <h1 style={{ color: DESIGN_TOKENS.COLORS.PRIMARY_FOREST_GREEN, fontSize: '36px', marginBottom: '8px' }}>
          Kerala Tourism — God&apos;s Own Country
        </h1>
        <p style={{ color: DESIGN_TOKENS.COLORS.TEXT_SECONDARY, fontSize: '18px', margin: 0 }}>
          Kerala Nature + Premium Travel Experience Platform
        </p>
      </header>

      <section style={{ backgroundColor: DESIGN_TOKENS.COLORS.SURFACE_WHITE, borderRadius: DESIGN_TOKENS.RADII.LG, padding: '32px', boxShadow: '0 4px 8px -1px rgba(20, 92, 67, 0.08)' }}>
        <h2 style={{ color: DESIGN_TOKENS.COLORS.PRIMARY_FOREST_GREEN, fontSize: '24px', marginTop: 0 }}>
          Explore Kerala&apos;s 14 Districts
        </h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '16px', marginTop: '20px' }}>
          {KERALA_DISTRICTS.map((district) => (
            <div
              key={district}
              style={{
                backgroundColor: DESIGN_TOKENS.COLORS.SECONDARY_LIGHT,
                border: `1px solid ${DESIGN_TOKENS.COLORS.SECONDARY_NATURE_GREEN}`,
                borderRadius: DESIGN_TOKENS.RADII.SM,
                padding: '16px',
                textAlign: 'center',
                fontWeight: 600,
                color: DESIGN_TOKENS.COLORS.PRIMARY_FOREST_GREEN,
              }}
            >
              {district}
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
