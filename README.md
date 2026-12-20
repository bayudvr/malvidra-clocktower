# MALVIDRA Clocktower Observer

Discord voice-channel assistant for Storytellers playing social deduction games with an external grimoire (e.g. clocktower.online). Original code, no game assets.

## Requirements
- Node.js 22+ (Node 24 LTS recommended).
- A dedicated Discord application/bot and a server you manage.
- One always-running Node process (local machine, VPS, or container with persistent disk). The Discord Gateway supplies voice-state updates; this is not a Vercel/serverless HTTP-only app.

## Installation
1. Open https://discord.com/developers/applications and create a dedicated app named MALVIDRA Clocktower Observer. On Bot, create/reset its token if needed. Keep token secret; never commit it or share it in chat.
2. In Installation, configure Guild Install with scopes bot and applications.commands. Bot permissions: View Channels, Connect, Speak, Send Messages, Read Message History, Move Members, Manage Channels, Manage Roles. Install it in your server. Administrator is not required. Ensure these effective permissions exist in the game categories.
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

Storyteller controls require Manage Server or the configured Storyteller role. Set the Storyteller role if multiple STs should be excluded from /night. Controller is always excluded on /night. The timer isn't persistent through restart; town/cottage IDs persist in the JSON data file. Bot doesn't modify names or assign character roles.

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

## First Night — private voice chat

This is an optional Storyteller workflow; nothing is sent automatically by /night.
Only the configured Storyteller role or server managers can access these commands.
All command responses are ephemeral. First Night messages go into each player’s private voice cottage. Players click **Open Chat** in their cottage to read and reply. The cottage owner, Storyteller, and server administrators can view the chat. Each player receives the active script’s character list and a reminder that Good and Evil players can bluff. Long lists may arrive in a separate message.
Use original, manually supplied role text and information from your own game materials.

1. For a new game run /firstnight reset confirm:True. This clears only First Night data (not the voice channel configuration). Previously posted messages remain in the cottage chat.
2. Run /firstnight assign once per player. Enter their **perceived** role, actual team (Good, Minion, Demon, Other), and the explanation/private info they should receive. Reassigning replaces an entry before delivery starts.
3. For an automatic secret draw, mark only eligible Good players: Drunk for those whose perceived role can be used for Drunk, Red Herring for eligible targets, Both if eligible for both, Neither otherwise. /firstnight draw drunk:True red-herring:True selects uniformly among valid combinations; distinct:True prevents overlap. Set either flag False to omit that marker. Changing the roster clears the previous draw. Use /firstnight info player:<user> text:<updated info> if you need to update a clue after the draw without clearing the markers. Secret results appear in the Storyteller-only preview and are never inserted into player messages. Storyteller must adjust actual game state and any role-specific information manually; this bot does not resolve abilities or game-specific exceptions.
4. Optionally run /firstnight configure evil-call:True bluffs:<your chosen bluff names>. Automatic Evil Call is opt-in, requires exactly one Demon and at least one Minion, sends each Minion the Demon and other Minions, and sends the Demon the Minion identities plus optional bluffs. It does not expose other players' role names. For special setups disable automatic Evil Call and supply customized info individually.
5. Run /firstnight preview to review roster, hidden markers and pending recipients; /firstnight inspect player:<user> shows that player's exact message. Run /night and wait until the move succeeds. Click **Kirim ke chat cottage** from the private preview. The confirmation lasts five minutes and belongs to the Storyteller who opened it. /night updates chat permissions for cottages created before this feature.
6. Delivery failures are reported privately with the player and reason. Check that each affected player is in their own cottage and that its chat is private and writable by the bot. Open /firstnight preview again and click **Retry pesan cottage**. Successfully recorded deliveries are skipped. The roster is frozen after the first send attempt; reset only when starting a new game. A crash between sending and saving can leave delivery uncertain; check with the recipient before retrying.

The roster, hidden markers, message plan, and delivery status are stored in the local DATA_FILE alongside town configuration. Keep this file private; it is ignored by git. Back it up securely if needed; reset First Night after each game. The implementation does not automatically assign base roles or modify any external game/grimoire.

## Role reference and Storyteller notes

The built-in reference covers Trouble Brewing (22 roles). It uses original Indonesian summaries of public game mechanics with links to each official wiki page, not copied game artwork or official ability text. Always consult the linked official rules for edge cases. For other scripts, import the Script Tool link below or supply your own role text through /firstnight assign.

- Players can use /roles list and /roles show role:<role> to browse the active script and read a character’s ability privately. The commands use the script’s character list and do not show game assignments. If a participant role is configured, access is for participants, Storytellers, and server managers. Otherwise any server member can look up roles.
- /firstnight pick player:<user> role:<role> optionally info:<private clue> automatically includes the role summary and wiki link in that player's cottage chat. Drunk is not a selectable player role: choose a perceived Townsfolk, then use draw. Default candidate eligibility: Townsfolk both, Outsider Red Herring only, Evil neither; override if needed. /firstnight info edits only the extra clue for a picked role (use "-" to clear it), without losing its summary or drawing again.
- /notes overview or the Notes button on /panel displays the secret roster, markers and status. /notes player shows a single player's actual starting role, perceived role, marker, active status with effect explanation, and free-text notes.
- /notes status player:<user> condition:Poisoned active:True source:Poisoner until:Next dusk records a condition and its source/expiry reminder. Set active:False to clear. Expiry and game-specific effects are managed manually by the Storyteller; this is bookkeeping, not an automatic ability resolver.
- /notes add player:<user> text:<note> saves a private note; /notes remove removes a numbered note. /notes effects explains available conditions.
- The default /firstnight draw mode is the Malvidra permanent drunk condition (the perceived Townsfolk remains their actual character). Use drunk-mode:Outsider for the standard hidden Outsider; this requires accounting for that Outsider in the setup. A drunk condition is distinct from the hidden Outsider. The secret draw marker is automatically shown in notes, never in player messages. Notes remain editable after First Night delivery and are cleared when /firstnight reset starts a new game.

