# Atelier Home

**See your whole home in 3D, and run it from there.** Draw your floor plan, put your lights, radiators, blinds and locks where they really are, and tap a room to control what's in it, from a computer or a phone.

![The 3D map of an invented flat, with the living room selected and three rooms lit](docs/map.png)

Smart home apps tend to give you lists of devices. But you know your home as a place. Atelier Home draws that place, so finding the hall light means looking at the hall.

| The plan editor | Every device, by room | On a phone, in the dark |
| --- | --- | --- |
| ![Editing the kitchen's corners on the flat plan](docs/editor.png) | ![The list of devices grouped by room](docs/devices.png) | ![The 3D map in dark mode](docs/phone.png) |

These are screenshots of the app running its sample home: an invented flat with simulated devices. The menu is cropped out.

## What works today

- **Draw it yourself.** Add rooms, drag their corners, and put in doors and windows. Rooms that touch share a wall. A home can have up to six floors.
- **The plan becomes a 3D map.** The app builds it from your drawing, with its own WebGL 2 renderer. Rooms light up when their lights are on. Turn it, zoom in, or look from above.
- **Control what's in each room.** Lights, plugs, thermostats, boilers, sensors, blinds, locks, fans and media players, through [Home Assistant](https://www.home-assistant.io).
- **Use it on your phone.** It's a web app that you can add to the home screen, with a dark mode.
- **Look around first.** "Try a sample home" needs no devices. Simulated ones are always marked as simulated.

## Where it's going

The hard part of a 3D home is getting *your* home into it. Today you draw it by eye. The proposed next step lets you trace a picture of your plan at its true size, and adds radiators as real objects on the walls.

| Trace a picture, then type exact wall lengths | Radiators on the walls, red while they heat |
| --- | --- |
| ![Prototype: a flat half traced over a picture, rising in 3D beside it](docs/prototype/rooms.png) | ![Prototype: the finished flat, with the living room heating](docs/prototype/use.png) |

**These two are a design prototype, not the app.** To try it, run `npm install` and `npm run prototype`, then open `dist/prototype.html`. The idea is explained in [docs/prototype.md](docs/prototype.md).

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
