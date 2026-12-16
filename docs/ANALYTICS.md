# Analytics

Koinon uses [Vercel Web Analytics](https://vercel.com/docs/analytics) for page views and custom events. The integration is privacy-conscious and does not require any additional third-party SDK.

## How it works

- **Page views** are collected automatically by `<Analytics />` via `components/analytics/analytics-provider.tsx`.
- **Custom events** are sent with `trackEvent()` from `lib/analytics.ts`.
- In production events are sent to Vercel Web Analytics. In development they are logged to the browser console (`[analytics] ...`) instead of being recorded.

### URL normalization

Automatic page views and custom event `route` properties pass through `normalizeAnalyticsPath()` / `sanitizeAnalyticsUrl()`, which replace dynamic identifiers and strip query strings:

- `/dashboard/book/OL123W` → `/dashboard/book/[id]`
- `/dashboard/profile/42` → `/dashboard/profile/[userId]`
- `/dashboard/communities/my-club` → `/dashboard/communities/[id]`
- `/dashboard/communities/my-club/join` → `/dashboard/communities/[id]/join`

### Privacy

Never send personally identifiable information or user content in event properties. The helper only accepts primitive values (`string`, `number`, `boolean`, `null`) and truncates strings to 120 characters.

Do **not** send:

- emails, names, usernames, user IDs
- book titles, authors, ISBNs, Open Library keys
- search queries (only `query_length` is sent)

## Event catalogue

All event types and their properties are defined in `AnalyticsEventMap` in `lib/analytics.ts`. TypeScript enforces the property shape at the call site.

| Area | Events |
| --- | --- |
| Authentication | `login_started`, `login_completed`, `login_failed`, `signup_started`, `signup_completed`, `signup_failed`, `password_reset_requested`, `password_reset_completed`, `signed_out` |
| Books & shelf | `book_search_performed`, `book_selected`, `book_viewed`, `book_added_to_shelf`, `book_status_updated`, `book_progress_updated`, `book_removed_from_shelf`, `shelf_filter_changed`, `book_editions_load_more` |
| Communities | `community_created`, `community_joined`, `community_invite_link_copied`, `community_tab_viewed` |
| Pomodoro | `pomodoro_started`, `pomodoro_paused`, `pomodoro_resumed`, `pomodoro_stopped`, `pomodoro_completed`, `pomodoro_settings_saved` |
| Profile & settings | `profile_username_updated`, `profile_privacy_updated`, `profile_link_copied` |
| Preferences | `theme_changed`, `presence_visibility_changed` |

Every custom event automatically includes a normalized `route` property.

## Adding a new event

1. Add the event name and property type to `AnalyticsEventMap` in `lib/analytics.ts`.
2. Call `trackEvent("my_event", { ... })` from the relevant client component.

## Enabling in Vercel

Enable **Web Analytics** for the project in the Vercel dashboard and deploy. No environment variables are needed. To view custom events, open the project's Analytics tab and filter by event name.

## Local development

Run `pnpm dev`. Tracked events and page views are printed in the browser console; they are not sent to Vercel.
