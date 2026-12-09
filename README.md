# MALVIDRA Clocktower Observer

Discord voice-channel assistant for Storytellers playing social deduction games with an external grimoire (e.g. clocktower.online). Original code, no game assets.

## Requirements
- Node.js 22+ (Node 24 LTS recommended).
- A dedicated Discord application/bot and a server you manage.
- One always-running Node process (local machine, VPS, or container with persistent disk). The Discord Gateway supplies voice-state updates; this is not a Vercel/serverless HTTP-only app.

## Installation
1. Open https://discord.com/developers/applications and create a dedicated app named MALVIDRA Clocktower Observer. On Bot, create/reset its token if needed. Keep token secret; never commit it or share it in chat.
2. In Installation, configure Guild Install with scopes bot and applications.commands. Bot permissions: View Channels, Connect, Speak, Send Messages, Move Members, Manage Channels, Manage Roles. Install it in your server. Administrator is not required. Ensure these effective permissions exist in the game categories.
3. Enable Developer Mode in Discord, then right click the server and copy its server ID.
4. In a terminal:

    npm install
    cp .env.example .env

   Edit .env: fill DISCORD_TOKEN and DISCORD_GUILD_ID. Leave DATA_FILE as-is or use a persistent path.
5. Run `npm start`. On successful connection, slash commands are registered only in your configured guild. No privileged intents are needed.
6. Disable the old bot during testing (avoid overlapping voice moves). Use a dedicated Daytime category containing your Town Square and discussion voice channels. Invoke `/setup town-square:<your voice channel> storyteller:<optional existing ST role> night-category:<optional category>`. Without night-category, a new private category is created. No existing channels are deleted. Existing Night cottages are not reused; the bot tracks only its own cottages. Other channels in Daytime will be treated as game rooms, so keep unrelated voice channels elsewhere.

## Commands
- /setup — register one town in the guild (Manage Server required).
- /panel — private control panel with Night / Day / Vote / Stop timer.
- /night — move non-bot, non-Storyteller users in Daytime voice rooms to private cottages; ST remains where they are. Reuse each player's saved cottage and report individual failures.
- /day — move occupants of managed cottages and Daytime voice rooms back to Town Square.
- /vote — gather only users currently in Daytime discussion rooms (does not cast/count votes).
- /timer minutes:5 — automatically gather Daytime users after 5 minutes.
- /stoptimer — cancel.
- /status — show configuration, phase and timer.

All controls require Manage Server or the configured Storyteller role. Set the Storyteller role if multiple STs should be excluded from /night. Controller is always excluded on /night. The timer isn't persistent through restart; town/cottage IDs persist in the JSON data file. Bot doesn't modify names or assign character roles.

## First live test
Use a private test server and a few accounts with ordinary player permissions. Run /setup, then /night, /day, /vote, and /timer. Check that each player can only see their own cottage (server administrators inherently bypass channel permissions), and a failed move is reported rather than aborting the other moves. A failed /night can be retried after correcting its reported error. Don't rely on the bot in a paid game until you've verified these steps.

## Troubleshooting
If Discord returns a 400/403, the command includes the status, error code, validation details when available, and affected member. The process logs the same details without the token. If there are stale voice states, retry after the player has reconnected. The bot refuses to move someone who changed channels during the operation.
To switch towns, stop the bot, back up data/towns.json, remove the existing guild entry from that file and rerun /setup with the desired configuration. This does not delete any previous channels. Keep previous cottages private and manually clean up unused channels as needed.
Only use one running bot instance per guild. Keep storage private. Long-running deployments need a persistent disk for DATA_FILE.

## Development
`npm test` runs offline unit tests. `npm run check` checks the entry point's JavaScript syntax. Live Discord integration is not covered by these tests and requires your application credentials and test server.

## Docker (optional)
Build with `docker build -t malvidra-clocktower .` and run with `docker run -d --restart unless-stopped --env-file .env -e DATA_FILE=/data/towns.json -v clocktower-observer-data:/data malvidra-clocktower`. Docker or another persistent host must stay online for commands and timers to work.
