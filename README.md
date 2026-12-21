# BrainNest

A private, voice-first journal and life organizer. Talk for a minute: BrainNest files your diary, tasks, ideas, events and lists — and quietly notes sleep, water, meals, movement and energy so you can see your own baseline.

**Status: Phase 1 + 1b + 2 (version 0.3.0).**

| Built | Coming later |
| --- | --- |
| Onboarding: privacy mode, AI sorting, your own goal, routine, check-ins | 3: Calendar tab and phone-calendar sync, reminder notifications, search everywhere, Face ID, export/import, backup setting, weekly summary with health baseline |
| Today: one capture box, **in-app mic** (development build), quick taps (water, caffeine, meal, move, quick win), up to three follow-up questions, check-in cards | 4: patterns engine (what tends to go with your better and harder days), one observation a day |
| AI sorting with Claude (your key) **or** on-device rules: diary, tasks, ideas, events, lists **and health signals**, with a Sorted card (edit/undo each one) | 5 (only when you ask): end-to-end encrypted sync |
| Morning and evening check-ins (local notifications), optional midday pulse | Apple Health / Health Connect (optional, read-only) |
| Diary with 1–10 mood, search, place label, and a **day view** with that day's health timeline | |
| Tasks, Ideas, Lists (Groceries first) | |
| **Patterns** tab: 7- and 30-day baseline for sleep, mood, energy, water, movement — averages, ranges, best/hardest day, days logged. No scores, no claims | |

Tabs: **Today · Diary · Tasks · Patterns · More** (Ideas, Lists, Settings).

No photos anywhere (by design). No analytics, ads or tracking. Wellness journaling, not medical advice.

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
   npm run go
   ```
4. A QR code appears in the terminal. Open the iPhone **Camera**, point it at the QR code, and tap the "Open in Expo Go" banner.
5. If the phone can't connect (different networks, office Wi-Fi), stop the server with Ctrl+C and run `npx expo start --go --tunnel` instead.

In Expo Go everything works **except the in-app mic button** (it is hidden there; use the mic on your keyboard). Check-in notifications do work in Expo Go.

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
npm run go
```
Then check **More → Settings → About** on the phone: the version number should match the one in `app.json`. If it doesn't, shake the phone in Expo Go and tap **Reload**.

If Expo Go says the project's SDK version is not supported, update Expo Go from the App Store. This project uses Expo SDK 58.

## The in-app mic: a development build (Phase 1b)

The big mic button uses Apple's speech recognition **on the iPhone itself** (audio is never sent to a speech server). That part is native code that Expo Go doesn't include, so you install your own copy of BrainNest on the phone — a "development build". You do this once (and again only when we add another native feature). After that, everyday code updates still arrive the quick way, with `npm run dev`.

Pick **one** of these two routes.

### Route A — EAS (Expo's cloud builds; no Mac needed)
Needs a paid **Apple Developer Program** membership (US$99/year), because Apple only lets paid accounts install builds sent from the cloud.

1. Create a free account at **expo.dev** (separate from GitHub).
2. On your computer, in the BrainNest folder:
   ```bash
   npx eas-cli@latest login
   ```
   ```bash
   npx eas-cli@latest device:create
   ```
   The second command gives you a link/QR code. Open it on the iPhone and follow the steps to register it.
3. Turn on **Developer Mode** on the iPhone: Settings → Privacy & Security → Developer Mode → On (the phone restarts).
4. Start the build. It runs in Expo's cloud and takes about 10–20 minutes. It will ask you to sign in with your Apple ID; say yes to letting it manage certificates.
   ```bash
   npx eas-cli@latest build --profile development --platform ios
   ```
   If it says the bundle identifier `com.brainnest.app` is taken, change `ios.bundleIdentifier` in `app.json` to something unique like `com.yourname.brainnest` and run it again.
5. When it finishes, open the link it prints on your iPhone and tap **Install**.
6. From now on, start the server with:
   ```bash
   npm run dev
   ```
   and open the **BrainNest** app on your phone (not Expo Go). It finds your computer automatically, or scan the QR code with the iPhone Camera.

### Route B — your Mac with Xcode (free Apple ID is enough)
1. Install **Xcode** from the Mac App Store and open it once.
2. Plug the iPhone into the Mac with a cable, unlock it, and tap **Trust**. Turn on Developer Mode (Settings → Privacy & Security → Developer Mode).
3. In the BrainNest folder:
   ```bash
   npx expo run:ios --device
   ```
   Pick your iPhone from the list. Xcode builds and installs BrainNest (the first build takes a while). With a free Apple ID the app stops opening after 7 days; just run the command again.
