// Nuxt configuration. All runtime settings come from environment variables (PR-1), see .env.example.
export default defineNuxtConfig({
  compatibilityDate: '2026-01-01',
  devtools: { enabled: false },
  modules: ['nuxt-auth-utils', 'nuxt-security', '@nuxt/eslint'],
  css: ['~/assets/main.css'],

  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'Price Change Explainer',
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }],
    },
  },

  runtimeConfig: {
    // The session cookie is sealed with a secret derived from NUXT_APP_SECRET (32+ characters). Required; never committed.
    session: {
      maxAge: 60 * 60 * 8,
      cookie: {
        sameSite: 'strict',
        httpOnly: true,
        // NUXT_SESSION_COOKIE_SECURE=true when served over HTTPS (PR-6)
        secure: false,
      },
    },
  },

  // PR-10 / PR-11: security headers, request size limit, API rate limit
  security: {
    headers: {
      contentSecurityPolicy: {
        'default-src': ['\'self\''],
        'img-src': ['\'self\'', 'data:'],
        'script-src': ['\'self\'', '\'strict-dynamic\'', '\'nonce-{{nonce}}\''],
        'style-src': ['\'self\'', '\'unsafe-inline\''],
        'connect-src': ['\'self\''],
        'frame-ancestors': ['\'none\''],
        'form-action': ['\'self\''],
        'base-uri': ['\'none\''],
        'object-src': ['\'none\''],
        'upgrade-insecure-requests': false,
      },
      xFrameOptions: 'DENY',
      xContentTypeOptions: 'nosniff',
      referrerPolicy: 'no-referrer',
      crossOriginEmbedderPolicy: false,
      strictTransportSecurity: false,
    },
    requestSizeLimiter: { maxRequestSizeInBytes: 100_000, maxUploadFileRequestInBytes: 1_000_000 },
    rateLimiter: { tokensPerInterval: 6000, interval: 60_000, headers: false, throwError: true }, // per address, counting the internal calls a page makes; sign-in and AI have stricter limits of their own
    xssValidator: false, // input is validated with zod and every output is encoded by Vue instead
    corsHandler: false,
  },

  nitro: {
    // The versioned prompt is bundled with the server, so it is the same from source, in Docker and in the installer
    serverAssets: [{ baseName: 'prompts', dir: '../prompts' }],
  },

  typescript: { strict: true },
})
