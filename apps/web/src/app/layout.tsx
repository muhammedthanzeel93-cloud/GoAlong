import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Kerala Tourism — God\'s Own Country',
  description: 'Official Kerala Tourism platform for discovering destinations, responsible travel, homestays, and experiences.',
};

export default function RootLayout({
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
