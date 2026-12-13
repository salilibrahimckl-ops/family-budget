# Kalikkalam – Ludo + Chess with friends

Android app for playing Ludo (2–4 players) and Chess with friends anywhere, or against the computer.

- **Play with friends:** New room → Invite on WhatsApp → friends type the 5-letter code → Start.
- **In the room:** text chat, emoji reactions, voice chat (🎧 Voice), computer players for empty Ludo seats.
- **Vs computer:** Ludo with 2–4 players, Chess at Easy / Medium / Hard.
- **Updates:** ⚙️ Settings → Check for update (no reinstalling for most updates).

Download the APK: https://raw.githubusercontent.com/salilibrahimckl-ops/family-budget/games-builds/Kalikkalam.apk

Every push to the `games` branch builds a new APK with GitHub Actions and publishes it to the `games-builds` branch (with `build.log` and `STATUS`).
Rooms run over the Supabase Realtime project already used by Bro's Fitness (broadcast channels only, no tables).
