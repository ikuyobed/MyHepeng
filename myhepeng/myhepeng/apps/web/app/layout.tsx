import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: { default: 'MyHepeng', template: '%s · MyHepeng' },
  description: 'MyHepeng — Personal Finance Management System. Your Money, Your Control.',
  applicationName: 'MyHepeng',
};
export const viewport: Viewport = { themeColor: '#10b981', width: 'device-width', initialScale: 1 };

// Terapkan tema sebelum render agar tidak berkedip
const themeScript = `try{var t=localStorage.getItem('myhepeng-theme')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