4. On the iPhone: Settings → General → VPN & Device Management → trust your Apple ID, then open BrainNest.

### Using the mic
Tap 🎙️ on Today and talk; tap ■ (or **Stop & save**) when you're done. The first time, iOS asks for **Microphone** and **Speech Recognition** — say Allow. If your iPhone can't transcribe your language on-device, BrainNest tells you and you use the keyboard's mic instead. It never falls back to sending audio to a server.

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
- **Health notes:** stored on the phone like the diary. Taps and check-ins never leave it. Health details you *say* in a brain dump are part of the capture text, so they go to Anthropic only when AI sorting is on. Check-in reminders are scheduled by the phone itself (BrainNest has push notifications switched off entirely).
- **Sync across devices:** shown in onboarding and Settings but marked "coming soon".

No analytics, no ads, no tracking SDKs, no crash reporting.

## Phase 2 test checklist (health)

The full list for 1b + 2 is in **TESTING.md**. The short version:

Start with a clean slate if you like: More → Settings → **Erase all data on this phone**. Then go through onboarding again; at "What do you most want to understand or improve?" pick **Energy**, and keep the check-ins on (allow notifications).

1. **One brain dump → diary + task + health signals.** On Today, tap 🎙️ (or type / use the keyboard mic) and say:
   *"Slept badly, woke at 6:30, eggs and coffee for breakfast, walked 30 minutes after lunch, feeling tired, call the dentist tomorrow"*
   The Sorted card should show a **Diary** entry, a **Task** "Call the dentist" due tomorrow, and **Health** lines: Woke up 6:30 AM, Sleep quality 2/5, Coffee 8:00 AM, Breakfast: eggs, coffee, Walk 30 min, Energy 2/5 ("a guess from your words"). Tap **Edit** or **Undo** on any of them.
2. **Follow-up questions (max three).** Under the Sorted card you get at most three short questions, picked for the Energy goal and the time of day. For that dump: *"Sounds like you slept badly — call it 2 out of 5?"* and *"Sounds like energy was low — call it 2 out of 5?"* (confirming guesses), plus *"How much water so far today?"* if it's after midday. Tap a chip, or **Skip**. A skipped question doesn't come back today, and comes back less often if you keep skipping it.
3. **One water tap.** Tap 💧 under the capture box: "Added 250 ml water · Undo". Long-press 💧 for a custom amount.
4. **Morning check-in.** Either wait for the notification at your morning time, or set it two minutes from now in More → Settings → **Health tracking & check-ins** and Save. Tap the notification: it opens the check-in (sleep, rested, mood, energy, body, today's plan, one priority). If yesterday's mood was 4/10 or lower (or marked a big day), it starts with *"Yesterday sounded heavy. How are you feeling this morning?"* You can also open it from the card on Today.
5. **Day view.** Diary → tap a day's **Day view ›**: entries, then the health timeline in time order.
6. **Patterns.** The 7/30-day baseline fills in as you log. It shows only averages, ranges and days logged — no scores or claims.
7. **Without AI.** More → Settings → AI sorting → On-device rules, and repeat step 1: the same signals are found on the phone with nothing sent anywhere.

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
- `src/health/` – health logic, all pure and unit-tested: `metrics.ts` (metrics, modules, goals), `healthRules.ts` (on-device extraction), `gapPrompts.ts` (the max-three follow-ups), `stats.ts` (Patterns baseline), `checkinText.ts`; `checkins.ts` schedules local notifications; `actions.ts` connects them to the screens.
- `src/lib/speech.ts` – in-app dictation, on-device only; loaded only in a development build.
- `src/lib/claude.ts` – the only network call (Anthropic Messages API, direct from the phone). The model name is in `src/config.ts`.
- `src/lib/sortSchema.ts` – the item schema plus a strict validator; `ruleSorter.ts` is the on-device fallback; `sorter.ts` files items and handles undo and the Unsorted queue.
- `health_signals` holds every health fact (metric, value, time, source, confidence, confirmed) with UUID, `updated_at` and tombstones; a day view is always computed from it. `health_settings` holds goals, modules, routine, check-in times and skip counts.
- Dependencies: Expo SDK 58, expo-router, expo-sqlite, expo-secure-store, expo-notifications (local only, remote push disabled), expo-speech-recognition (on-device), expo-dev-client, zustand. Nothing that collects data.
