/**
 * Web only: the root HTML of every statically rendered page — search and
 * share metadata (title, description, Open Graph / Twitter card with the share
 * image), theme colour and icons. Runs in Node at build time, not in the browser.
 * A route's own `generateMetadata()` title / description replaces these defaults.
 */
import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import { Children, isValidElement, type PropsWithChildren } from 'react';

const SITE = 'https://wapp.starbuz.co';
const TITLE = 'WA Starbuz — WhatsApp inbox, CRM & campaigns';
const DESCRIPTION =
  'WA Starbuz by Starbuzz Digimark: a shared WhatsApp Business inbox with contacts, segments, templates, campaigns and wallet, on Android, iPhone and web.';
const IMAGE = `${SITE}/og-image.png`;

export default function Root({ children }: PropsWithChildren) {
  const { headNodes, bodyNodes, htmlAttributes, bodyAttributes } = useServerDocumentContext();
  // A page with its own title / description (generateMetadata) keeps only those.
  const own = Children.toArray(headNodes).filter(isValidElement) as { type: unknown; props: { name?: string; property?: string } }[];
  const hasTitle = own.some((n) => n.type === 'title');
  const hasDescription = own.some((n) => n.type === 'meta' && n.props.name === 'description');

  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <ScrollViewStyleReset />
        {/* The app is a fixed full-screen view: the page itself never scrolls or pans sideways (mobile browsers included). */}
        <style dangerouslySetInnerHTML={{ __html: 'html,body{overflow:hidden;overscroll-behavior:none;width:100%;height:100%}#root{overflow:hidden}' }} />
        {/* Crisp type, quiet thin scrollbars, a pine text selection and a clear ring for keyboard focus. */}
        <style
          dangerouslySetInnerHTML={{
            __html:
              'html{-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:optimizeLegibility}' +
              '::selection{background:rgba(11,122,94,0.22)}' +
              '*{scrollbar-width:thin;scrollbar-color:rgba(79,98,92,0.35) transparent}' +
              '::-webkit-scrollbar{width:8px;height:8px}::-webkit-scrollbar-track{background:transparent}' +
              '::-webkit-scrollbar-thumb{background:rgba(79,98,92,0.30);border-radius:8px;border:2px solid transparent;background-clip:padding-box}' +
              '::-webkit-scrollbar-thumb:hover{background:rgba(79,98,92,0.5);background-clip:padding-box}' +
              '[role=button]:focus-visible,[role=tab]:focus-visible,a:focus-visible,button:focus-visible{outline:2px solid #0B7A5E;outline-offset:2px;border-radius:10px}' +
              '@media (prefers-reduced-motion:reduce){*{transition-duration:0s!important;animation-duration:0s!important}}',
          }}
        />
        {headNodes}

        {hasTitle ? null : <title>{TITLE}</title>}
        {hasDescription ? null : <meta name="description" content={DESCRIPTION} />}
        <meta name="application-name" content="WA Starbuz" />
        <meta name="theme-color" content="#0C2A23" />
        <meta name="color-scheme" content="dark light" />
        <link rel="canonical" href={SITE} />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="manifest" href="/manifest.webmanifest" />

        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="WA Starbuz" />
        <meta property="og:url" content={SITE} />
        <meta property="og:title" content={TITLE} />
        <meta property="og:description" content={DESCRIPTION} />
        <meta property="og:image" content={IMAGE} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:alt" content="WA Starbuz: WhatsApp inbox, contacts and campaigns on one screen" />
        <meta property="og:locale" content="en_IN" />

        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={TITLE} />
        <meta name="twitter:description" content={DESCRIPTION} />
        <meta name="twitter:image" content={IMAGE} />
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
