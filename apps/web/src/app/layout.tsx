import type { Metadata } from 'next';
import React from 'react';
import { AppProviders } from '@/lib/authContext';
import './globals.css';

export const metadata: Metadata = {
  title: 'MediCore — Hospital & Patient Care Platform',
  description:
    'Synthetic hospital operations platform with role-based and record-scoped access control.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
