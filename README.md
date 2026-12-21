# MALVIDRA Clocktower Observer

Discord voice-channel assistant for Storytellers playing social deduction games with an external grimoire (e.g. clocktower.online). Original code, no game assets.

## Requirements
- Node.js 22+ (Node 24 LTS recommended).
- A dedicated Discord application/bot and a server you manage.
- One always-running Node process (local machine, VPS, or container with persistent disk). The Discord Gateway supplies voice-state updates; this is not a Vercel/serverless HTTP-only app.

## Installation
1. Open https://discord.com/developers/applications and create a dedicated app named MALVIDRA Clocktower Observer. On Bot, create/reset its token if needed. Keep token secret; never commit it or share it in chat.
2. In Installation, configure Guild Install with scopes bot and applications.commands. Bot permissions: View Channels, Connect, Speak, Send Messages, Move Members, Manage Channels, Manage Roles, Embed Links, Read Message History. Install it in your server. Administrator is not required. Ensure these effective permissions exist in the game categories.
3. Enable Developer Mode in Discord, then right click the server and copy its server ID.
4. In a terminal:

    npm install
    cp .env.example .env

   Edit .env: fill DISCORD_TOKEN and DISCORD_GUILD_ID. Leave DATA_FILE as-is or use a persistent path.
5. Run `npm start`. On successful connection, slash commands are registered only in your configured guild. No privileged intents are needed.
6. Disable the old bot during testing (avoid overlapping voice moves). Use a dedicated Daytime category containing your Town Square and discussion voice channels. Invoke `/setup town-square:<your voice channel> storyteller:<optional existing ST role> night-category:<optional category>`. Without night-category, a new private category is created. No existing channels are deleted. Existing Night cottages are not reused; the bot tracks only its own cottages. Other channels in Daytime will be treated as game rooms, so keep unrelated voice channels elsewhere.

## Commands
- /setup — register one town in the guild (Manage Server required).
- /panel — private Storyteller dashboard with phase-specific buttons and forms.
- /web — get a private sign-in link for the local Storyteller dashboard.
- /night — move non-bot, non-Storyteller users in Daytime voice rooms to private cottages; ST remains where they are. Reuse each player's saved cottage and report individual failures.
- /day — move occupants of managed cottages and Daytime voice rooms back to Town Square.
- /vote — gather only users currently in Daytime discussion rooms (does not cast/count votes).
- /timer minutes:5 — automatically gather Daytime users after 5 minutes.
- /stoptimer — cancel.
- /status — show configuration, phase and timer.

All controls require Manage Server or the configured Storyteller role. Set the Storyteller role if multiple STs should be excluded from /night. Controller is always excluded on /night. The timer isn't persistent through restart; town/cottage IDs persist in the JSON data file. Bot doesn't modify names or assign character roles.

## Running a game from the web dashboard

Start or restart the bot with `npm start`, then run `/web` in Discord as a Storyteller or server manager. Open the private link in a browser on the computer running the bot. Each link is single-use and expires after five minutes. The browser session lasts up to eight hours. Use **Keluar dari dashboard** to end it early.

If opening the Discord link fails, go directly to `http://127.0.0.1:4317/`, paste the complete private link into **Tautan privat dari Discord**, and select **Masuk**.

The dashboard listens on `127.0.0.1:4317`. Run `/setup` in Discord for a new town, then select **Pengaturan → Channel publik** in the dashboard. Use the sidebar to switch between the lobby and character setup, night actions, nominations, and round settings. The browser refreshes game data every four seconds. Players still join and vote in Discord and receive private information in DM or cottage chat. The web dashboard and `/panel` share the same game data.

## Running a game from /panel

Run `/publicchannel channel:#game-public` after setup, or use **Asisten ST → Channel publik** in `/panel`. Choose a text channel visible to all players. Give the bot View Channel, Send Messages, Embed Links and Read Message History there so it can update ballots. Then use `/panel` from your private control channel. The panel, role assignments, Grimoire and private results stay private.

Lobby invitations, ballots, nomination results, timer reminders and completion, announcements, deaths and executions go to the configured channel. Check the destination on the panel or with `/status`. It survives resets and restarts. Existing lobby messages stay where posted. Close active voting before changing channels. Until a destination is configured, public posts use the invoking channel. If a configured channel becomes unavailable, the bot does not redirect messages to the control channel.

