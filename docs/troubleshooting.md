# Troubleshooting

**"The app is not built yet."** Run `npm run build`, then reload the page.

**Where is the setup code?** The server prints it in its console while no account exists. A new code is made each time it starts. With Docker, run `docker compose logs atelier-home`.

**"Too many tries."** Sign-in attempts are limited. Wait a minute and try again.

**"Could not read the saved ..."** in the console. The saved key or token can't be decrypted with the current `secret.key`. Enter it again in Settings.

**A Home Assistant device shows as offline.** Check the Home Assistant connection in Settings, and check in Home Assistant that the device is available.