Reference pages: https://wiki.bloodontheclocktower.com/Trouble_Brewing and https://wiki.bloodontheclocktower.com/States

### Play a custom script

1. Create or open a script at https://script.bloodontheclocktower.com/ and click **Copy Script Link**.
2. After /setup, while in Day and before assigning players for the game, run /script import and paste the URL into the link option. If you are preparing a game after a finished session, reset the old roster with /firstnight reset first. The bot reads the list from the URL and resolves character IDs using the official [role and night-order data](https://release.botc.app/resources/). The active script persists per server.
3. Use /suggest for a starting lineup with the standard slot counts. Custom suggestions sample official roles with no setup modifier, with Baron available through the explicit option when present. Homebrew, special setup, jinxes, and Evil Call exceptions require Storyteller review. Difficulty applies to the built-in Trouble Brewing advisor.
4. Use /roles show for a role reference and /firstnight pick to assign a role from the active script. Review the messages with /firstnight preview. Use /script night phase:First Night or phase:Other Nights for the private wake order and reminders. After assignment, the guide filters to the saved roster and script-wide Fabled or Loric. Use the external grimoire for adjudication, live character changes, and any script exceptions.
5. Use /script show to check which script is active. Use /script trouble-brewing between games to return to the built-in advisor.

The bot uses official character data through the [Community Created Content resources](https://release.botc.app/resources/). MALVIDRA Clocktower Observer is an unofficial Storyteller tool.

### Setup Advisor

- Gather players in Town Square or another voice channel within the configured Daytime category. Run /suggest before /night. It counts connected humans, excluding other bots, the command invoker and members with the configured Storyteller role.
- Set difficulty to Easy, Balanced (default), or Hard; optionally baron:True. With the built-in Trouble Brewing script, the advisor proposes a lineup for 5–15 players, not an automatic assignment. It gives role counts, information mix, suggested Drunk candidates, a Red Herring reminder, recommended Evil Call and bluffs. The recommendation is private. Run again for alternatives.
- Malvidra house rules: one permanent drunk condition, no additional Drunk Outsider, and one Good Red Herring even without Fortune Teller (no mechanical effect without it). Baron setups requiring four Outsiders cannot be recommended under these house rules. Evil Call/bluffs are suggested from seven players onward; configure them manually before sending.
- Difficulty is a heuristic, not a guarantee of game balance. Use /firstnight pick to assign roles, optionally override eligibility to follow the suggested Drunk candidates, then /firstnight draw and review before delivery.

### Interactive nomination voting

1. Assign the current game's roster via /firstnight pick or assign. Use /notes status to record dead players and any already-spent ghost votes. No role names or private notes are published.
2. During the Day phase, /vote still gathers players into Town Square. In a text channel visible to all players, the Storyteller runs /ballot nominate nominator:<player> nominee:<player> after the nomination is spoken aloud.
3. Players press Yes / Execute or Pass on the public message; choices and totals update publicly. This is simultaneous, revisable voting rather than the official sequential clockwise hand count. The Storyteller can use /ballot adjust player:<player> choice:<yes/pass/clear> to count manual votes or adjudicate ability exceptions (e.g. Butler). Roles and abilities are not automatically resolved.
4. Close · ST locks votes, consumes any dead player's final YES ghost vote and records the tally; Cancel · ST discards the ballot without consuming votes. Slash alternatives: /ballot close, /ballot cancel. /ballot refresh repairs the active message if a Discord edit failed.
5. Each living player may nominate once per day, each nominee may be nominated once. At least half of living players rounded up must vote YES; highest qualified tally is the candidate, a tie gives no candidate. /ballot result gives the private day's history; /ballot end closes nominations and posts the result. Storyteller adjudicates actual execution and death manually, including exceptional abilities. Mark death in /notes status if appropriate. Day history resets after returning from Night; First Night reset starts a new game and clears voting history.
6. Voting state persists with the local town data. Close or cancel the current ballot before changing phase, roster or life/ghost-vote status.

### Exclude spectators using a Discord participant role

Create a normal Discord role (for example Player), assign it only to the current game's participants, then run /playerrole role:@Player while the bot is in Day and no ballot is active. Existing town configuration is retained; new towns can set /setup player-role:@Player. /status shows the configured role. Never use @everyone or the Storyteller role.

When configured, /suggest, /night, /day, /vote and the discussion timer select only humans with that role (excluding the controller and configured Storytellers), within the usual voice scope. Viewers can stay in Town Square or discussion rooms without being moved. Membership is fetched from Discord at use time; no privileged intent is required. Keep the role on players throughout a game, even after death, and remove it once everyone has returned to Town Square. First Night assignments and ballots additionally validate participant membership; the ballot still needs the First Night roster. Without a configured participant role, the previous selection behaviour is retained.
