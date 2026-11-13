import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Keram Partner Portal — Business Dashboard',
  description: 'Operations, room inventory, availability calendars, and bookings management for hotels, homestays, and tour operators.',
};

export default function BusinessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body style={{ margin: 0, padding: 0, fontFamily: 'Inter, sans-serif', backgroundColor: '#F8F7F1', color: '#202A25' }}>
        {children}
      </body>
    </html>
  );
}
