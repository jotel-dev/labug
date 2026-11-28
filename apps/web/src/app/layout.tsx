import type { Metadata } from 'next';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
import './globals.css';
import { ProductProvider } from '@/components/product-context';
import { fixtureAssets } from '@/lib/fixture-assets.server';
import { OriginSchema } from '@labug/shared/v1';
import { publicWebConfiguration } from '@/lib/web-config.server';
export const metadata: Metadata = {
  metadataBase: new URL(
    OriginSchema.parse(
      process.env['LABUG_WEB_ORIGIN'] ?? 'http://127.0.0.1:3000',
    ),
  ),
  title: 'Labug — Find it. Fix it. Prove it.',
  description:
    'Independent testing. Reproducible evidence. Human-reviewed fixes.',
};
export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body
        className={`${GeistSans.variable} ${GeistMono.variable} antialiased`}
      >
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <ProductProvider
          assets={await fixtureAssets()}
          configuration={publicWebConfiguration()}
        >
          {children}
        </ProductProvider>
      </body>
    </html>
  );
}
