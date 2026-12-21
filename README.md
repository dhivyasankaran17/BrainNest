# BrainNest

A private, voice-first journal and life organizer. Speak or type one brain dump; BrainNest files it into your diary, tasks, ideas, calendar events, reminders and lists. You never decide where something goes.

**Status: Phase 1 (MVP).** Works in Expo Go on an iPhone.

| Built in Phase 1 | Coming later |
| --- | --- |
| Onboarding with the privacy mode choice (local-only works; encrypted sync shown as "coming soon") | 1b: in-app mic button (needs a development build) |
| One capture box on Today. Text, or your keyboard's dictation mic | 2: Calendar tab, phone-calendar sync, reminder notifications, location |
| AI sorting with Claude (your own key), a "Sorted" review card with Edit and Undo | 3: morning check-in, weekly summary, mood trends, search everywhere, Face ID, export and import, backup setting |
| Unsorted queue: offline, no key, or low-confidence items wait here | 4: end-to-end encrypted sync (only when you ask for it) |
| Diary with a 1–10 mood scale, search, typed place label | |
| Tasks: overdue first, tap to complete, snooze to tomorrow, quick add | |
| Ideas vault with tags, search, and "Make task" | |
| Lists tab (Groceries and any list you create): tick, add, clear ticked | |
| On-device keyword rules as a no-AI fallback | |

Events you dictate are already saved and show on Today under "Coming up". The Calendar tab arrives in Phase 2. Grocery shopping you mention ("I need to buy milk, eggs and spinach") goes to the Groceries list in the Lists tab.

---

## Run it on your iPhone (Expo Go)

You need a computer (Mac or Windows) and your iPhone, ideally on the same Wi-Fi.

1. **On the iPhone:** install **Expo Go** from the App Store.
2. **On the computer:** install **Node.js** (the "LTS" version) from nodejs.org.
3. Open Terminal (Mac) or PowerShell (Windows) and run these, one at a time:
   ```bash
   git clone https://github.com/dhivyasankaran17/BrainNest.git
   ```
   ```bash
   cd BrainNest
   ```
   ```bash
   git checkout claude/amazing-shannon-jovtj8
   ```
   ```bash
   npm install
   ```
   ```bash
   npx expo start
   ```
4. A QR code appears in the terminal. Open the iPhone **Camera**, point it at the QR code, and tap the "Open in Expo Go" banner.
5. If the phone can't connect (different networks, office Wi-Fi), stop the server with Ctrl+C and run `npx expo start --tunnel` instead.

### Getting updates

When there is a new version, stop the server (Ctrl+C) and run these in the BrainNest folder. `git stash` sets aside the small change `npm install` makes to `package-lock.json`, which would otherwise block the update.
```bash
git stash
```
```bash
git pull
```
```bash
npm install
```
```bash
npx expo start
```
Then check **Settings → About** on the phone: the version number should match the one in `app.json`. If it doesn't, shake the phone in Expo Go and tap **Reload**.

If Expo Go says the project's SDK version is not supported, update Expo Go from the App Store. This project uses Expo SDK 58.

## Where to paste your Anthropic API key

AI sorting uses **your own** Anthropic key. Your words go straight from your phone to Anthropic. There is no BrainNest server.

1. In a browser, go to **console.anthropic.com** and sign in (or create an account).
2. Under **Billing**, add a little credit. Sorting uses the low-cost Haiku model; one capture typically costs a small fraction of a cent.
3. Open **API keys** → **Create key**, name it "BrainNest", and copy it (it starts with `sk-ant-`).
4. In BrainNest, paste it either during onboarding or later under **Settings → AI sorting & API key**, then tap **Save key**. The app tests it right away.

The key is stored in the iPhone's secure Keychain, on this device only. To remove it, tap **Remove key** in the same screen.

## What the privacy settings mean

- **Keep it only on this phone (default):** your journal lives in the app's private storage on this phone. No account and no BrainNest server. The one exception is AI sorting, if you turn it on.
- **AI sorting on:** the text of each capture, plus today's date, time and timezone, is sent to Anthropic using your key. Anthropic states that API inputs and outputs are deleted within 30 days and are not used for training.
- **On-device rules / Off:** nothing leaves your phone. Rules do a basic keyword sort; with Off, captures wait in Unsorted for you to file.
- **Phone backups:** on iPhone, this early version may still be included in your iCloud Backup if that is turned on. A "keep BrainNest out of iCloud Backup" setting (on by default) comes in Phase 3, along with export and import. Android device backup is already off.
- **Sync across devices:** shown in onboarding and Settings but marked "coming soon" until Phase 4.

No analytics, no ads, no tracking SDKs, no crash reporting.

## Phase 1 test checklist

1. **Onboarding:** Get started → choose "Keep it only on this phone" → paste your key (or skip) → Start journaling.
2. **Spec example 1:** on Today, type or dictate *"I'm so overwhelmed today, the kids fought all morning. I need to call the dentist tomorrow. Idea: Tamil alphabet coloring book as a Diwali gift set."* → Save. The Sorted card should show a Diary entry (low mood), a Task due tomorrow, and an Idea.
3. Tap **Undo** on one item. It's crossed out and gone from its tab. Tap **Edit** on another, change it, and Save.
4. **Example 2:** *"Remind me to pay the electricity bill on Friday"* → task due Friday with a 9 AM reminder time. (The notification itself arrives in Phase 2.)
5. **Example 3:** *"Meeting with my uncle next Tuesday at 6pm about SpeakApp"* → an event (shown under "Coming up" on Today) with a reminder 1 hour before.
6. **Example 4:** *"Add milk, eggs and spinach to the grocery list"* (or *"I need to buy milk eggs and spinach"*) → three items on Groceries in the **Lists** tab.
7. **Offline:** turn on Airplane Mode and save a capture. It says it's waiting in Unsorted. Turn Airplane Mode off and reopen the app; it sorts on its own (or tap **Sort with AI** in Unsorted).
8. **Diary:** open an entry, tap a mood face, add a place, Save. Try search.
9. **Tasks:** tick one done, tap **Tomorrow** to snooze one, quick-add one.
10. **Ideas:** add tags, filter by a tag chip, then **Make task**.
11. **AI off:** Settings → AI sorting → **On-device rules**, and try the examples again. Then try **Off**: captures go to Unsorted, where you choose "Save as diary/task/idea".
12. **Dark mode:** switch the iPhone to dark mode; the app follows.

## For developers

```bash
npm run typecheck
```
```bash
npm test
```

- `src/app/` – screens (expo-router). `(tabs)/` holds Today, Diary, Tasks, Ideas, Settings; `edit/[kind]/[id].tsx` is the shared edit/new screen; `unsorted.tsx` is the queue.
- `src/db/` – SQLite schema and repository. Every row has a UUID `id`, `updated_at` and a `deleted_at` tombstone, ready for Phase 4 sync. `pending_items` holds low-confidence items awaiting confirmation; `settings` holds non-secret preferences.
- `src/lib/claude.ts` – the only network call (Anthropic Messages API, direct from the phone). The model name is in `src/config.ts`.
- `src/lib/sortSchema.ts` – the item schema plus a strict validator; `ruleSorter.ts` is the on-device fallback; `sorter.ts` files items and handles undo and the Unsorted queue.
- Dependencies: Expo SDK 58, expo-router, expo-sqlite, expo-secure-store, zustand. Nothing that collects data.
