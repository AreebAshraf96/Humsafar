# Account screens redesign

Login, signup, password recovery/update, email confirmation, session loading and the profile now share the booking/driver palette, typography, rounded controls and clear account states. Desktop uses a forest-green editorial panel with original abstract route artwork; mobile keeps the form in focus. Profile offers account identity, saved details, driver-check status, sign-in preferences, notifications and sign-out.

Review without signing in: http://localhost:5173/preview/account. The labelled preview makes no auth requests, creates no accounts, sends no emails and writes no real profile changes.

Actual Supabase flows remain in place. Confirmation links are verified before a session is saved; recovery opens password update; URL tokens are removed; unconfirmed sign-in stays blocked; logout clears the local session even when remote cleanup fails. Device push ownership is reset before a newly authenticated session is stored. Safe return destinations support booking, private trip hashes, chat IDs, driver, trips and profile; external destinations are rejected.

Existing profile edits save in place. First-profile setup continues to booking. Phone and gender remain optional. Common Pakistani phone formats normalize to the existing `+92` backend contract. Display names stay within the existing 60-character limit. Email confirmation is labelled separately from driver document checks. Notification permission denial never produces an enabled indicator. Password changes use the existing email-reset flow. Sign-out stops the current GPS watcher before leaving the app.

Functional checks include mocked actual login, invalid/unconfirmed credentials, signup/verification, generic recovery messages, reset/update, expired links, URL token removal, safe post-login destinations, profile saving/normalization, optional fields, notification denial, logout and onboarding. Desktop/390px/320px visual and functional preview checks passed without horizontal overflow or auth calls. These checks use isolated test data; no real account, email, driver document or contact was changed.
