import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { archivo, sourceSerif4 } from '@/fonts';
import '@/styles/globals.css';
import '@/styles/public.css';
import { getWorkshopInfo } from '@/lib/public/workshop-info';

/*
 * `shadcn init` added a `Geist` face from `next/font/google` here. It was
 * removed: PROJECT_SPEC.md §9.3 requires self-hosting and says "No external
 * font requests" — the public site has to load on mobile data in a garage,
 * and a third-party request on the critical path is the thing that rule
 * exists to prevent. The two self-hosted variable faces below are the whole
 * type system; `--font-sans` is mapped onto Archivo in `globals.css`.
 */

export async function generateMetadata(): Promise<Metadata> {
  const { workshop } = await getWorkshopInfo();
  return {
    metadataBase: new URL('https://mrautomotive.se'),
    title: {
      default: `${workshop.name} | Bilverkstad i ${workshop.city}`,
      template: `%s | ${workshop.name}`,
    },
    description: `Modern bilservice, felsökning och mekaniska reparationer i ${workshop.city}.`,
    applicationName: workshop.name,
    openGraph: {
      type: 'website',
      locale: 'sv_SE',
      siteName: workshop.name,
      images: [
        {
          url: '/images/workshop-team.png',
          width: 1680,
          height: 945,
          alt: `Mekaniker arbetar med en bil hos ${workshop.name}`,
        },
      ],
    },
    twitter: { card: 'summary_large_image' },
  };
}

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  /*
   * Opts every route into dynamic rendering (H3.1). The page CSP carries a
   * per-request nonce that `proxy.ts` generates and Next stamps onto its own
   * scripts while rendering; a page prerendered at build time has no request,
   * so no nonce, and a strict policy would block all of its scripts. This is
   * the cost PROJECT_SPEC.md §5.4 accepts for a nonce-based policy: pages are
   * rendered per request instead of served from the build.
   *
   * Reading the request headers is what makes the route dynamic — the same
   * effect as `connection()`, with the nonce as a use for the value.
   */
  const nonce = (await headers()).get('x-nonce');

  return (
    <html lang="sv" className={`${archivo.variable} ${sourceSerif4.variable}`}>
      {nonce === null ? null : (
        <head>
          {/*
           * `react-remove-scroll`, which Radix dialogs use to lock scrolling,
           * injects a `<style>` and reads this global to stamp the nonce on
           * it. Next sets the global itself only under webpack; under
           * Turbopack nothing does, and opening any dialog is a CSP
           * violation. Found by e2e/csp.spec.ts, not by reading.
           *
           * A plain inline `<script>`, deliberately not `next/script` with
           * `strategy="beforeInteractive"`: that strategy postponed hydration
           * until after the `load` event (measured: the first `/` keypress on
           * `/admin` opened the search 1 time in 6 against 6 in 6 without it),
           * which broke `customers-vehicles.spec.ts` F6.6.1. The browser runs
           * this one while parsing `<head>`, before any chunk, and React only
           * ever renders it on the server — the root layout is a server
           * component. The nonce is base64, so `JSON.stringify` cannot close
           * the script.
           */}
          <script
            nonce={nonce}
            dangerouslySetInnerHTML={{
              __html: `self.__webpack_nonce__ = ${JSON.stringify(nonce)};`,
            }}
          />
        </head>
      )}
      <body>{children}</body>
    </html>
  );
}
