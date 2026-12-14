import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'GoAlong for Partners',
  description: 'A future workspace for local guides, stays and tourism businesses on GoAlong.',
  applicationName: 'GoAlong',
};

export default function BusinessLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body style={{ margin: 0, padding: 0, fontFamily: 'Inter, sans-serif', backgroundColor: '#F8F7F1', color: '#202A25' }}>{children}</body></html>;
}
