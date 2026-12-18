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

Works on macOS and Linux. On Windows the office still works, but robots only appear for sessions active in the last 30 minutes,
because the check for running `claude` processes uses `pgrep`/`lsof`.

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
(about once a second, reading only new bytes) and also checks which folders have a running `claude` process (`pgrep` + `lsof`).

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

Each **project gets its own pod** of 4 desks with a name sign. There are only 4 pods: when they're all taken (or a team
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

## Files
- `server.js` — transcript watcher + Server-Sent Events stream (`/events`, `/api/state`)
- `public/world.js` — office map, rooms, furniture, activity spots (all art is drawn in code)
- `public/characters.js` — archetypes, names, dialogue lines and conversation scripts
- `public/robots.js` — robot sprites, pathfinding, behaviour state machine, workers, speech and chatter
- `public/main.js` — rendering loop, camera, HUD

## License
MIT. The bundled fonts (*Pixelify Sans*, *Silkscreen*) are under the SIL Open Font License 1.1, see `public/fonts/OFL.txt`.
