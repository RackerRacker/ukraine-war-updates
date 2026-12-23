# Ukraine War Updates

A Windows desktop app (and local website) tracking Russia's war against Ukraine: an AI-written daily briefing, the front line, losses, civilian harm, humanitarian needs, war crimes and accountability, and live news from 19 feeds.

## Install the desktop app

Run `dist/Ukraine War Updates Setup 1.0.0.exe`. It adds Start-menu and desktop shortcuts. The installer isn't code-signed, so Windows SmartScreen may warn: click **More info → Run anyway**.

App data (caches, saved briefings, settings) lives in `%APPDATA%\ukraine-war-updates\data`. In the app, **Help → Open data folder** opens it. On first launch the app downloads about 80 front-line snapshots and the full losses history in the background, which takes a minute or two; after that it starts quickly.

## Mac

The same app runs on macOS (Apple Silicon and Intel). The Mac build has to be made on a Mac, which Apple requires. There are two ways:

- **On a Mac:** copy this folder over (without `node_modules` and `dist`), then run `npm install` and `npm run dist:mac`. The result is `dist/Ukraine War Updates-1.0.0-mac.dmg`.
- **Without a Mac:** push the project to GitHub, open the **Actions** tab, choose **Build desktop apps → Run workflow**, and download the `.dmg` from the finished run's **Artifacts**. This builds the Windows installer too. Pushing a tag such as `v1.0.1` also triggers it.

Installing on a Mac: open the `.dmg` and drag the app to **Applications**. The app isn't notarised by Apple (that needs a $99/year Apple Developer account), so on first launch macOS blocks it:

- **macOS 15 or later:** try to open it, then go to **System Settings → Privacy & Security** and click **Open Anyway**.
- **Older macOS:** right-click the app → **Open** → **Open**.
- **If macOS says the app "is damaged":** this happens to unsigned downloads. Run `xattr -cr "/Applications/Ukraine War Updates.app"` in Terminal, then open it again.

macOS may also ask once to let the app use its Keychain item, which holds the encrypted API key. Click **Always Allow**. App data lives in `~/Library/Application Support/ukraine-war-updates/data`.

## Run it on a server (web app)

The app can also run around the clock on a server with Docker, as a web app you open from your phone, any browser or the desktop app (**File → Connect to a server…**). The server writes the daily briefing with your Claude CLI at 7:00am Sydney time, and is reachable only on your Tailscale network. See [docker/README.md](docker/README.md).

## Use on your phone

The dashboard also works on a phone, and can be added to the home screen like an app. The computer running the desktop app (or `npm start`) does the work; the phone connects to it.

1. In the app, open **Help → Use on your phone…** (or the link at the bottom of any page).
2. Set a PIN of at least 6 characters and tick **Allow phones on this network to connect**. The page shows the address to open, such as `http://192.168.0.20:3080`.
3. On the phone, on the same Wi-Fi, open that address in Chrome (Android) or Safari (iPhone) and enter the PIN. The phone stays signed in.
4. Add it to the home screen: Chrome menu ⋮ → **Add to home screen**, or Safari Share → **Add to Home Screen**.

Windows may ask whether to let the app through the firewall the first time: allow it on private networks, and make sure your Wi-Fi is set as a private network. After 5 wrong PINs a device is locked out for a minute, then longer. Setting a new PIN signs out every phone. From a phone you can read everything, regenerate the briefing and change notification preferences, but not view or change the API key or alerts token.

