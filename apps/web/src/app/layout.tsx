import type { Metadata } from 'next';
import React from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'GoAlong — Discover more. Go further.',
  description: 'Discover places, local experiences and lesser-known destinations across Kerala. Starting in Malappuram.',
  applicationName: 'GoAlong',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
