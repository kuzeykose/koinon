"use client";

import { Analytics } from "@vercel/analytics/next";
import { sanitizeAnalyticsUrl } from "@/lib/analytics";

/**
 * Vercel Web Analytics wrapper that strips dynamic route identifiers and
 * query strings from automatically collected pageviews.
 */
export function AnalyticsProvider() {
  return (
    <Analytics
      debug={process.env.NODE_ENV === "development"}
      beforeSend={(event) => {
        return {
          ...event,
          url: sanitizeAnalyticsUrl(event.url),
        };
      }}
    />
  );
}
