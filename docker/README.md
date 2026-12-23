# Running Ukraine War Updates on your server

This sets up Ukraine War Updates as an always-on web app in Docker on your server. When it's done:

- it runs around the clock and writes the daily briefing at **7:00am Sydney time** with your Claude plan (via the Claude CLI);
- you open it at `https://ukraine-war-updates.<your-tailnet>.ts.net` from your phone, any browser or the desktop app;
- only devices on your Tailscale network can reach it, and each one signs in once with your PIN.

It takes about 20 minutes. Commands marked **PC** run in PowerShell on your Windows PC; commands marked **Server** run on the server over SSH.

---

## Before you start

You need:

- The server (192.168.0.50) with Docker and Docker Compose, and SSH access to it.
- A [Tailscale](https://tailscale.com) account, with the Tailscale app installed and signed in on your PC and phone.
- Claude Code signed in on your PC (it already is if you use `claude` there).

---

## Step 1. Make a Claude token (PC)

The server signs in to Claude with a long-lived token tied to your Pro/Max plan.

```powershell
claude setup-token
```

A browser window opens. Approve it, and the terminal prints a token starting with `sk-ant-oat01-`. Copy it somewhere safe for Step 5. It lasts a year. Treat it like a password: anyone with it can use your Claude plan.

## Step 2. Set up Tailscale (browser, once)

1. Open the [Tailscale admin console → DNS](https://login.tailscale.com/admin/dns). Check **MagicDNS** is on, then under **HTTPS Certificates** click **Enable HTTPS**.
2. Open [Settings → Keys](https://login.tailscale.com/admin/settings/keys) and click **Generate auth key**. Leave **Reusable** and **Ephemeral** off. If you've turned on device approval, also tick **Pre-approved**. Copy the key (`tskey-auth-…`) for Step 5. It's only used once, the first time the server joins.
3. Note your tailnet's name, shown at the top of the DNS page (something like `tail1a2b3c.ts.net`). Your app's address will be `https://ukraine-war-updates.<that name>`.

## Step 3. Check the server (Server)

Connect from your PC:

```powershell
ssh <your-username>@192.168.0.50
```

Then on the server:

```sh
docker compose version     # needs v2 (e.g. "Docker Compose version v2.x"); "docker-compose" v1 won't work
ls -l /dev/net/tun         # must exist: Tailscale needs it
```

If `/dev/net/tun` is missing, run `sudo modprobe tun` and check again.

## Step 4. Get the app (Server)

```sh
git clone https://github.com/RackerRacker/ukraine-war-updates.git
cd ukraine-war-updates
```

## Step 5. Fill in the settings (Server)

```sh
cp .env.example .env
chmod 600 .env
nano .env
```

Fill in these three lines (no spaces or quotes around the values):

```
UWU_PIN=your PIN, at least 6 characters
CLAUDE_CODE_OAUTH_TOKEN=sk-ant-oat01-… from Step 1
TS_AUTHKEY=tskey-auth-… from Step 2
```

Leave `TZ=Australia/Sydney` as it is. It follows daylight saving, so the briefing is at 7:00am AEDT in summer and AEST in winter. `ALERTS_IN_UA_TOKEN` is optional: air-raid alerts need a free token from [alerts.in.ua](https://alerts.in.ua/api-request). Save with **Ctrl+O**, **Enter**, then **Ctrl+X**.

## Step 6. Start it (Server)

```sh
docker compose up -d --build
```

The first build downloads Node and the Claude CLI, and takes a few minutes.

## Step 7. Check it's running (Server)

```sh
docker compose ps
```

Both `tailscale` and `app` should say `Up`. After about a minute, `app` should say `(healthy)`.

```sh
docker compose logs app
```

Look for:

```
Ukraine War Updates server listening on 0.0.0.0:3000 (PIN sign-in, time zone Australia/Sydney)
```

The first start downloads about 80 front-line snapshots and the losses history, which takes a minute or two. Then, because 7:00am has already passed today, it writes today's briefing straight away. After 1–3 minutes this line should appear in the log:

```
[briefing] generated for 2026-12-13 via cli in 95s
```

That line means your Claude token works. If you see `The Claude CLI on the server is not signed in` instead, see Troubleshooting.

## Step 8. Open it (PC)

In your PC's browser, with Tailscale on, open:

```
https://ukraine-war-updates.<your-tailnet>.ts.net
```

The very first visit can take up to a minute while Tailscale gets the HTTPS certificate. Enter your PIN, and the dashboard opens. **Daily Briefing** shows today's briefing, and the settings note says "Next briefing: tomorrow at 07:00".

If the name doesn't load, find the server in the [Tailscale machines list](https://login.tailscale.com/admin/machines). If an older machine already had the name, the new one may be called `ukraine-war-updates-1`.

## Step 9. Your phone

1. Make sure Tailscale is on on your phone.
2. Open the same address in **Chrome** (Android) or **Safari** (iPhone), and enter your PIN.
3. Add it to the home screen: Chrome menu **⋮ → Add to home screen**, or Safari **Share → Add to Home Screen**.

It opens like an app. Without a connection it shows the last data it loaded.

## Step 10. The desktop app (PC)

In Ukraine War Updates on your PC, choose **File → Connect to a server…**, enter the address from Step 8 and click **Connect**. The app restarts, shows the server, and asks for your PIN once. It no longer runs its own copy. **File → Run on this computer instead** switches back.

This needs the desktop app built from this version of the code (`npm run dist:win`, then reinstall). An older install doesn't have the menu item.

---

## Day to day

| To… | Run on the server, in `ukraine-war-updates` |
|---|---|
| See what it's doing | `docker compose logs -f app` (Ctrl+C to stop watching) |
| Update to the latest version | `git pull && docker compose up -d --build` |
| Apply a change to `.env` | `docker compose up -d --force-recreate` |
| Restart it | `docker compose restart app` |
| Stop it | `docker compose down` (your data is kept) |

- It starts again by itself after the server reboots, as long as Docker starts at boot (`sudo systemctl enable docker`).
- Briefings, caches, settings and signed-in devices live in the `uwu-data` Docker volume, and survive updates and restarts.
- You can change the briefing time on the **Daily Briefing** page. It's in Sydney time, whichever device you set it from.
- Changing `UWU_PIN` signs out every device.
- The Claude token, alerts token and API key can only be set in `.env`, never from a browser.

## Show a summary in WorldNews

If [WorldNews](https://github.com/RackerRacker/WorldNews) runs on the same server, its Ukraine page can show the briefing's bottom line, the front line, losses and air alerts from here.

1. Make a key with `openssl rand -hex 32` and put it in this app's `.env` as `UWU_SUMMARY_KEY=…`.
2. Run `git pull && docker compose up -d --build`. This also creates the private network the two apps share.
3. Follow "Connect the Ukraine site" in WorldNews's `docker/README.md`, with the same key.

The key can only read the summary. WorldNews has no sign-in, so anyone who can open it sees the summary without your PIN.

## Troubleshooting

| Problem | Fix |
|---|---|
| `app` keeps restarting, and the log says `Server mode needs UWU_PIN` | Set `UWU_PIN` in `.env` (6+ characters), then `docker compose up -d --force-recreate`. |
| Briefing says the Claude CLI isn't signed in | The token is missing, wrong or expired. Run `claude setup-token` on your PC again, update `CLAUDE_CODE_OAUTH_TOKEN` in `.env`, then `docker compose up -d --force-recreate`. |
| `tailscale` logs say the auth key is invalid or expired | Make a new auth key (Step 2), put it in `TS_AUTHKEY`, then `docker compose up -d --force-recreate`. |
| The address doesn't load at all | Check Tailscale is on on that device, and that the server appears as connected in the Tailscale machines list. |
| The browser warns about the certificate, or HTTPS fails | HTTPS isn't enabled for your tailnet: Step 2.1. Wait a minute after enabling it. |
| You want to check it from home without Tailscale | In `docker-compose.yml`, remove the `#` from the two `ports` lines under `tailscale`, run `docker compose up -d`, and open `http://192.168.0.50:3000`. |
| No briefing at 7:00am | `docker compose logs app \| grep briefing` shows each try and any error. It retries twice, 30 minutes apart. |

## Already running Tailscale on the server itself?

You can skip the Tailscale container. Delete the `tailscale` service and the `tailscale-state` volume from `docker-compose.yml`. In `app`, replace `network_mode` and `depends_on` with:

```yaml
    ports:
      - "127.0.0.1:3000:3000"
```

Then run `sudo tailscale serve --bg 3000` on the server. The address is the server's own `https://<server-name>.<your-tailnet>.ts.net`. You don't need `TS_AUTHKEY` in `.env` then.
