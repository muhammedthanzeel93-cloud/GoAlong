import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Kerala RT Mission — State Governance & Admin Desk',
  description: 'Official Kerala Responsible Tourism Mission and DTPC administration portal.',
};

export default function AdminLayout({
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
