import posthog from 'posthog-js';

export const initAnalytics = () => {
  if (import.meta.env.PROD) {
    posthog.init(import.meta.env.VITE_POSTHOG_KEY, {
      api_host: 'https://app.posthog.com',
      persistence: 'localStorage',
      autocapture: true,
      capture_pageview: true,
      capture_pageleave: true,
    });
  }
};

export const analytics = {
  identify: (userId: string, traits?: Record<string, any>) => {
    if (import.meta.env.PROD) {
      posthog.identify(userId, traits);
    }
  },

  track: (event: string, properties?: Record<string, any>) => {
    if (import.meta.env.PROD) {
      posthog.capture(event, properties);
    } else {
      console.log(`[Analytics] ${event}:`, properties);
    }
  },

  page: (name?: string) => {
    if (import.meta.env.PROD) {
      posthog.capture('$pageview', { name });
    }
  },

  reset: () => {
    if (import.meta.env.PROD) {
      posthog.reset();
    }
  }
};