# 🤖 Robot Office

A pixel-art office in your browser where every **Claude Code CLI session is a robot worker**.
Robots sit at their project's desk pod while Claude is working, and wander off to the
game room, billiard room, pantry, library lounge, meeting room or charging bay when it's idle.

Inspired by [pixel-agents](https://github.com/pixel-agents-hq/pixel-agents), but standalone, browser-based and robot-themed.

![Robot Office in demo mode](docs/screenshot.png)

## Quick start

Requires Node.js 18+ and [Claude Code](https://claude.com/claude-code). Then run:

```bash
npx github:zerophreeze/robot-office
```

and open <http://localhost:4747>. Every Claude Code session you start (in any folder) shows up as a robot within a second or two.

Or clone it and run it yourself:

```bash
git clone https://github.com/zerophreeze/robot-office.git
cd robot-office
npm start            # or: node server.js
```

No dependencies, no install step, and nothing to configure in Claude Code. Everything stays on your machine:
the server only reads your local transcripts and listens on `127.0.0.1`.

Try it without any sessions: <http://localhost:4747/?demo=1>

Works on macOS, Linux and Windows. Answering prompts from the browser needs macOS (Terminal or iTerm2) or tmux.

## Look & feel
A 90s 16-bit RPG look with modern motion. The office is drawn in code: chunky pixel art in a 3/4 top-down view,
with dark sprite outlines, cream wall tops, and a different wall finish in each room (brick library, wood-panelled
meeting room, tiled pantry, neon game room…). Robots are chibi sprites with a face screen and a few head shapes.
Because the world is rasterised at 3× and blended with nearest-neighbour or smooth scaling as needed, animation is sub-pixel smooth:
- walk cycles that depend on personality
- idle breathing, blinking and an antenna that swings behind the head
- footstep dust, plants swaying in a breeze
- light shafts through the windows, an elevator that eases open
- a camera that eases on zoom, pan and focus
- dialogue boxes that pop in and type out their text

Text uses the pixel fonts *Pixelify Sans* and *Silkscreen* (SIL Open Font License), bundled in `public/fonts`.

## How it hooks into Claude Code

The server watches the transcripts Claude Code already writes to `~/.claude/projects/<project>/<session>.jsonl`
(about once a second, reading only new bytes) and reads `~/.claude/sessions/*.json` to learn which sessions are running, what they're called, and when one is waiting for you
(older Claude Code versions fall back to `ps` + `lsof`).

| Transcript signal | Robot behaviour |
|---|---|
| You send a prompt | Robot shows `!`, hurries to its desk and sits down |
| `Edit` / `Write` | Types; code scrolls on its monitor |
| `Bash` | Green terminal on the monitor |
| `Read` / `Grep` / `Glob` | Scrolling document |
| `WebFetch` / `WebSearch` / MCP | Web page on the monitor |
| `Task` / `Agent` | A **worker robot** (hard hat) spawns for each sub-agent, sits next to its manager and works on its own tools |
| Sub-agent finishes | The worker walks over to its manager, says its report out loud, gets a “thanks”, then takes the elevator out |
| Claude writes text | The robot says the first sentence in a 💬 speech bubble |
| `SendMessage` to an agent | Blue speech line from sender to the target worker robot |
| `AskUserQuestion` | Amber ❓ bubble with the question |
| A tool call pending with no progress | Orange **"? needs you"** bubble (probably waiting on a permission prompt or question) |
| Turn finishes | `✓ done`, then the robot goes on break |

Each **Claude session gets its own pod** of 4 desks (the session's robot plus its workers), with a sign showing the
**session's name**, the same name Claude Code shows (your `/rename`, or the title it picks). There are only 4 pods: when they're all taken (or a team
has more than 4 robots), the extra robots grab a **portable laptop** and work wherever there's a seat —
the pantry tables, the meeting table, sofas or armchairs, staying close to their team. A laptop seat is freed as soon as its robot takes a break. Sessions are shown if they were active in the
last 30 minutes, or if a `claude` process is still running in that folder. When a session disappears, its robot takes the elevator out.

### What robots do on break
Arcade cabinets, gaming on the TV couch, ping pong, foosball, pool, darts, jukebox dancing, the bar,
coffee machine, fridge, microwave, vending machines, lunch tables, library shelves, reading armchairs,
napping on the sofa (zzz), the aquarium, whiteboard doodles, meeting-room chats, the water cooler,
gazing out the window (the sky follows your local time), checking the server racks, tinkering at the
workbench, topping up oil, and recharging at the docks.

### Characters and chatter
Every robot gets a unique name and one of 14 archetypes (The Optimist, The Philosopher, The Gossip, The Night Owl,
The Pool Shark, The DJ, The Comedian…). The archetype sets its favourite spots, walking style and speed, a quirk it does
while strolling (humming, air guitar, meditating…), how chatty it is, and its lines of dialogue. Idle robots greet each
other when they pass, start conversations when they hang out near each other (or walk over to visit a friend), and talk to
themselves now and then. Every line is listed in the **Office chatter** log in the side panel. Lines that come from a real
session are tagged `session`.

### Looks

Every robot gets its own paint job from its session id: one of 8 finishes (white, pastel, graphite, bold, metal, cream, two-tone), its own colour, an accent that matches or contrasts, and one of 8 eye colours. On top of that come the head, antenna, eyes and wheels or legs, so two robots rarely look alike. The project colour stays on pod signs and in the panel.

### The office grows

When there are more sessions (and sub-agent robots) than pods, an **Annex Workspace** opens on the east side, with 4 more pods each time, up to 12 pods. The camera pulls back to show it. Add `?annex=1` or `?annex=2` to the URL to preview it.

### Table tennis

Ping pong always takes two. A robot that wants to play invites an idle colleague over ("@Beep-77 ping pong? 🏓"); with nobody free it finds something else to do. When one player leaves, the other wraps up with a "GG!".

### Feelings

Robots react to what really happens in their session. A failed step gets an annoyed frown and a "?!". Three failures in a row and the robot is stuck: worried face, sweat drop, a little rain cloud, scratching its head between keystrokes. When a step finally works after that, it jumps up with a 💡 ("Got it!!"). If you say no to a step it looks sad, if you interrupt it, it's startled, and when a turn that fought back finally finishes it wipes its brow ("Phew… that was a tough one"). Sub-agent workers have their own feelings too.

### Levels 1–10

Each session's robots level up as the session does real work: XP comes from time spent actually working (2 per minute; idle time and time waiting on you earn nothing), steps taken (½ each), files changed (2 each) and workers started (5 each). Every level-up gets a little jump and a burst of sparks, and level 10 gets a full light show. Each level adds gear: bronze pip → silver bars → gold star → gold belt → red cape → gold shoulder pads → sparkles → glowing aura → halo and rainbow antenna. The body evolves too: levels 1–2 are boxy **Rookie** bots with bolts and one antenna, 3–4 get their own **Standard** model, 5–6 (**Pro**) a glowing chest core, 7–8 (**Elite**) ear fins and jet boots, 9 a **Hover** jet instead of legs, and 10 is **Ascended**: no legs, floating on an anti-gravity glow with a visor, energy core and a sparkle trail, over a bright, colour-shifting pool of light with spinning rings and rising sparks. The side panel shows each robot's level; hover it to see XP to the next one.

To preview every look, open `http://localhost:4747/?lvtest`. It adds ten robots labelled **TEST**, one for each level, to that browser tab only. They never take a pod and aren't real sessions. Press **L** to level up the selected test robot, or the lowest one, and watch the show. Levels are worked out from the transcript, so they stay the same after a restart.

## Never lose your place
Robot Office is built so you can jump between sessions without reading through terminal scrollback.

- **Inbox tray** (top bar): a robot icon for every session that needs you. **?** means it has a question,
  **!** means it needs your OK, **✓** means it finished and you haven't looked yet. Click an icon, or press **N** to
  go to the next one. The tab title shows the count, e.g. `(2) Robot Office`.
- **Badges on the map**: waiting robots have a bouncing **?** or **!** over their head even while walking around, and a
  robot that's off-screen gets an arrow at the edge of the view. Click the arrow to fly there.
- **“Where was I?”** (click any robot): the session's name and a status line (*Working · 3m*, *Needs you*, *Done 12m ago,
  your turn*), plus a recap built from the transcript:
  - what you started with;
  - what you last asked;
  - what Claude said at the end;
  - its to-do progress;
  - the steps of this turn in plain words (“Ran the test suite”, “Edited auth.ts”);
  - the files it changed.
- **Chat**: the conversation as clean chat bubbles. Tool steps are folded into one line, and Claude's Markdown is rendered.
  Type in the box to message Claude; it goes straight into that session's terminal (press **R** to start typing).
- **Alerts** (🔔): a little chime, and a desktop notification when the tab is in the background, whenever a robot needs
  you or finishes. Clicking the notification takes you to that robot.

| Key | |
|---|---|
| **N** | next robot that needs you |
| **1–9** | pick that option on the active “needs you” card (or open the Nth robot in the tray) |
| **R** | reply to the selected session |
| **F** | fit the office to the screen |
| **Esc** | close the card |

## Answer Claude from the browser
When a session needs you (a permission prompt or a question), a **“needs you” card** appears at the top of the side panel:

- **⤴ Terminal**: brings that session's terminal window and tab to the front.
- **Option buttons**: the same choices the terminal is showing (*Yes / Yes, and always allow… / No*, or the question's
  options). Click one and it is picked in the terminal for you.
- **Reply box**: type a free-text answer (*Type something else*), or, on a permission prompt, say **No and tell
  Claude what to do instead**.

The inspector of any running session also has an **Open in Terminal** button.

| Terminal | Focus tab | Answer from browser |
|---|---|---|
| macOS Terminal | ✅ | ✅ |
| iTerm2 | ✅ | ✅ |
| tmux (any terminal, any OS) | ✅ | ✅ |
| Other macOS apps (VS Code, Cursor, Warp, Ghostty…) | brings the app to the front | answer in the app |

It works by reading the terminal's screen and typing the keys you would type. On macOS this uses AppleScript, so the first time,
macOS asks whether the terminal may be controlled: click **Allow**. You can change this later in
*System Settings → Privacy & Security → Automation*. Running sessions are found through the
`~/.claude/sessions/<pid>.json` files Claude Code writes, which also give the exact **waiting** status and session name.

**Safety:** these controls only work for a page served by your own server. Each server run makes a new secret token,
requests from other websites are refused (Origin and Host checks), and the controls are off when you set `HOST` to
something other than localhost (unless `ROBOT_OFFICE_CONTROL=1`). Set `ROBOT_OFFICE_CONTROL=0` to turn them off completely.

## Controls
- Scroll to zoom, drag to pan, double-click or **F** to fit
- Click a robot (or a row in the side panel) to inspect it: character card, session title, branch, current tool, its workers
- **Click-to-move:** with a robot selected, click anywhere on the map to send it there. Clicking furniture (arcade, couch,
  pool table…) makes it use that spot. Only robots on break take orders: working robots and workers refuse with a busy line.
  A new prompt still pulls the robot back to its desk.
- **Esc** (or clicking empty space outside the office) clears the selection

## Configuration (environment variables)
| Variable | Default | |
|---|---|---|
| `PORT` | `4747` | HTTP port |
| `HOST` | `127.0.0.1` | Set to `0.0.0.0` to view from another device on your network |
| `ACTIVE_MINUTES` | `30` | How long an idle session stays in the office |
| `CLAUDE_PROJECTS_DIR` | `~/.claude/projects` | Transcript location |
| `CLAUDE_SESSIONS_DIR` | `~/.claude/sessions` | Running-session files (pid, name, status) |
| `ROBOT_OFFICE_CONTROL` | on for localhost | `0` turns off focus and answer; `1` allows them even when `HOST` isn't localhost |

## Files
- `server.js` — transcript watcher + Server-Sent Events stream (`/events`, `/api/state`), terminal control API (`/api/term/*`)
- `terminal.js` — finds a session's terminal tab (Terminal, iTerm2, tmux), focuses it, reads its screen and types into it
- `public/world.js` — office map, rooms, furniture, activity spots (all art is drawn in code)
- `public/characters.js` — archetypes, names, dialogue lines and conversation scripts
- `public/robots.js` — robot sprites, pathfinding, behaviour state machine, workers, speech and chatter
- `public/main.js` — rendering loop, camera, side panel, demo mode
- `public/hud.js` — inbox tray, “Where was I?” session card and chat, map badges, keyboard shortcuts, alerts

## License
MIT. The bundled fonts (*Pixelify Sans*, *Silkscreen*) are under the SIL Open Font License 1.1, see `public/fonts/OFL.txt`.
