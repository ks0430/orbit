# Orbit · 念环

A thought timeline: write many short thoughts a day, like chatting with yourself. Orbit groups them by
time (a **session** = notes less than 20 minutes apart) and shows them as a day list, session cards,
chat bubbles, the week's notes (Monday to Sunday), a month calendar that scrolls on from month to month, a board of tag
bubbles, and a recap.

Swipe a note left for its options (status, tags, edit, copy, select, move to today, delete), right to mark it done; with a mouse, drag it
left, or use the actions that appear beside the note on hover. On wide screens the options pop up as one strip just above the writing box, in sight however
long the note is (right above the note itself when they would cover it there); on phones and in the apps they are a sheet from the bottom with a line for each: the three statuses with their words,
then Edit, Copy, Select text, Select notes, Move to today and Delete, then the tags on as many lines as they need. The list never moves for them, and the note they belong to is tinted. They open with a long press anywhere
on the note (a finger selects no text then: Copy in the options copies the note, and Select text opens its words on a page where a part can be selected); the Appearance page can set a swipe left instead. A note on an earlier day can be moved to today: it
keeps a small "from Mon 14 Dec" that opens its history (written, each status, each move), and the day it left keeps a faded trace that leads to it. ‹ › step through the days, and the date opens a month calendar.
One top bar on every span: the title (the menu: Notes, Board, Recap, and the settings), the date with ‹ ›, Day · Week · Month, then undo, filter and search. Day's four layouts are behind one button. Week and Month show each day's notes and lead to the day; Month draws only the weeks near what is in sight, and the bar names the month in sight.
Undo (top bar, or beside the writing box on a phone; Cmd/Ctrl+Z) goes back through every change since the app was opened.

- **App**: Expo (SDK 58) + React Native + TypeScript + Expo Router, Reanimated, Gesture Handler,
  expo-blur, react-native-svg. Runs on iOS, Android and the web.
- **Offline first**: notes save to the device at once (expo-sqlite on phones, localStorage on the web)
  and sync in the background (last write wins on `updated`, soft deletes).
- **Backend**: one Lambda with a function URL (`api/`), DynamoDB `orbit` (on demand), Cognito user pool
  (Essentials) for sign-in, S3 + CloudFront for the web build. No servers, no NAT; about $0 a month at
  personal volume.

## Layout

```
src/app/        screens (Expo Router): index (Timeline), board, review/[tag], recap, appearance, login, auth/callback
src/lib/        notes.ts (tags, sessions, days; unit-tested), calendar.ts (the spans: calendar weeks, the scrolling Month, what fits in a cell; unit-tested), store.tsx (state + sync),
                swipe.ts + tray.ts (how far a swipe goes, the long press, what a note's options hold), trayPref.ts (swipe or long press), rich.ts (Markdown subset in notes), compose.ts (list / bold / paste edits, "/" commands), htmlToMd.ts (pasted HTML),
                richDoc.ts / richState.ts / richEdit.ts (the web's rich writing box, behind its switch on the Appearance page: Markdown <-> editor state, and what the editor does; unit-tested),
                themes.ts (12 element themes, Clear Glass, Classic and Classic Grey, contrast), moon.ts (phases), photo.web.ts (background photo, kept in
                this browser), db.ts / db.web.ts (local store), tokens.ts, google(.web).ts, email.ts (sign-in)
src/ui/         ThemeProvider (tokens, cross-fade), Classic* (the first look: its header and day views), Element + Backdrop (the artwork), header, Menu (the title's menu), composer, sheets, calendar (the date picker), DayViews, CalendarViews (Week and Month),
                NoteRow (swipe, long press + hover actions), NoteTray (the options strip above the writing box, and what the options do), NoteSheet (the same options as a sheet, on phones), Moved (a moved note's "from" label, history and trace),
                RichField.web (the rich writing box: Lexical, loaded only when its switch is on; the apps bundle the empty RichField.tsx)
assets/elements/ the artwork: full size (only the active one loads) and thumbs (Appearance page)
public/         index.html: sets the saved page colour before the first paint; sounds/ (the quest book, web only)
api/            lambda_function.py (JWT check with the standard library, /sync, /notes, AI hooks), agents.py (keys for agents and /mcp), quests.py (what an agent may do with a quest book), quest_map.py (where its quests stand)
infra/          setup.sh (create / update everything, writes infra.json), google.sh, deploy-web.sh
scripts/        import_timeline.py (old learning-notes timeline -> an Orbit account)
```

## Run

```bash
npm install
npm test            # unit tests (grouping, tags, aggregation)
npm run typecheck
npx expo start      # press w for the web, or scan the QR code with Expo Go
```

Demo data without an account: open the web app with `?demo=1` (e.g. `http://localhost:8081/?demo=1`).
Deep links for a view: `/?date=2026-12-14&view=sessions`, `/?scope=week`, `/?scope=month`.

## Deploy

Needs the personal AWS account's credentials in the environment (`AWS=` can point at the CLI).

```bash
infra/setup.sh        # re-runnable: table, bucket, CloudFront, Cognito, Lambda + URL; writes infra.json
infra/deploy-web.sh   # builds the web app and uploads it (also re-run setup.sh after Lambda changes)
infra/preview.sh      # once: a second web address for reviewing a branch before it goes live (writes infra.preview.json)
infra/deploy-web.sh preview   # uploads the checked-out branch there; it uses the live sign-in and the live notes
```

## Sign-in

1. **Google** (primary): Cognito managed login with Google as the identity provider, code flow with
   PKCE. Web redirects back to `<site>/auth/callback`; phones use `orbit://auth/callback`.
   Turn it on with the Google OAuth client:
   `GOOGLE_CLIENT_SECRET=... infra/google.sh <client-id>` (stores the secret in SSM
   `/personal/orbit/google-oauth-client-secret`, adds the provider, re-runs setup.sh so `infra.json`
   says `"google": true`; then redeploy the web app).
   In Google Cloud, the Web client needs:
   - Authorized JavaScript origin: `https://orbit-ks0430.auth.ap-southeast-2.amazoncognito.com`
   - Authorized redirect URI: `https://orbit-ks0430.auth.ap-southeast-2.amazoncognito.com/oauth2/idpresponse`
2. **Email code** (fallback): Cognito `USER_AUTH` with `EMAIL_OTP`. Cognito's own email sender is used
   (about 50 emails a day per account); move to SES for more.
3. **This device only**: no account; notes move into the account on the first sign-in.

Apple: not set up yet (needs an Apple Developer account: a Services ID, a Sign in with Apple key, team id).

## Import the old timeline

```bash
scripts/import_timeline.py export --out ../_tmp/orbit-export/timeline.json   # personal notes: never commit
scripts/import_timeline.py import --email you@example.com --file ../_tmp/orbit-export/timeline.json
```

The account must exist (sign in once). Re-running skips notes already imported.

## AI (later)

Session titles and tag summaries use a local fallback (the first words of the first note; "from … to …").
The Lambda has `/ai/titles` and `/ai/summary` hooks that return null today; wire them to Claude Haiku
once a personal Anthropic API key is in SSM.