**Away from home and offline use:** install [Tailscale](https://tailscale.com) on the computer and the phone, then run `tailscale serve --bg 3080` on the computer and open the `https://…ts.net` address it prints. Over HTTPS the installed app also opens without a connection and shows the last data it loaded. Over plain `http://` on your Wi-Fi it works only while the phone can reach the computer.

Air alerts show as phone notifications while the app is open. Notifications while it is closed (web push) aren't built yet.

## Run from source

```
npm install
npm run app        # desktop window
npm start          # or as a website at http://localhost:3000
npm run dist:win   # Windows installer → dist/
npm run dist:mac   # Mac .dmg and .zip → dist/ (on a Mac)
```

Requires Node 18+.

## Sections

| Page | What's on it | Data |
|---|---|---|
| **Overview** | Headline numbers, the bottom line of today's briefing, latest front-line changes, top headlines, ISW analysis | All of the below |
| **Daily Briefing** | A situation report Claude writes once a day from everything in the app: front-line changes, losses, UN figures, funding and the last 30 hours of headlines. Past briefings are kept. | Claude API (`claude-opus-5-5`) with your Anthropic API key |
| **News** | 19 feeds, auto-categorised (Frontline, Offensives, Strikes, Diplomacy, Aid & Sanctions, Humanitarian, War Crimes & Justice, Inside Russia, Analysis), search, places map | RSS/Atom, live |
| **Front Line** | DeepState territory map (occupied / pre-2022 / contested / liberated) with Russian unit positions, attack directions, airfields and current air alerts as layers; an outline of the front a week to a year ago for comparison; your choice of colours and base map; daily change log, occupied area since mid-2022, net change per month | [DeepStateMap.live](https://deepstatemap.live) API, live |
| **Alerts** | Air-raid alerts in Ukraine now, a log of alerts and strike reports (Ukraine, and Russia with occupied areas), and notification settings | [alerts.in.ua](https://alerts.in.ua) API (free token) + the news feeds |
| **Losses** | Ukraine's General Staff claims of Russian losses (15 categories, daily and monthly), plus a comparison of UK, US, think-tank, Ukrainian and independent estimates for both sides | [russianwarship.rip](https://russianwarship.rip) API (live) + `data/estimates.json` |
| **Civilians & Aid** | UN-verified civilian casualties by month, refugees by host country, IDPs, people in need, UN aid plan funding and top donors | UN HRMMU reports, UNHCR API, OCHA FTS API (live) + estimates file |
| **War Crimes & Justice** | Deported children, war crimes investigations, ICC / ICJ / Special Tribunal / UN timeline, related news | `data/estimates.json` + live news |
| **Sources** | Every data source, update frequency, feed health | |

## Daily briefing

Claude writes the briefing in one of two ways, chosen under **Daily Briefing → Briefing settings → Written with**:

- **Claude Code on this computer:** if the `claude` CLI is installed and signed in, the app runs it (`claude -p`) with tools, hooks, MCP servers and CLAUDE.md files turned off. It uses whatever the CLI is signed in with, such as a Pro/Max plan, so no API key is needed. A briefing uses about 25–30k tokens of that plan's allowance.
- **Anthropic API key** (from console.anthropic.com), or `ANTHROPIC_API_KEY`. In the desktop app the key is encrypted using the OS's built-in protection, and the UI never shows it again.
- **Automatic** (the default) uses the API key if one is set, otherwise Claude Code.

- The server writes a new briefing every day at a time you choose (**Briefing settings**, 07:00 by default, your local time). The app has to be running then; if it wasn't, the briefing is written as soon as it opens later that day. Before that time, the previous day's briefing stays up. If writing fails, it tries again twice, 30 minutes apart. **Regenerate** writes a fresh one at any time. You can turn the daily briefing off.
- Each briefing is also given the previous one (if it's from the last few days), so it can lead with what has changed and follow up on yesterday's "What to watch".
- Each briefing reads roughly 20–32k tokens of input. With an API key that typically costs a few cents.
- With an API key, if the model declines a request, the API retries it on a fallback model (`fallbacks: "default"`).
- The briefing is AI-generated and attributes claims to their sources. Check important claims against the originals.

## Alerts and notifications

- **Air alerts in Ukraine** come from Ukraine's official alert system via alerts.in.ua, checked every 30 seconds. They need a free token: request one at [alerts.in.ua/api-request](https://alerts.in.ua/api-request), then paste it under **Alerts → Notification settings** (or set `ALERTS_IN_UA_TOKEN`). The token is stored like the API key: encrypted in the desktop app and never shown again.
- **Strike reports** are news headlines about missile, drone and bomb strikes, sorted into "Ukraine" and "Russia / occupied areas". They need no token, but they only arrive when the news does, so minutes to hours after the event. There is no public alert feed for Russia. Sorting is by keyword, so the odd headline lands in the wrong place.
- The desktop app shows desktop notifications itself. The website version shows them only while its page is open, after you allow notifications ("Send a test notification").
- You can choose which kinds to be notified about, which regions count for air alerts, and quiet hours. To avoid floods, more than three at once are summed up in one notification. Repeat reports of the same place within three hours, and stories over two hours old, are listed but not notified.

## Map style

Under the Front Line map, **Map colours & style** offers presets (Default, DeepState style, Colour-blind safe, High contrast, Muted), a colour picker for each layer, a shading slider and four base maps (dark, light, satellite, terrain). The choice is remembered on this computer.

The server only listens on 127.0.0.1, and its write endpoints reject requests from other websites.

## Files

- `server.js`: HTTP server and API routes (`/api/news`, `/api/front`, `/api/front/geojson`, `/api/losses`, `/api/humanitarian`, `/api/estimates`, `/api/briefing`, `/api/alerts`, `/api/summary`, `/api/settings`)
- `electron/main.js`: desktop app wrapper; `scripts/make-icon.js` generates the icon
- `lib/`: one module per data source (`news`, `deepstate`, `losses`, `humanitarian`), plus `alerts` (air alerts, strike reports and notifications), `briefing` (prompt and Claude call), `claude-cli` (running the local Claude Code CLI), `settings` (API key, writer choice and alert preferences), `rss`, `summary` (the digest WorldNews reads) and `util`
- `feeds.js`: news sources. Add a feed by adding an entry.
- `classify.js`: category keywords and the places used for the news map
- `data/estimates.json`: **curated figures that need manual updates.** These are official and expert estimates that aren't published as data feeds. Every entry has a date and source link, and the UI shows the date.
- `public/`: frontend, with one script per page in `public/js/`. Leaflet, Chart.js, marked and DOMPurify are bundled in `public/vendor/`.

The last good set of news is saved to disk, so the app shows it straight away on launch and keeps showing it if you're offline (the header says so).

## Caveats

- Losses figures from either side are claims. Western estimates vary widely and are irregular. Counts of named dead are floors.
- UN civilian casualty figures are verified minimums; the real toll is higher.
- "Genocide" and "ethnic cleansing" are explained in the app in their legal sense. No international court has made a genocide finding to date.
- News categories and places are matched by keyword, so some stories will be miscategorised.
- ISW and RFE/RL come via Google News because their own feeds block automated access.
