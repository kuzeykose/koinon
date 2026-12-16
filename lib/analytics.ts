import { track } from "@vercel/analytics";

type AnalyticsPrimitive = string | number | boolean | null | undefined;

/**
 * Central event catalogue for user behavior tracking.
 *
 * Privacy rules:
 * - Never send emails, names, usernames, free-text search queries or book titles.
 * - Only send enums, counts, durations and booleans.
 */
export type AnalyticsEventMap = {
  // Authentication
  login_started: { method: "email" | "google" };
  login_completed: { method: "email" | "google" };
  login_failed: { method: "email" | "google" };
  signup_started: { method: "email" | "google" };
  signup_completed: {
    method: "email" | "google";
    email_confirmation_required: boolean;
  };
  signup_failed: { method: "email" | "google" };
  password_reset_requested: Record<string, never>;
  password_reset_completed: Record<string, never>;
  signed_out: Record<string, never>;

  // Book discovery & shelf
  book_search_performed: {
    query_length: number;
    result_count: number;
    has_results: boolean;
  };
  book_selected: { source: "search" | "edition"; book_type: "work" | "edition" };
  book_viewed: { book_type: "work" | "edition"; in_shelf: boolean };
  book_added_to_shelf: { status: string; book_type: "work" | "edition" };
  book_status_updated: {
    status: string;
    previous_status: string | null;
    book_type: "work" | "edition";
  };
  book_progress_updated: {
    status: string;
    previous_status: string;
    progress_percent: number | null;
    has_capacity: boolean;
  };
  book_removed_from_shelf: { source: "book_page" | "shelf" };
  shelf_filter_changed: { category: string; book_count: number };
  book_editions_load_more: { page: number };

  // Communities
  community_created: Record<string, never>;
  community_joined: Record<string, never>;
  community_invite_link_copied: Record<string, never>;
  community_tab_viewed: { tab: string };

  // Pomodoro
  pomodoro_started: {
    session_type: "work" | "break";
    duration_minutes: number;
    has_book: boolean;
  };
  pomodoro_paused: { session_type: "work" | "break"; elapsed_seconds: number };
  pomodoro_resumed: { session_type: "work" | "break" };
  pomodoro_stopped: { session_type: "work" | "break"; elapsed_seconds: number };
  pomodoro_completed: {
    session_type: "work" | "break";
    duration_minutes: number;
  };
  pomodoro_settings_saved: {
    work_duration: number;
    break_duration: number;
  };

  // Profile & settings
  profile_username_updated: Record<string, never>;
  profile_privacy_updated: {
    setting: "shelf" | "statistics";
    enabled: boolean;
  };
  profile_link_copied: Record<string, never>;

  // Preferences
  theme_changed: { theme: string };
  presence_visibility_changed: { visible: boolean };
};

export type AnalyticsEventName = keyof AnalyticsEventMap;

const MAX_STRING_LENGTH = 120;

const DYNAMIC_ROUTE_SEGMENTS: Array<{
  pattern: RegExp;
  replacement: string;
}> = [
  {
    pattern: /^\/dashboard\/book\/[^/]+(\/.*)?$/,
    replacement: "/dashboard/book/[id]$1",
  },
  {
    pattern: /^\/dashboard\/profile\/[^/]+(\/.*)?$/,
    replacement: "/dashboard/profile/[userId]$1",
  },
  {
    pattern: /^\/dashboard\/communities\/[^/]+\/join\/?$/,
    replacement: "/dashboard/communities/[id]/join",
  },
  {
    pattern: /^\/dashboard\/communities\/[^/]+\/?$/,
    replacement: "/dashboard/communities/[id]",
  },
];

/**
 * Collapses dynamic route params (book keys, user ids, community slugs)
 * into route templates so analytics never receives user-identifying URLs.
 */
export function normalizeAnalyticsPath(pathname: string): string {
  if (!pathname) return "/";

  let normalized = pathname.split("?")[0].split("#")[0];

  for (const { pattern, replacement } of DYNAMIC_ROUTE_SEGMENTS) {
    if (pattern.test(normalized)) {
      normalized = normalized.replace(pattern, replacement);
      break;
    }
  }

  return normalized || "/";
}

/**
 * Normalizes a pageview URL before it is sent to Vercel Web Analytics.
 * Used as `beforeSend` so automatic pageviews also stay privacy-friendly.
 */
export function sanitizeAnalyticsUrl(url: string): string {
  try {
    const parsed = new URL(url, "http://localhost");
    const normalizedPath = normalizeAnalyticsPath(parsed.pathname);
    parsed.pathname = normalizedPath;
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return normalizeAnalyticsPath(url);
  }
}

function sanitizeProperties(
  properties: Record<string, AnalyticsPrimitive> | undefined
): Record<string, string | number | boolean | null> | undefined {
  if (!properties) return undefined;

  const sanitized: Record<string, string | number | boolean | null> = {};

  for (const [key, value] of Object.entries(properties)) {
    if (value === undefined || value === null) continue;

    if (typeof value === "string") {
      sanitized[key] = value.slice(0, MAX_STRING_LENGTH);
    } else if (typeof value === "number" && Number.isFinite(value)) {
      sanitized[key] = value;
    } else if (typeof value === "boolean") {
      sanitized[key] = value;
    }
  }

  return sanitized;
}

/**
 * Tracks a typed custom analytics event.
 * Safe to call on the server (becomes a no-op) and when analytics is blocked.
 */
export function trackEvent<K extends AnalyticsEventName>(
  event: K,
  properties: AnalyticsEventMap[K]
): void {
  if (typeof window === "undefined") return;

  const payload: Record<string, string | number | boolean | null> = {
    route: normalizeAnalyticsPath(window.location.pathname),
    ...sanitizeProperties(
      properties as Record<string, AnalyticsPrimitive> | undefined
    ),
  };

  if (process.env.NODE_ENV === "development") {
    console.debug(`[analytics] ${String(event)}`, payload);
  }

  try {
    track(String(event), payload);
  } catch (error) {
    // Analytics must never break the user experience.
    console.warn(`[analytics] Failed to track "${String(event)}"`, error);
  }
}
