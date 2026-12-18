import type { AppProps } from 'next/app';
import Head from 'next/head';
import '@/src/app/fonts.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import '@/src/connected/standalone.css';
import '@/src/connected/connected.css';

// Only the isolated experiences use the Pages Router.
export default function ConnectedApp({ Component, pageProps }: AppProps) {
  return (
    <>
      <Head>
        <title>BloodNet</title>
        <meta name="robots" content="noindex,nofollow" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.png" />
        <link
          rel="preload"
          href="/fonts/inter/latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </Head>
      <Component {...pageProps} />
    </>
  );
}