1. Choose **Buka lobi**. After players join, use **Perbarui** and **Pemain** to check the list, then **Kunci lobi**. The living and dead counts cover assigned characters only.
2. With players in Daytime voice, use **Saran role** to suggest a lineup for the active script. Use **Pilih role** once per player. Set **Evil Call** and **Undi penanda** if needed. Check **Grimoire** privately. Use slash commands for custom roles, eligibility overrides and detailed notes.
3. Choose **Night**, wait for successful moves, then **Preview First Night**. Review the private preview and use its separate send button within five minutes. **Day** brings players back and starts the next day.
4. **Timer** accepts 1–30 minutes. **Kumpulkan** ends discussion early. Use **Nominasi**, **Kunci voting** or **Batalkan voting**, then **Tutup nominasi** after all ballots. Apply deaths with **Status hidup**. Repeat Night and Day as needed.
5. During Day with no active ballot choose **Akhiri game** and type `RESET`. This performs the same cleanup as `/firstnight reset confirm:True`.

Use **Perbarui** after external actions such as signups, timer expiry or changes by another Storyteller. **Pengaturan** shows current configuration and the commands for changing it. Day numbering starts with the first return from Night tracked by this version.

### Round controls and message previews

Use `/firstnight inspect player:@name` to preview the private character card. The same renderer is used for delivery. Public night and morning announcements are manual presets under **Asisten ST → Pengumuman**. Sending a preset does not move players. The timer posts at one minute remaining and at 10% remaining, skipping duplicate or start-time alerts. A five-minute timer posts at 60 and 30 seconds. Stopping or replacing it cancels pending reminders.

Return to Day and finish active voting before choosing either option.

- **Main lagi** (type `REPLAY`) or `/firstnight replay confirm:True` keeps the same locked lobby, Player roles, script, Fabled, channels and cottages. It clears assignments, secret info, notes, deaths, ghost votes, ballots, timer and night progress. Choose **Pilih role** or **Asisten ST → Acak karakter** immediately. No repeat signup is needed.
- **Akhiri game** (type `RESET`) or `/firstnight reset confirm:True` clears the lobby, deletes empty bot-created cottages in Night and removes the Player roles the bot granted. Leave all cottages first, including Storytellers. The category, Town Square and untracked channels stay intact. Moved or repurposed channels outside that voice category are left alone. The next Night creates fresh cottages as needed. If a removal fails, fix permissions and repeat reset. Roles already held before signup are left alone. Old DMs remain in Discord in both cases.

## Storyteller assistant

Open **Asisten ST** from `/panel` outside an active ballot. **Panel utama** returns to the dashboard. The external Grimoire stays under your control. The bot does not synchronize with that website.

