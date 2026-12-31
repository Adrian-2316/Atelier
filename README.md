# Atelier Home

A 3D map of your home that you can control. Give it a floor plan and Claude builds the map. Then put your lights, heating, boiler and other devices on it, and run them from your computer or phone, or by asking the assistant.

![The map, with the living room lit](docs/map.png)

| The plan editor | On a phone | The assistant asks before it unlocks a door |
| --- | --- | --- |
| ![Editing a room's corners](docs/editor.png) | ![The map in dark mode](docs/phone.png) | ![An unlock request waiting for approval](docs/assistant.png) |

## What it does

- **Reads your floor plan.** Upload a photo, scan or screenshot, or describe your home in words. Claude traces the rooms, doors and windows, and you correct them in an editor. You can also draw the plan yourself. A home can have up to six floors.
- **Shows your home in 3D.** Rooms light up when their lights are on. Tap a room or a device to control it.
- **Controls real devices through [Home Assistant](https://www.home-assistant.io).** Lights, plugs, thermostats, boilers, sensors, blinds, locks, fans and media players. Atelier Home shows whatever else a device reports, such as water pressure or battery.
- **Has an assistant.** Ask "how is the boiler doing?" or "turn everything off". It uses Claude with tools that read and change your devices.
- **Works on phones.** It's a web app that you can install on the home screen.

With no devices, "Try a sample home" gives you an invented flat with simulated ones. They are always marked as simulated.

## Run it

You need Node 22.18 or later.

```bash
npm install
npm run build
npm start
```

Open http://localhost:4600. The console shows a setup code, which you need once to create your account, and the address to open on your phone.

Or with Docker: `docker compose up --build`, then `docker compose logs atelier-home` for the code.

If something doesn't work, see [docs/troubleshooting.md](docs/troubleshooting.md).

Then, in Settings:

1. **Claude:** add an API key from the [Claude Console](https://platform.claude.com). Reading plans and using the assistant cost API credit.
2. **Home Assistant:** add its address and a long-lived access token (in Home Assistant: your profile, then Security).

## Safety

- The assistant can't do everything on its own. Unlocking a door, opening anything that isn't clearly a blind or similar, heating water above 60 °C or a room above 25 °C, and changing any device that you mark all wait for you to approve them. It spots a garage relay that looks like a plain switch only by its name, so mark such devices yourself. The server enforces this, not the prompt. The exact rules are in [docs/approvals.md](docs/approvals.md).
- Every command is checked against what the device accepts, whoever sends it.
- The API key and the Home Assistant token are encrypted in the database and never sent to the browser. The encryption key is in the same data folder, so protect that folder and its backups.
- Your floor plan, messages and device states go to Anthropic when you use the features that need Claude.
- Atelier Home uses plain HTTP, which is only reasonable on a network that you trust. **Don't open its port to the internet.** To reach it from outside, use a VPN such as Tailscale or WireGuard, or a reverse proxy with HTTPS and `BEHIND_PROXY=true` (with Docker, also `BIND=127.0.0.1`, so nobody can go around the proxy). Browsers also need HTTPS to install the app fully; without it, "Add to Home screen" makes a shortcut.

## How it's built

```
browser (React, WebGL 2) ── HTTP + server-sent events ── server (Node) ──┬── Home Assistant
                                                          SQLite         └── Claude API
```

- `shared/plan.ts` turns room outlines into walls: rooms that touch share one, and doors and windows cut it.
- `shared/devices.ts` holds the rules for commands and approvals. The buttons and the assistant go through the same check.
- `server/planner.ts` asks Claude for the plan as structured output in image pixels, then converts it to metres and closes the gaps between rooms.
- `server/assistant.ts` is the agent loop: at most 12 steps, tools with strict schemas, approvals stored in the database.
- `server/home-assistant.ts` translates between Home Assistant and Atelier Home, and reads it every 4 seconds.
- `web/src/gl` draws the house, with no 3D library.

The server has no dependencies outside Node. The browser app uses React.

`npm test` runs the tests against a stand-in Home Assistant and a stand-in Claude API.

`npm run typecheck` checks the types, and `npm run dev` rebuilds the browser app and restarts the server as you edit.

The environment variables are listed in [docs/configuration.md](docs/configuration.md).

## Not there yet

- One account per home.
- No schedules or automations. Home Assistant is good at those.
- No PDF upload. Take a screenshot of the plan.
- No control of a light's colour.

## License

[MIT](LICENSE). The DM Sans font in `web/public/fonts` has its own license, the [SIL Open Font License 1.1](web/public/fonts/OFL.txt).
