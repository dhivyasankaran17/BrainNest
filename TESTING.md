# BrainNest 0.3.0 — test checklist (Phase 1b + Phase 2)

Tick each box as you go. If something fails, note the **exact words you said or typed**, the **time of day**, and a screenshot. That's all needed to fix it.

Before you start: install the development build on your iPhone (see "The in-app mic" in README.md), open **More → Settings → About** and check it says **0.3.0**. For a clean start: More → Settings → **Erase all data on this phone**.

---

## A. Install and first launch

- [ ] The BrainNest app (not Expo Go) opens on the iPhone and shows the welcome screen (or Today, if you didn't erase).
- [ ] Onboarding goes: Welcome → Your data → AI sorting → **What do you most want to understand or improve?** → Your routine → You're set.
- [ ] Goal screen: you can pick one goal, then an optional second goal; "Continue" is disabled until you pick one; **"Skip — keep it light"** also works.
- [ ] Routine screen: the "Your health notes & privacy" card explains that taps and check-ins never leave the phone and that health details you *say* go to Anthropic only when AI sorting is on.
- [ ] When check-ins are on and you tap **Save and continue**, iOS asks to allow notifications. Test once with **Allow** (and in section H once with **Don't Allow**).
- [ ] Tabs at the bottom: **Today · Diary · Tasks · Patterns · More**. More contains Ideas, Lists, Settings.

## B. Phase 1b — the in-app mic

- [ ] Today shows a round 🎙️ button next to Save, and the hint "Tap the mic and talk…".
- [ ] First tap: iOS asks for **Microphone** and then **Speech Recognition**. Allow both.
- [ ] While you talk, words appear live in the capture box; the button turns into ■ and the hint says "Listening…".
- [ ] Tap ■: listening stops and the text stays. Tap 🎙️ again: new words are **added after** the existing text, not replacing it.
- [ ] Tap **Stop & save** while listening: it stops and saves in one tap.
- [ ] Punctuation is added automatically (full stops, commas) — at least roughly.
- [ ] **Airplane Mode on**, then dictate: it still works (proof that speech is turned into text on the phone).
- [ ] Silence: start the mic and say nothing — after a while you get "I didn't hear anything…", no crash.
- [ ] Deny test: iPhone Settings → BrainNest → turn **Microphone** off, then tap 🎙️ — you get a friendly message pointing to the keyboard mic, typing still works. Turn it back on afterwards.
- [ ] The keyboard's own mic still works in the text box (fallback).
- [ ] A capture made with the in-app mic is saved and sorted the same way as typed text.

## C. One brain dump → diary + task + health signals

Say or type: *"Slept badly, woke at 6:30, eggs and coffee for breakfast, walked 30 minutes after lunch, feeling tired, call the dentist tomorrow"*

Test it **twice**: once with **On-device rules** (More → Settings → AI sorting) and once with **AI sorting + your key**.

- [ ] Sorted card shows a **Diary** entry and a **Task** "Call the dentist" due tomorrow.
- [ ] Sorted card shows **Health** lines: Woke up 6:30 AM · Sleep quality 2/5 · Coffee 8:00 AM · Breakfast: eggs, coffee · Walk 30 min · Energy 2/5.
- [ ] "Energy 2/5" (and "Sleep quality 2/5") say *"A guess from your words — you can confirm it"*.
- [ ] **Undo** on one health line crosses it out; it is gone from the Diary day view.
- [ ] **Edit** on a health line opens it with value, date and time; change it, Save; the Sorted card shows the new text.
- [ ] Same dump dictated **without any commas** gives the same result.
- [ ] Things you *plan* are not logged as done: *"I need to go for a run tomorrow"* → a task, **no** exercise signal.
- [ ] A health-only dump (try it after 3pm): *"Had 2 glasses of water and a tea at 3pm"* → water 500 ml (with a 250 ml glass) + tea at 3:00 PM, **no** stray diary entry waiting in Unsorted.
- [ ] Other phrases worth a try: "went to bed at 11", "slept 6 hours", "skipped breakfast", "salad for lunch", "headache this afternoon", "took my vitamins", "8,000 steps", "a glass of wine with dinner", "so stressed about work".

## D. Follow-up questions (gap prompts)

- [ ] After the dump in C, **at most three** questions appear under the Sorted card.
- [ ] With goal **Energy**, in the morning you get the two confirms: *"Sounds like you slept badly — call it 2 out of 5?"* and *"Sounds like energy was low — call it 2 out of 5?"*.
- [ ] After midday, *"How much water so far today?"* can also appear — but **not** before noon.
- [ ] Tapping a chip answers it, the question disappears, and the answer shows in the Diary day view.
- [ ] **Not right** on a confirm removes that guessed signal.
- [ ] **Skip** removes it, and it does **not** come back today (make another capture to check).
- [ ] Something you already mentioned is never asked (e.g. say "drank 3 glasses of water" — no water question).
- [ ] A later capture fills an earlier gap (answer by saying it in a new dump: the question goes away).
- [ ] Change goal to **Sleep** (More → Settings → Health tracking): in the evening the first question is about **caffeine timing**; with Mood or Energy goals there's no caffeine-timing question.
- [ ] Goal **Just journaling**: questions are only about mood, energy or sleep.

## E. Quick taps on Today

- [ ] Row under the capture box: 💧 Water · ☕ Caffeine · 🍽️ Meal · 🏃 Move · ✨ Quick win (only the ones for your enabled modules).
- [ ] Tap 💧 → "Added 250 ml water · Undo" (your glass size). **Undo** works.
- [ ] Long-press 💧 → custom amount sheet (glass, bottle, typed ml).
- [ ] ☕ → pick a drink, one tap, sheet closes.
- [ ] 🍽️ → meal type (guessed from time of day), foods, portion S/M/L, "afterwards". No calories anywhere.
- [ ] 🏃 → type, minutes, optional intensity.
- [ ] ✨ → walk / stretch / sunlight / nap / meditation, one tap each.
- [ ] Each tap takes under ~10 seconds and shows up in the Diary day view.

## F. Check-ins

- [ ] More → Settings → Health tracking & check-ins: set the **morning** check-in to 2 minutes from now, Save.
- [ ] The notification arrives (lock the phone to see it). Tapping it opens the **Morning check-in**.
- [ ] Morning check-in has: went to bed / woke up (chips around your usual times), sleep quality, rested, mood (faces 1–10), energy, body tags, today's plan, one priority.
- [ ] Anything already logged today says "Already noted today ✓" instead of asking again.
- [ ] Mood from the check-in appears as the day's diary mood (no second mood anywhere).
- [ ] "One priority" becomes a task due today.
- [ ] After Done, the check-in card on Today disappears for the day.
- [ ] Heavy-day wording: give yesterday a diary mood of 4 or lower (or turn on "A big day"), then open the morning check-in → it starts with *"Yesterday sounded heavy. How are you feeling this morning?"* The notification text says the same (the text is set when the app is opened or a diary entry is saved).
- [ ] **Evening** check-in (set it 2 minutes ahead too): overall day, energy crash, stress + "mostly about", focus, social, symptoms (if on), "what helped / what hurt" (saved to the diary), planned bedtime.
- [ ] Midday pulse is **off** by default; turn it on, set it 2 minutes ahead on a day with nothing logged → it arrives; on a day with something logged → it doesn't.
- [ ] Check-in cards on Today appear around the check-in times even if notifications are off.

## G. Diary day view and Patterns

- [ ] Diary → **Day view ›** on a day: diary entries, then a health timeline in time order (icons, times, "guess" on unconfirmed items).
- [ ] Tap a timeline line → edit it.
- [ ] Day summary at the top: sleep hours (from bed + wake times), water total, minutes moving, energy.
- [ ] Patterns tab: 7 days / 30 days toggle; cards for sleep, mood, energy, water, movement, **in the order of your goal** (Energy goal → Energy first).
- [ ] Each card: average, range, bars per day, best/hardest day, "X of Y days". Empty days are a flat grey line, not zero.
- [ ] "Logged something on X of Y days. A missed day is just missing data." No scores, no streaks, no comparison with other people.

## H. Settings, privacy and permissions

- [ ] Changing the goal or modules keeps all history; questions adapt from then on.
- [ ] Turning a module off (e.g. Water) hides its quick tap and its questions — but saying "drank 2 glasses of water" in a dump is **still recorded**.
- [ ] Notifications denied: Settings → Health tracking → Save shows a note that check-ins will wait on Today; nothing breaks.
- [ ] More → Settings → Your data & privacy mentions Health notes, Voice (on-device), and "no push server".
- [ ] AI sorting screen says capture text — including health details — goes to Anthropic only when AI sorting is on.
- [ ] Erase all data removes health notes too, and no check-in notifications arrive afterwards.

## I. Phase 1 still works (quick regression)

- [ ] Tasks: overdue first, tick done, **Snooze** only on today/overdue tasks.
- [ ] Ideas (More → Ideas): tags, search, Make task.
- [ ] Lists (More → Lists): "I need to buy milk eggs and spinach" → Groceries; tick, add, clear ticked.
- [ ] Offline with AI sorting on: capture waits in Unsorted, then sorts when you're back online and reopen the app.
- [ ] Edit screens: title field fully visible below the header.
- [ ] Dark mode looks right on Today, check-ins, Patterns.

## J. Daily use before Phase 3

- [ ] Use it for real for a few days: one or two voice dumps plus two or three taps a day. Note which questions feel annoying and which signals you actually mention.
- [ ] Your plan says to use it **2–4 weeks before Phase 4** (patterns engine). Phase 3 (calendar, reminders, search, Face ID, export, weekly summary) can start once A–I pass.
