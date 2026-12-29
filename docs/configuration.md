# Configuration

The server reads these environment variables. All are optional.

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `4600` | The port that the server listens on. |
| `HOST` | `0.0.0.0` | The address that the server listens on. `127.0.0.1` accepts only this computer. |
| `DATA_DIR` | `data` | Where the database and the encryption key are kept. The Docker image uses `/data`. |
| `ANTHROPIC_API_KEY` | none | Used when no key is saved in Settings. |
| `BEHIND_PROXY` | `false` | Set to `true` behind a reverse proxy that handles HTTPS. |

`npm start` does not read a `.env` file. To use one, start the server with:

```bash
node --env-file=.env server/index.ts
```
