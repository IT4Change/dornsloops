import { readFileSync } from 'node:fs'

interface LoopEntry {
  id: number
}

// Every loop gets its own prerendered page, so the deep links are real URLs.
const loops = JSON.parse(
  readFileSync(new URL('./content/loops.json', import.meta.url), 'utf8'),
) as LoopEntry[]

// release-please bumps this in the release commit, and the server builds exactly that tag —
// so the version the footer shows is the version that is live.
const { version } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version: string }

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2026-07-28',
  devtools: { enabled: false },
  ssr: true,

  css: ['~/assets/css/main.css'],

  runtimeConfig: {
    public: {
      // Absolute base URL of the deployment, e.g. https://loops.example.org.
      // Link previews need absolute URLs for image and video, so this has to be
      // set at build time — via .env or NUXT_PUBLIC_SITE_URL in the environment.
      siteUrl: '',
      version,
      // The GitHub release of that version, with its changelog. release-please tags without
      // a `v` prefix, see `.github/release-please/config.json`.
      releaseUrl: `https://github.com/ulfgebhardt/dornhoeschen.de/releases/tag/${version}`,
    },
  },

  // A dev server runs code that is ahead of the last release: say so, and link nowhere —
  // the release page would describe a different state.
  $development: {
    runtimeConfig: {
      public: {
        version: `${version}-dev`,
        releaseUrl: '',
      },
    },
  },

  app: {
    head: {
      htmlAttrs: { lang: 'de' },
      // titleTemplate lives in app.vue — a function here would be dropped when
      // the config is serialised.
      title: 'dornhoeschen.de',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'description', content: 'Eine Wand aus kurzen Videoloops.' },
        { name: 'theme-color', content: '#0b0b0f' },
        // The loops are other people's work; keep the mirror out of search results.
        { name: 'robots', content: 'noindex, nofollow' },
      ],
      link: [{ rel: 'icon', href: '/favicon.svg' }],
    },
  },

  nitro: {
    prerender: {
      crawlLinks: true,
      routes: ['/', '/404.html', ...loops.map((loop) => `/loop/${String(loop.id)}`)],
    },
  },
})