- **Acak karakter** draws a private random permutation of the selected script characters for unassigned lobby members. Manually assign special roles such as Traveller or disguised Lunatic first. Choose one role per remaining player and include exactly one real Demon across the roster. Check the composition yourself. The draw locks signup, preserves existing assignments, clears hidden draws and does not send DMs. Use Grimoire to review, add clues, draw markers, then use Preview First Night during Night.
- **Night** opens the night phase. Go to **Asisten ST** for the first or subsequent [night order](https://release.botc.app/resources/data/nightsheet.json). Check ST reminders manually. **Masuk cottage** moves only the operator who clicked it. Join voice first. The player must already be in their assigned cottage. **Selesai**, **Lewati** and **Mundur** update shared progress without moving anyone. Use **Kunjungi pemain** for custom roles, conditional triggers or changed characters and **Kembali ke Square** before Day. The checklist follows active characters when the ST records a change. Check trigger timing, deaths, ability use and exceptions in the website Grimoire. Progress survives restarts and clears after a successful Day or game reset.
- **Kirim DM** sends your text immediately to one selected roster member. This does not change the First Night delivery record.
- **Pengumuman** posts a preset to the public destination. Morning, discussion, nominations, no execution and team victories do not change phase or reset the game.
- **Kematian / eksekusi** publicly announces only the player and outcome. Death updates the voting record and preserves spent ghost votes. Execution with survival leaves status unchanged. For a silent correction use **Status hidup** on the dashboard.

### Role guides and table rules

Open **Asisten ST → Panduan role**, then select a player. The private guide shows the character, timing, and any known disguise or Traveller alignment. Use the same form to mark a supported once-per-game ability used or clear the mark. The mark is a reminder for the ST and is cleared by replay or reset. **Aturan meja** lists the selected Fabled and any Fabled or Loric in the imported script.

Official roles keep their existing forms when they appear in an imported script. A form with a long character list accepts a name or ID from `/roles list`. Characters without a dedicated form still have a reference and can use **Tanya pemain** or **Kirim DM**. Use `/firstnight traveller` to assign imported Travellers. Review special voting rules and character changes in Grimoire.

### Applying effects during play

After First Night delivery, use **Asisten ST → Ubah karakter** to pick a roster member and enter the character name or ID from the active script. The current role guide, night list and relevant prompts switch to that character. Close any pending night request or ballot first. The change preserves earlier First Night messages, the player's alignment, life status and voting history. Tell affected players privately and make the same change in the external Grimoire. For several changes, review all outcomes together before entering them one at a time.

Use **Terapkan efek** to record or clear poisoned, drunk, protected, dead, ability used, ghost vote used, or Good/Evil alignment. Clear **Dead** to revive a player. Revival preserves their ghost vote record. Clear **Ghost Vote Used** separately when a rule restores it. Poison, drunkenness, and protection can have multiple sources. To clear one source, enter the same source name. Each of these temporary effects can expire on the next successful dawn or dusk transition. The ST decides whether an effect applies and how exceptions work. These edits send no public announcement.

**Token role** opens the existing Grimoire token menu, including hidden markers. Use **Reminder** to add any named reminder from a custom script or your own scenario. Select a player for a personal reminder or leave the field empty for a table reminder. Reminders can expire at dawn, at dusk, or when manually removed. **Panduan role** shows active effects, reminders, and known tokens from imported script data. A custom reminder records what the ST should check. Use **Terapkan efek** when the game state itself needs to change.

### Night actions by DM

Keep using Night for private sleep cottages. Check First Night delivery first. Open **Asisten ST** at night and work through the list in order. The bot waits for your instruction at each step. Voice visits are optional.

- **Kirim petunjuk** for Washerwoman, Librarian and Investigator sends two roster names and one character of the matching type. Librarian also has **Tanpa Outsider**. **Kirim angka** validates the number for roles such as Chef, Empath and Juggler. **Kirim info** sends free text for other steps. Skip clues already delivered in First Night DMs.
- **Minta aksi** sends a private form to the indicated recipient. Fortune Teller chooses two distinct players. Gambler, Cerenovus and Pit-Hag choose a player and a character. Optional actions include a pass button. For Po, the ST selects the ordinary prompt or the three-target prompt. For Barber, check the displayed Demon from the initial roster before sending.
- **Tanya pemain** asks any roster member a free-text question for special interactions, changed roles or custom characters. Only one request can be open at once. The answer appears privately on the requesting panel. Use **Perbarui** after restarting or if the panel did not refresh.
- Reply with **Ya**, **Tidak**, **Dicatat** or **Balas DM**. Then click **Selesai**. **Batalkan** invalidates the prompt without sending a result. Day and game reset also invalidate old prompts.
- Pending questions and answers are stored temporarily in the private town file. No automatic effects, alignment checks or synchronization with the external Grimoire. The ST checks eligibility, previous choices, once-per-game uses, permissions, role changes and special results. Use **Kirim DM** or the cottage if a player cannot use a form.

### Solo DM test

Run `/testdm` as a Storyteller or server manager to try Fortune Teller. Pick two fictional targets in your DM and choose the simulated Storyteller response. Use `/testdm role:Washerwoman` for an information-only example. Other sample actions let you acknowledge the selection. Simulations only reach the invoking account, do not touch game data, and expire after 15 minutes, a new demo or a restart. No lobby or public destination is needed.

## First live test
Use a private test server and a few accounts with ordinary player permissions. Run /setup, then /night, /day, /vote, and /timer. Check that each player can only see their own cottage (server administrators inherently bypass channel permissions), and a failed move is reported rather than aborting the other moves. A failed /night can be retried after correcting its reported error. Don't rely on the bot in a paid game until you've verified these steps.

## Terminal output

Run `npm start` to see a color-coded activity feed with Jakarta time (WIB), lobby and movement counts, private delivery status, timer events and voting totals. Warnings and errors include safe diagnostic codes when available. Player identities, roles, DM text, individual votes and raw Discord errors are omitted. The bot writes no log files. Set `NO_COLOR=1` to disable colors.

## Troubleshooting
If Discord returns a 400/403, the command includes the status, error code, validation details when available, and affected member. The console only shows safe diagnostic codes and aggregate counts. If there are stale voice states, retry after the player has reconnected. The bot refuses to move someone who changed channels during the operation.
To switch towns, stop the bot, back up data/towns.json, remove the existing guild entry from that file and rerun /setup with the desired configuration. This does not delete any previous channels. Keep previous cottages private and manually clean up unused channels as needed.
Only use one running bot instance per guild. Keep storage private. Long-running deployments need a persistent disk for DATA_FILE.

## Development
`npm test` runs offline unit tests. `npm run check` checks the entry point's JavaScript syntax. Live Discord integration is not covered by these tests and requires your application credentials and test server.

## Docker (optional)
Build with `docker build -t malvidra-clocktower .` and run with `docker run -d --restart unless-stopped --env-file .env -e DATA_FILE=/data/towns.json -v clocktower-observer-data:/data malvidra-clocktower`. Docker or another persistent host must stay online for commands and timers to work.

## First Night — private role messages

This is an optional Storyteller workflow; nothing is sent automatically by /night.
Only the configured Storyteller role or server managers can access these commands.
Command responses are ephemeral. Choose **Kirim via chat cottage** to send each player their own message in their voice channel’s **Open Chat**, or **Kirim via DM** for the private role card. Cottage chat is visible to its owner, authorized Storytellers and administrators. Both routes include the active script’s role reference and bluff reminder.
Use original, manually supplied role text and information from your own game materials.

1. For a new game run /firstnight reset confirm:True. This ends the lobby and clears round data. Use replay instead to retain the players. Previously delivered DMs cannot be recalled.
2. Run /firstnight assign once per player. Enter their **perceived** role, actual team (Good, Minion, Demon, Other), and the explanation/private info they should receive. Reassigning replaces an entry before delivery starts.
3. For an automatic secret draw, mark only eligible Good players: Drunk for those whose perceived role can be used for Drunk, Red Herring for eligible targets, Both if eligible for both, Neither otherwise. /firstnight draw drunk:True red-herring:True selects uniformly among valid combinations; distinct:True prevents overlap. Set either flag False to omit that marker. Changing the roster clears the previous draw. Use /firstnight info player:<user> text:<updated info> if you need to update a clue after the draw without clearing the markers. Secret results appear in the Storyteller-only preview and are never inserted into player DMs. Storyteller must adjust actual game state and any role-specific information manually; this bot does not resolve abilities or game-specific exceptions.
4. Optionally run /firstnight configure evil-call:True bluffs:<your chosen bluff names>. Automatic Evil Call is opt-in, requires exactly one Demon and at least one Minion, sends each Minion the Demon and other Minions, and sends the Demon the Minion identities plus optional bluffs. It does not expose other players' role names. For special setups disable automatic Evil Call and supply customized info individually.
5. Run /firstnight preview to review roster, hidden markers and pending recipients; /firstnight inspect player:<user> shows that player’s message. Run /night, wait for a successful move, then pick the delivery route from the private preview. Only the Storyteller who opened the preview can confirm within five minutes.
6. Failures are reported privately. For cottage chat, confirm the player is in their assigned cottage and that the chat is private and writable. For DMs, check the player’s DM settings. Reopen the preview to retry via the same route. Successfully recorded message parts are skipped. The roster is frozen after the first send attempt; reset only when starting a new game. A crash between sending and saving can leave delivery uncertain; check with the recipient before retrying.

The roster, hidden markers, message plan, and delivery status are stored in the local DATA_FILE alongside town configuration. Keep this file private; it is ignored by git. Back it up securely if needed; reset First Night after each game. The implementation does not automatically assign base roles or modify any external game/grimoire.

## Private reminder tokens

After finalizing the roster open **Grimoire** on the panel or use `/notes overview`. Pick the source character from the menu, then choose a token, target and Pasang or Lepas. Alternatively use `/notes token player:@Andi token:Washerwoman · Townsfolk active:True` and choose the autocomplete result. `/notes player` shows individual markers. The inventory and copy counts follow the [official character data](https://release.botc.app/resources/data/roles.json) for the included editions, Travellers and Fabled.

- Washerwoman uses Townsfolk and Wrong. Librarian uses Outsider and Wrong, or the separate no-Outsider button. Investigator uses Minion and Wrong. Mark two different players. The clue form suggests both names and a matching role if known. Review registration exceptions such as Spy and Recluse, drunkenness and poisoning before sending. No marker labels are sent.
- [Drunk](https://wiki.bloodontheclocktower.com/Drunk) occupies an Outsider slot. Assign an unused Townsfolk disguise and mark Is The Drunk. This is the default draw mode. Temporary [drunkenness](https://wiki.bloodontheclocktower.com/States) is a separate condition. Permanent drunkenness is an optional Malvidra house rule.
- Choose one Good player for [Red Herring](https://wiki.bloodontheclocktower.com/Fortune_Teller) when Fortune Teller is present. The target can be the Fortune Teller. Keep it fixed throughout the game.
- Changing assignments clears reminders. Draw replaces Drunk and Red Herring together. Replay and full reset clear all markers. Standard short-lived markers such as Monk Safe and Innkeeper Safe expire at dawn, Poisoner Poisoned and Butler Master at dusk. Other durations and conditional abilities are adjudicated manually. Generic status notes are independent. A Dead reminder does not by itself kill a player or spend a ghost vote.

## Role reference and Storyteller notes

The built-in reference covers [Trouble Brewing](https://wiki.bloodontheclocktower.com/Trouble_Brewing) (22), [Bad Moon Rising](https://wiki.bloodontheclocktower.com/Bad_Moon_Rising) (25), [Sects & Violets](https://wiki.bloodontheclocktower.com/Sects_%26_Violets) (25), [Travellers](https://wiki.bloodontheclocktower.com/Travellers) (15 edition characters and 3 experimental) and [Fabled](https://wiki.bloodontheclocktower.com/Fabled) (14). It uses original Indonesian summaries of public game mechanics with links to each official wiki page, not copied game artwork or official ability text. Always consult the linked official rules for edge cases. Import other scripts or use /firstnight assign with your own text.

- Before the first assignment, choose **Pilih script** or `/script select`. Reset clears local Fabled selections and returns built-in editions to Trouble Brewing. Imported scripts remain selected. `/roles list` and `/roles show` are private references for Storytellers and players with the configured Player role, or all server members when no Player role is configured.
- Use **Fabled** to replace the active set or choose Nonaktif to clear it. These are private reminders. Announce them and apply their effects manually.
- After all players join, assign **Traveller** before asking for a suggestion. Select the secret alignment and supply private information (including the Demon for Evil Travellers). Announce the character publicly yourself. Assigned Travellers move with players and can vote, but are excluded from setup counts and cannot be execution nominees. Handle exile, later arrivals, departures and special vote rules manually. The assignment interface is for First Night only.
- **Lunatic** in Bad Moon Rising lets you select a perceived Demon. The DM shows only the disguise and any extra information you supply. Give the real Demon their additional information manually. Review every special DM with /firstnight inspect.
- Bad Moon Rising and Sects & Violets suggestions are random starting compositions for 5–15 regular players. They adjust Outsider counts for Godfather, Fang Gu and Vigormortis and suggest three unused Good bluffs. Difficulty tuning, Baron and automatic Drunk/Red Herring candidate defaults are specific to Trouble Brewing. Apply Fabled and other special rules yourself.
- /firstnight pick player:<user> role:<role> optionally info:<private clue> automatically includes the role summary and wiki link in that player's DM. Drunk is not a selectable DM role: choose a perceived Townsfolk, then mark Is The Drunk in Grimoire or use draw. Trouble Brewing candidate eligibility: Townsfolk both, Outsider Red Herring only, Evil neither; override if needed. /firstnight info edits only the extra clue for a picked role (use "-" to clear it), without losing its summary or drawing again.
- /notes overview or the Grimoire button on /panel displays the secret roster, markers and status. /notes player shows a single player's actual starting role, perceived role, marker, active status with effect explanation, and free-text notes.
- /notes status player:<user> condition:Poisoned active:True source:Poisoner until:Next dusk records a condition and its source/expiry reminder. Set active:False to clear. Expiry and game-specific effects are managed manually by the Storyteller; this is bookkeeping, not an automatic ability resolver.
- /notes add player:<user> text:<note> saves a private note; /notes remove removes a numbered note. /notes effects explains available conditions.

Reference pages: https://wiki.bloodontheclocktower.com/Trouble_Brewing and https://wiki.bloodontheclocktower.com/States

### Custom scripts

In Day, before assigning roles, open the official [Script Tool](https://script.bloodontheclocktower.com/) and choose **Copy Script Link**. Paste the link into `/script import`. Use `/script show` to check the active script, `/roles list` for the roster of available characters, and `/script night` for the private night order and reminders. `/suggest` proposes a basic lineup from eligible official characters. Review special setup, jinxes and homebrew manually. Use `/firstnight pick` when the script has more characters than fit in the panel’s Discord select menu. Use `/script trouble-brewing` to switch back between games.

### Setup Advisor

- Gather players in Town Square or another voice channel within the configured Daytime category. Run /suggest before /night. It counts connected humans, excluding other bots, the command invoker and members with the configured Storyteller role.
- Set difficulty to Easy, Balanced (default), or Hard; optionally baron:True. The advisor proposes a Trouble Brewing lineup for 5–15 players, not an automatic assignment. It gives role counts, information mix, suggested Drunk candidates, a Red Herring reminder, recommended Evil Call and bluffs. The recommendation is private. Run again for alternatives.
- Difficulty is a heuristic, not a guarantee of game balance. Use /firstnight pick to assign roles, optionally override eligibility to follow the suggested Drunk candidates, then /firstnight draw and review before DM.

### Interactive nomination voting

1. Assign the current game's roster via /firstnight pick or assign. Use /notes status to record dead players and any already-spent ghost votes. No role names or private notes are published.
2. During the Day phase, /vote still gathers players into Town Square. The Storyteller runs /ballot nominate nominator:<player> nominee:<player> after the nomination is spoken aloud.
3. Players press Yes / Execute or Pass on the public message; choices and totals update publicly. This is simultaneous, revisable voting rather than the official sequential clockwise hand count. The Storyteller can use /ballot adjust player:<player> choice:<yes/pass/clear> to count manual votes or adjudicate ability exceptions (e.g. Butler). Roles and abilities are not automatically resolved.
4. Close · ST locks votes, consumes any dead player's final YES ghost vote and records the tally; Cancel · ST discards the ballot without consuming votes. Slash alternatives: /ballot close, /ballot cancel. /ballot refresh repairs the active message if a Discord edit failed.
5. Each living player may nominate once per day, each nominee may be nominated once. At least half of living players rounded up must vote YES; highest qualified tally is the candidate, a tie gives no candidate. /ballot result gives the private day's history; /ballot end closes nominations and posts the result. Storyteller adjudicates actual execution and death manually, including exceptional abilities. Mark death in /notes status if appropriate. Day history resets after returning from Night; First Night reset starts a new game and clears voting history.
6. Voting state persists with the local town data. Close or cancel the current ballot before changing phase, roster or life/ghost-vote status.

### Exclude spectators using a Discord participant role

Create a normal Discord role (for example Player), assign it only to the current game's participants, then run /playerrole role:@Player while the bot is in Day and no ballot is active. Existing town configuration is retained; new towns can set /setup player-role:@Player. /status shows the configured role. Never use @everyone or the Storyteller role.

When configured, /suggest, /night, /day, /vote and the discussion timer select only humans with that role (excluding the controller and configured Storytellers), within the usual voice scope. Viewers can stay in Town Square or discussion rooms without being moved. Membership is fetched from Discord at use time; no privileged intent is required. Keep the role on players throughout a game, even after death, and remove it once everyone has returned to Town Square. First Night assignments and ballots additionally validate participant membership; the ballot still needs the First Night roster. Without a configured participant role, the previous selection behaviour is retained.

### Automatic Player role on signup

Before opening a lobby, create a dedicated non-privileged Player role below the bot and your own highest role. Give the bot Manage Roles. Run `/playerrole role:@Player` with Manage Roles or select the role during setup. Previously configured filters need to be explicitly linked again before automatic grants begin. Check **Role otomatis saat Join** in `/status`. Keep the lobby invitation channel visible to members who do not have Player yet.

When enabled, Join adds Player and Keluar removes it if granted by the bot. If no role is configured, signup still works. While a lobby exists its roster determines participation.

### Lobby signup

During Day, before assigning characters, a Storyteller can run `/lobby open` after checking the public destination. Players click Join or Keluar. The host, configured Storytellers and bots cannot join. Reposting keeps the same list (up to 30 players). Use `/lobby status` to check the list privately. Use `/lobby close` to lock it, or let the first successful character assignment or start of Night lock it automatically.

Until reset, signup replaces the Player role filter even if a role was configured. Voice actions and suggestions still require players in the relevant voice channels. Joining does not assign a character or grant a ballot without a First Night entry.

Return everyone with `/day`, finish any active ballot, then run `/firstnight reset confirm:True`. This clears signup, First Night data, voting and the discussion timer. Old buttons remain visible but are rejected. The original role or voice-only filter resumes until you open a new lobby.
