# Robot Office self-improve log

## How it works (learned on run 1)
- No Claude hooks. `server.js` polls `~/.claude/projects/<dir>/<session>.jsonl` (and sub-agent transcripts) every 1 s and reads `~/.claude/sessions/<pid>.json` for liveness, name and busy/idle/waiting status. Nothing ever writes to Claude's files, so a Claude session can never be slowed down.
- The browser gets snapshots over SSE `/events`. `public/main.js` (loop, panel, demo), `robots.js` (robot AI, desks), `world.js` (map art), `hud.js` (tray, session card, chat).
- Tests: `npm test` (`test/*.test.js`, plain Node, throwaway server on a spare port with temp folders).
- Branch: `self-improve`. Nothing is pushed.

## Ideas (ranked)
0. ~~DONE run 4~~ **[your request]** Level-ups: the longer a session runs, the higher its robots' level, 1–10. Each level-up plays an animation (a grand one at level 10), and each level adds a visible upgrade to the robot (e.g. antenna light, badge, trim colour, cape, halo). Level comes only from real work, never faked: XP is earned by *active* working time plus how hard it worked (tool steps, files edited, sub-agent workers). Time spent idle or waiting earns nothing, so a long but idle session stays low. Robots in a session share its level.
1. ~~DONE run 16~~ [office life] Going home: when a session exits, its robot walks to the elevator and leaves instead of popping out.
2. ~~moved to #11~~
3. ~~DONE run 3~~ [clarity] Pod sign shows how long the session has been working / idle.
4. ~~DONE run 14~~ [clarity] Top-bar counters (working / need you / on break) are clickable and jump to those robots.
5. ~~covered by run 5 (emotions)~~ [office life] Real reaction: when a Bash step fails, the robot shows a short frustrated puff; when it then succeeds, a small cheer.
6. ~~DONE run 26~~ [tycoon] Coins: each finished real turn earns coins, shown in the top bar, kept in localStorage.
7. ~~DONE run 28~~ [tycoon] Spend coins on one decor item (plants / posters) placed in the office.
8. [polish] Cover-fit camera crops the bottom row of room labels; nudge the view so labels stay visible.
9. ~~DONE run 17~~ [office life] After a turn finishes, the robot stands up, stretches, and wanders to the pantry for coffee.
10. ~~DONE run 13~~ [clarity] Hover a robot on the map to see a one-line tooltip: name, session, what it's doing now.
11. ~~DONE run 12~~ [bug, invisible] `live` in `/api/state` is true for any session sharing a folder with a running claude; make it per-session.
12. ~~checked run 7: not a bug~~ A robot's name looked different between the panel and the map script in one run 4 screenshot (Atom-88 vs Atom-62); check names are stable per session across reloads.
14. ~~DONE run 15~~ [bug] Robots that grabbed a laptop seat before the annex opened stay on laptops while annex pods sit empty (seen in demo, run 14); move them to a free pod.
13. ~~checked run 17: already works~~ [office life] Sub-agent workers are so quick (a 5 s worker) that they vanish before reaching a seat; let a finished worker walk over and hand its report to its lead before leaving.

_Added run 18 after playing the app:_
15. ~~DONE run 18~~ [clarity] On page load (or after a server restart) every robot walked in from the elevator, so for ~10 s even working ones read "Heading to desk…". Start them where they really are.
16. ~~DONE run 34~~ [polish] With the annex open, "Fit" leaves black bands above and below the office; fill them (e.g. a dim backdrop) or fit tighter.
17. ~~DONE run 19~~ [clarity] Zoomed out with the annex open, pod signs and status tags get too small to read; keep a minimum readable size.
18. ~~checked run 20: already works~~ [office life] When a session starts a sub-agent, the lead turns to the new worker and hands it the real task in a speech bubble ("Can you map the auth module?").
19. ~~DONE run 20~~ [office life] At night (your local clock) the lights dim and idle robots favour the charging bay and naps.

_Added run 21 after a 60 s demo play-through (60 fps, no stuck/frozen robots, no spot conflicts):_
20. ~~DONE run 21~~ [clarity] Status tags of neighbouring robots overlap (two "Bash · npm test" tags on top of each other, "Edit · App.tsx" over "replying…").
21. ~~DONE run 25~~ [office life] Teammates react to each other's real results: when a worker's step finally works (eureka), its lead glances over and cheers.
22. ~~DONE run 24~~ [clarity] Double-click a robot to follow it with the camera as it walks (Esc or a drag stops following).
23. ~~DONE run 22~~ [clarity] A robot that has waited for you for more than ~2 min gets a stronger nudge (its top-bar icon pulses faster, tag turns red).
24. ~~DONE run 23~~ [office life] Sessions idle for hours ("idle 20h") keep their robot roaming like it's mid-day; after a long idle stretch the robot settles on a sofa or charging dock and dozes until the session wakes up.

_Added run 27:_
25. ~~DONE run 27~~ [bug] A turn started by a slash command (/loop, skills) was never counted as a new turn, so the pod sign showed "busy 21h" and coins could pay such turns only once.

_Added run 29 after playing the demo:_
26. ~~DONE run 29~~ [clarity] Speech bubbles of neighbours talking at once overlap (a lead's "@Worker task" and the worker's reply land on top of each other): 14% of samples.
27. ~~DONE run 32~~ [tycoon] Each session's card shows the coins its finished turns have earned ("earned 45 🪙"), so you see which work pays.
28. ~~DONE run 31~~ [office life] First turn after a long idle stretch (the robot was dozing): it yawns/stretches and grabs a coffee on the way to its desk.
29. ~~DONE run 30~~ [clarity] Hovering a pod sign shows the full session name and project (signs are often cut off: "Pixel-agents-style robot offi…").
30. [tycoon] Second shop item: a desk plant on a robot's own desk (doesn't block walkways), bought per pod.

_Added run 33:_
31. ~~DONE run 33~~ [clarity] While a working robot walks to its desk, its card/plate says only "Heading to desk…" and hides the session's real current step.

_Added run 35 after playing the live app:_
32. ~~DONE run 35~~ [clarity] Hovering/selecting a robot highlights its whole team (lead + workers), so you can see who belongs to whom without reading the panel.
33. ~~DONE run 36~~ [clarity] Press "?" for a small help card (N, 1–9, R, F, Esc, double-click to follow, coin shop): the hint bar fades after a few seconds.
34. ~~DONE run 37~~ [office life] When a robot gets a question for you, robots on break nearby glance toward it for a moment.
35. ~~DONE run 41~~ [tycoon] Shop item #2: upgrade the pantry coffee machine (fancier mug + steam on coffee breaks), 60 🪙.
36. ~~DONE run 38~~ [polish] Pod signs: very long times read "idle 1d" instead of "idle 22h"+.

_Added run 39 after playing the app:_
37. ~~DONE run 39~~ [bug] Robots pile onto the same tile: a visitor landing on its friend, and workers that finish together all reporting from one spot.
38. ~~DONE run 40~~ [clarity] The tray shows "✓" for a finished session, but not which one; hovering a ✓ tray robot should say what it finished.
39. ~~DONE run 42~~ [office life] At night (after 19:30) the last idle robots switch off desk lamps / monitors as they head to charge.
40. ~~DONE run 44~~ [tycoon] Coin milestones: the first 100 / 500 coins earn a small framed "Employee of the month" plaque on the wall (real earnings only).
41. ~~ALREADY HANDLED (checked run 45: bubbles wrap to 3 lines with "…", server sends only the first sentence)~~ [polish] Workers' report speech bubbles are long; wrap "Done: …" to two lines max with an ellipsis.

_Added run 43:_
42. ~~DONE run 43~~ [clarity] A turn started by a slash command shows only "/loop" in "You last asked" and the history, not which loop or what it was told to do.

_Added run 45 after playing the app:_
43. ~~DONE run 45~~ [clarity] "On the floor" lists teams alphabetically, so a team that needs you can sit below idle ones; long-quiet teams look as loud as busy ones.
44. ~~DONE run 47~~ [office life] Sub-agents spawned together walk out of the lift in a short single-file line instead of all at once.
45. ~~DONE run 48 (as "Cinema setup")~~ [tycoon] Shop item: "Big screen" for the game room TV (bigger screen, robots watching it cheer more), 80 🪙.
46. [polish] Optional soft typing ticks while robots type (off by default, toggle next to 🔔).
47. ~~DONE run 46~~ [clarity] Hovering a pod sign that says "waits 3m" shows the question being asked (it's only on the robot/tray today).

_Added run 49:_
48. ~~DONE run 49~~ [clarity] With Robot Office in a background tab, only the title's "(1)" says someone needs you; the tab icon never changes.

_Added run 50 (played the app; 3 ideas were left):_
49. ~~DONE run 50~~ [office life] Lunch hour: 12:00–13:30 your clock, breaks drift to the pantry.
50. ~~ALREADY HANDLED (found run 52: `sayBye` waves 👋 and a nearby idle robot waves back)~~ [office life] Going home: a robot whose session ended waves 👋 to teammates still at their desks before taking the lift.
51. ~~DONE run 51~~ [clarity] Hovering an empty desk that a robot just left shows "Atom-62 worked here · last: Edit server.js · 5m ago".
52. ~~DONE run 52~~ [tycoon] Shop shows "earned today" next to the lifetime total, so you see what today's real work paid.
53. ~~DONE run 53 (off-screen half; the fade already existed)~~ [polish] Speech bubbles from robots far off-screen are skipped, and bubbles fade instead of popping out.

## Runs

### Run 1 — bug: robots stayed in the office after their session ended
- **Changed:** `server.js` marks a session ended when its claude process goes away (5 s grace, for a session file being rewritten) or, if no process was ever seen, when the transcript's last record is Claude Code's exit record (`cost-state`). Ended sessions leave the snapshot; a new prompt (resume) brings them back. Before this, an exited session stayed as an idle robot for up to 30 min.
- **Checked:** new `test/session-exit.test.js` (running stays, exited hidden, process exit removes robot, resume returns) passes, and fails on the old code. Restarted the app (server change needed it): the exited "Steam top and trending games" session is gone; both running sessions still shown. Screenshot looked right, 60 fps.
- **Kept.**
- **Next 3:** #2 per-session `live` flag (bug), #3 pod sign time (clarity), #1 going home (office life).

### Run 2 — clarity: status tags were cut off at the edge of the map
- **Changed:** `public/main.js` clamps each robot's status tag / speech bubble inside the map view (4 px margin), so a robot at the leftmost desk shows its whole "›_ Bash · …" tag instead of half of it. Only the box moves; the robot stays put.
- **Checked:** `npm test` passes (1/1). Screenshot of the running app before (tag started off-screen) and after (tag fully visible with its icon); other tags and pod signs unchanged, no errors. Browser-only change, no restart.
- **Kept.**
- **Skipped #2 for now:** the wrong `live` flag isn't used anywhere in the page, so it can't show you a wrong state; moved down to #11.
- **Next 3:** #3 pod sign time (clarity), #1 going home (office life), #6 coins (tycoon).

### Run 3 — clarity: pod signs show how long each session has been busy, idle or waiting
- **Changed:** `public/main.js` adds a coloured time to each pod nameplate: green `busy 13m` (since your last prompt), grey `idle 29h` (since the last turn ended), amber `waits 2m` (since it started waiting; just `waits` after a page reload, since that start time isn't known). The session name shrinks to make room. All times come from the real transcript; nothing shown if unknown. Choices I made: wording busy/idle/waits, colours match the tray badges, minutes under an hour then hours.
- **Checked:** `npm test` passes (1/1). Screenshots: live (`busy <1m` on this session, `idle 29h` on FuelUp, which really ended its last turn on Dec 17) and demo (several pods, signs fit, no overlap). No errors. Browser-only change.
- **Note:** the app had been stopped between runs, so I started it again (no other copy was running).
- **Kept.**
- **Next 3:** #0 level-ups (your request, next run), #1 going home (office life), #10 hover tooltip (clarity).

### Run 4 — your request: session levels 1–10 with level-up shows and gear
- **Changed:** new `public/levels.js` (shared by server and page). XP = 2 per minute of *active* work + ½ per step + 2 per file changed + 5 per worker started. Active time is the gaps between transcript records, each capped at 60 s; the gap before a prompt of yours (idle) counts 0, so a long but idle session stays level 1. Thresholds 0/20/50/100/170/260/380/530/720/1000. `server.js` counts XP while reading, and for transcripts over 16 MB (only tail-read for the office) it counts the skipped start in the background; the level is held back until that's done, so it never shows low and then "levels up" falsely. The page: level chip in the side panel (hover: XP to next), gear drawn on robots per level (bronze pip, silver bars, gold star, gold belt, red cape, gold shoulder pads, sparkles, ground aura, halo + rainbow antenna at 10), a level-up jump + spark burst + "LEVEL UP! Lv N" text + a line from the robot, and at level 10 rotating light rays and four waves of rainbow confetti. Level-ups only fire when the real level goes up while you watch — never on page load or restart. Workers share their session's level.
- **Choices I made:** XP weights, thresholds, gear order and colours. Checked against your real transcripts: the 10.6 h FuelUp loop session → 10, big working sessions → 6–8, short ones → 1–3. Sub-agent work counts as +5 per worker started, not their individual steps (workers vanish 2 min after finishing, which would make levels drop).
- **Checked:** `npm test` 5/5 (new `test/levels.test.js`: idle earns nothing, waits capped, long idle session stays 1, levels cap at 10, server reports level and counts the skipped start of an 18 MB transcript — this test caught a real bug in the background count). Restarted the app (server change). Live: this session Lv 7, FuelUp Lv 8. Screenshots: gear for levels 1–10 side by side, a level 5 level-up, the level-10 show (rays + confetti), halo in place. 59.7 fps at DPR 2, no errors.
- **Kept.**
- **Next 3:** #1 going home (office life), #6 coins (tycoon), #10 hover tooltip (clarity).

### Run 5 — your request: real emotions while working (and a sub-agent check)
- **Changed:** `server.js` turns real tool results into feelings: first failure → `oops`, 3rd/7th/… failure in a row → `stuck`, success after 2+ failures → `eureka`, success after 1 → `relief`, your "no" → `sad`, an interrupt → `startled`; snapshot has `mood {stuck, streak, turnFails}` for sessions and sub-agent workers. `robots.js`: new faces (frown, worried, sad), poses (scratching head, arms up), sweat drop, rain cloud, tear, a jump that lifts the whole robot, and lines to say. While stuck at the desk the robot types with a worried face and scratches its head every few seconds. When a turn ends after 3+ failures it says "phew" and wipes its brow instead of the normal cheer; otherwise a small cheer jump. Demo mode gets some random ups and downs so it can be seen there.
- **Sub-agents:** already shown as hard-hat worker robots that get handed work, report back and chat. Checked live with a real sub-agent: it appeared in this session, worked 2 steps and reported done. It finished in ~5 s, so it was gone before reaching a seat (idea #13).
- **Checked:** `npm test` 6/6 (new `test/moods.test.js`: oops → stuck → eureka → sad from real-looking results). Restarted the app (server change). Live, end to end: ran three failing commands and one working one in this session; the live office showed `oops`, `stuck`, `eureka` on this session's robot at the right moments. Rendered all faces large; fixed a ball-wheeled robot leaving its ball behind when jumping. Demo: emotions fire, 60 fps, no errors.
- **Kept.**
- **Next 3:** #12 name stability (bug), #1 going home (office life), #13 worker hand-off walk (office life).

### Run 6 — your request: the robot body evolves with its level (+ a test preview you asked for)
- **Changed:** `robots.js` `evoOf()` picks the body from the session's level: 1–2 Rookie (box head, legs, single antenna, bolts), 3–4 Standard (the robot's own model), 5–6 Pro (+ glowing chest core), 7–8 Elite (+ ear fins, jet boots with thruster flames), 9 Hover (hover jet), 10 Ascended (no legs, floats 7 px up on an anti-gravity glow, dome head, visor, cyan energy core, sparkle trail instead of dust). Gear from run 4 (badge, belt, cape, pads, halo) stays on top. The robot's own model is used while the level isn't known yet.
- **Test preview (you asked to see them in the office):** `?lvtest` adds ten robots labelled TEST (Lv 1–10) to that browser tab only. They're idle, never take a pod, and never reach the server. Press **L** to level one up. This is the only fake data, and it's opt-in and labelled; the normal page shows only real sessions.
- **Checked:** `npm test` 6/6. Rendered levels 1–10 front and side; made Elite jet boots apply to every model (ball-wheeled robots kept their ball before). Live office with `?lvtest`: 12 robots, real sessions keep their pods (the first try let test robots take the 2 free pods, fixed), 60 fps, no errors. Pressing L on the level 9 test robot played the level-10 show and it floats as Ascended. Browser-only change, no restart.
- **Kept.**
- **Next 3:** #12 name stability (bug), #1 going home (office life), #13 worker hand-off walk (office life).

### Run 7 — checked idea #12 (robot name changing): not a bug — undone
- **Found:** names are fixed per session (`Atom-62` in the page and the panel). In my screenshots the panel's pixel font (Pixelify Sans, bold) draws 2 and 6 so they look like 8 at 1× pixel density, so "Atom-62" looked like "Atom-88". At 2× (Retina) it reads correctly at every size.
- **Tried:** regular weight for all pixel-font text (canvas tags/signs and HTML). It helps on 1× screens but changes the look everywhere for a problem your Retina screen likely doesn't have, so **undone**. If you use a 1× external monitor and the digits look smeared, say so and I'll apply it.
- **Checked:** rendered digits at 12–24 px in each font at 1× and 2×.
- **Not kept.**
- **Next:** your two new requests: more robot colour variety, and a glowing under-light at level 10.

### Run 8 — your requests: more colour variety, and an eye-catching glow at level 10
- **Changed:** `robots.js` palette. Each robot gets its own colour from its session id instead of sharing the project colour: 8 finishes (white, 2× pastel, graphite, bold, metal, cream, two-tone), its own colour, an accent that matches, sits next to or contrasts with it (6 offsets), and 8 eye colours. With the existing head, antenna, eyes and wheels or legs, that's thousands of combinations. The project colour is still used for pod signs and the panel. Level 10 now stands on a bright pool of light that slowly cycles colour, with two spinning dashed rings, a soft column of light up to the floating robot and rising sparks (level 9 keeps its small blue glow).
- **Checked:** `npm test` 6/6. Rendered 24 robots from the same project: all distinct. Rendered the level-10 robot on light, mid and dark floors: glow clearly visible on all three. Live `?lvtest`: 60 fps, no errors. Browser-only change.
- **Note:** a robot sitting on a couch or behind a desk hides most of the floor glow; the column and rings still show around it.
- **Kept.**
- **Next 3:** #1 going home (office life), #13 worker hand-off walk (office life), #10 hover tooltip (clarity).

### Run 9 — your request: wheeled and floating robots glide instead of walking
- **Changed:** `robots.js` `gait()` checks the robot's current body (`evoOf`): hover and floating robots no longer bob, swing their arms or step while moving; they lean slightly into the move. Ball-wheeled robots keep rolling with only a tiny rumble. Hover jets leave a short exhaust trail; floating robots keep their sparkle trail; legged robots still kick up dust.
- **Checked:** `npm test` 6/6. Live `?lvtest`: sampled motion while moving: hover/float bob 0, arms 0, legs 0; legged and jet-boot robots still walk normally. 60 fps, no errors. Browser-only change.
- **Kept.**
- **Next:** your request: table tennis always played by two robots, inviting an idle robot.

### Run 10 — your request: table tennis always has two players
- **Changed:** `robots.js`. A robot that picks the ping-pong table first makes sure someone will play the other side: it invites the nearest idle robot (preferring ones that like ping pong) with "@Name ping pong? 🏓"; the friend answers and walks over, and the other side is held for them. If nobody is free, the robot skips the table (on its own choice) or says "Nobody to play with…" and leaves (when you sent it there). Both players get the same game length, and when one walks off (called to a desk, or the game ends) the other says "GG!"/"Good game!" and leaves within about 2 s. A player waiting for a partner who never comes gives up after 25 s. `world.js`: the ball only flies when both sides are taken.
- **Checked:** `npm test` 6/6. Live `?lvtest`: sent Cog-18 to the table → invited Beep-77 → both playing with timers 19/19 → ended Beep-77's turn → Cog-18 said "GG!" and left 2.7 s later. Right after page load (others still walking out of the elevator) Cog-18 correctly said "Nobody to play with…" and left. Screenshot shows two robots and the ball in play. No errors.
- **Kept.**
- **Next 3:** #1 going home (office life), #13 worker hand-off walk (office life), #10 hover tooltip (clarity).

### Run 11 — your request: the office grows with the number of sessions and robots
- **Changed:** `world.js` reserves room east of the office for an **Annex Workspace**, hidden until needed. `main.js` checks once a second how many pods the office needs (one per live session, plus one for every 4 more robots on a team; TEST robots don't count). When that's more than the office has, the next stage opens with a "THE OFFICE IS GROWING! +4 pods" burst of confetti, and the camera eases out to show it. Stage 1 is a strip with 4 pods, doors from the Game Room and the Charging Bay, a window and a plant; stage 2 makes it twice as wide with 4 more pods (12 pods / 48 desks in total). New sessions claim the new pods like any other. The wing stays open until the page is reloaded (it doesn't close while robots may be sitting in it). `?annex=1` or `?annex=2` previews it.
- **Also fixed:** with the bigger world, the first animation frame could run before `hud.js` had loaded, which froze the office on its first frame. The frame loop now starts once all scripts have run.
- **Checked:** `npm test` 6/6. Demo mode (9 sessions): stage 1 opened after ~1.5 s, stage 2 a second later; robots took desks in the annex; 60 fps; no errors (checked 3 reloads). `?annex=1` zoomed on the joint: walls, doors and window line up; paths from the old office to annex desks work. The live office (2 sessions) stays at its normal size.
- **Kept.**
- **Next 3:** #1 going home (office life), #13 worker hand-off walk (office life), #10 hover tooltip (clarity).

### Run 12 — bug: `live` was true for every session in a folder with a running Claude (idea #11)
- **Changed:** `server.js`. One `isLive()` rule for both places that need it: a session is live if its own Claude process is running; with older Claude Code (no session files) the folder's newest session only. `/api/state` used a looser per-folder check, so a quiet session next to a running one was reported live, and with newer Claude Code a running session could be reported not live. The page doesn't show `live` yet, so nothing changes on screen. Also marked idea #5 as covered by run 5 (emotions).
- **Checked:** new `test/live-flag.test.js` (a running and a quiet session in the same folder: only the running one is live). It fails on the old code (`aaaa: false`) and passes now; `npm test` 7/7. Restarted the server I run (server change); `/api/state` shows both running sessions live with their pids; the office reloads with both robots, 60 fps.
- **Kept.**
- **Next 3:** #10 hover tooltip (clarity), #4 clickable top-bar counters (clarity), #1 going home (office life).

### Run 13 — clarity: hovering a robot shows its session and what it's doing (idea #10)
- **Changed:** `main.js`. The name plate under a hovered or selected robot already showed "Name · Personality"; it now has a second line with the session name and what the robot is doing right now (the same text as the panel), green when working, amber when it needs you, grey on a break. Long text is shortened, and the plate stays on screen near the edges.
- **Checked:** `npm test` 7/7. Live office at 2× density: hovered Atom-62 shows "Atom-62 · The Perfectionist" over a green "“Pixel-agents-style robot of…” · Heading to desk…". No errors. (My screenshot tool's headless Chrome now starts slower than its 10 s connect wait; raised it to 30 s. Scratch tool only, not in the repo.)
- **Kept.**
- **Next 3:** #4 clickable top-bar counters (clarity), #1 going home (office life), #13 worker hand-off walk (office life).

### Run 14 — clarity: top-bar counters jump to those robots (idea #4)
- **Changed:** `index.html` + `hud.js`. Clicking "working", "need you" or "on break" zooms to the next robot with that status and opens its card; each click steps to the next one and wraps around (stable order, by session). A counter at 0 does nothing. The counters now show a pointer cursor, light up on hover and have a tooltip.
- **Checked:** `npm test` 7/7. Demo mode: refreshed the counter and clicked through in the same instant: 3 working → 3 distinct robots, then back to the first; "on break" jumped to an idle robot; the screenshot shows the selected robot zoomed with its card open. Cursor is a pointer.
- **Found:** a bug from run 11: robots that took a laptop seat before the annex opened keep working there while annex pods sit empty. Added as idea #14.
- **Kept.**
- **Next 3:** #14 laptop robots move into free annex pods (bug), #1 going home (office life), #13 worker hand-off walk (office life).

### Run 15 — bug: robots stayed on laptops while annex pods sat empty (idea #14)
- **Changed:** `robots.js` + `main.js`. `assignDesk` now trades a laptop seat for a real pod desk whenever one is free (own team's pod first, then an empty pod). When the annex opens, robots working from laptops pack up: those still walking to their laptop re-route at once, and those already typing stand up ("Ooh, a real desk!"), walk over and carry on. The laptop is freed for others. Robots only move for a real desk, and the work shown doesn't change.
- **Checked:** `npm test` 7/7. Demo (9 sessions): after the annex opened no working robot was left on a laptop and 4 annex pods were in use. Seated a working robot (Juno-26) at a Game Room laptop by hand and triggered the move: it said "Ooh, a real desk!", walked to its team's pod and sat down 5 s later; the laptop seat was freed right away. No errors.
- **Kept.**
- **Next 3:** #1 going home (office life), #13 worker hand-off walk (office life), #8 labels cropped by the camera fit (polish).

### Run 16 — office life: robots say goodbye when their session ends (idea #1)
- **Found:** going home already worked. When a session ends, its robot stands up, walks to the elevator (~6 s) and rides it away, and its desk is freed (checked in demo: Beep-40, stand → walk → elevator → gone, desk free). It just left in silence.
- **Changed:** `robots.js`. On the way out the robot says a goodbye ("Clocking out. See you!", "Logging off. Bye all! 👋", …) with a 👋, and the nearest colleague on a break (within a few tiles, not busy) turns and waves back ("Bye Cog-18! 👋"). Only for sessions that really ended; sub-agent workers keep their report-and-leave flow.
- **Checked:** `npm test` 7/7. Demo: ended Volt-80's session → it said "Clocking out. See you!" as it stood up; screenshot shows the bubble on its way out. `?lvtest`: put an idle robot next to a leaving one → "Logging off. Bye all! 👋" / "Bye Cog-18! 👋". No errors.
- **Kept.**
- **Next 3:** #13 worker hand-off walk (office life), #8 labels cropped by the camera fit (polish), #6 coins (tycoon). Fewer than 3 open non-tycoon ideas left after these, so the next run should add 5 new ones after playing the app.

### Run 17 — office life: stretch and a drink after a finished turn (idea #9); idea #13 already works
- **Checked first, #13 (quick workers vanish):** not a problem any more. A demo worker that finished 3 s after it appeared walked straight to its lead instead of a desk, said "Done: Found it in 2 files." (lead thanks it), then left via the elevator ~20 s in; the server keeps finished workers 30 s for this. No change.
- **Changed:** `robots.js`. When a turn really finishes, 6 times in 10 the robot, on getting up, stretches for ~1.3 s (arms up) and then heads for a drink instead of a random spot: coffee, water cooler, vending or the bar; after a tough turn (3+ failures) it goes for the oil can first. Sometimes it says "☕ Coffee time." / "I need oil after that one." Panel shows "Stretching after the work". Only after a real finished turn; a new prompt interrupts it as usual.
- **Checked:** `npm test` 7/7. Demo: ended Luma-15's turn → "Another one shipped!" → stretch with arms up for 1.3 s → walked to the water cooler → drinking, then a new demo turn called it back ("On it!"). No errors.
- **Kept.**
- **Ideas left:** #6 coins, #7 spend coins (tycoon), #8 labels cropped (polish). Next run: play the app and add 5 new ideas.
- **Next 3:** #8 labels cropped by the camera fit (polish), #6 coins (tycoon), new ideas from playing the app.

### Run 18 — clarity: robots start where they really are when the page opens (new idea #15)
- **Played the app first** (live + demo) and added 5 new ideas (#15–#19).
- **Changed:** `main.js` + `robots.js`. Robots in the first update after the page opens are placed directly: working/waiting robots sit at their desk, idle ones are already on a break at a free spot (with a shorter remaining time; never ping pong alone). Robots for sessions that start later still arrive by elevator; finished workers still walk in to report.
- **Checked:** `npm test` 7/7. Live, 2 s after load: Atom-62 seated and working, Gizmo-19 seated with "?" (waiting for input), both fully visible; before, both read "Heading to desk…" for ~10 s. Demo, 2 s after load: working robots seated, idle ones drinking/lounging/charging; robots whose turn started after load walk in normally. No errors.
- **Kept.**
- **Next 3:** #17 readable signs when zoomed out (clarity), #18 lead hands a worker its task (office life), #16 black bands at Fit (polish).

### Run 19 — clarity: signs stay readable when zoomed out (idea #17)
- **Changed:** `main.js`. Minimum text sizes raised: room names and pod signs 10 → 12 px, status tags 10 → 11 px. Pod names may use the full gap between pods before being cut, so more of the session name shows. Room names never run into each other: one that would be wider than its room shrinks to fit (min 8 px).
- **Checked:** `npm test` 7/7. Demo with the annex open at 1× density: before/after crops at Fit: signs bigger and longer ("Tune training data loa…" vs earlier cut). Zoomed fully out: at first "LIBRARY LOUNGE" and "MEETING ROOM" ran together → added fit-to-room → 2× crop shows Pantry / Library Lounge / Meeting Room / Charging Bay clearly separated. One slip on the way (an inline comment swallowed the rest of a line and stopped drawing) was caught by the screenshot check and fixed before committing.
- **Kept.**
- **Next 3:** #18 lead hands a worker its task (office life), #16 black bands at Fit (polish), #19 night mode (office life).

### Run 20 — office life: quieter breaks at night (idea #19); idea #18 already works
- **Checked first, #18 (lead hands a worker its task):** already built: when Claude starts a sub-agent, the server sends a `delegate` event with the real task description, the lead says "@Worker <task>" and the worker acknowledges. No change.
- **Changed:** `robots.js`. Late at night by your clock (19:30–05:00, when the office already dims and the windows show stars), robots on a break pick quieter things: charging docks and nap spots ×4, lounge and reading ×1.6, dance floor / arcade / ping pong / foosball / darts ×0.4. Daytime is unchanged. Only idle robots' breaks change; work is untouched.
- **Checked:** `npm test` 7/7. Sampled 4000 break choices for one robot: day → quiet 621 / games 408; forced night → quiet 1410 / games 129. Night screenshot (it really is night here): a robot recharging in the Charging Bay, office looks fine, no errors.
- **Kept.**
- **Ideas left:** #6 coins, #7 spend coins (tycoon), #8 labels cropped, #16 black bands at Fit (polish). Next run: play the app and add 5 new ideas.
- **Next 3:** #16 black bands at Fit (polish), #6 coins (tycoon), new ideas from playing.

### Run 21 — clarity: status tags no longer overlap (new idea #20)
- **Played the app first:** 60 s of demo with checks every 0.5 s: 60 fps, ≤52 particles, no robot walking >25 s, none frozen mid-walk, no two robots on one spot, no errors. Screenshot showed overlapping status tags → added 5 new ideas (#20–#24).
- **Changed:** `main.js`. Status tags are laid out first, then drawn: placed from the bottom of the screen up in a fixed order, and a tag that would overlap one already placed moves just above it (up to 4 steps). Stable each frame, so no jitter.
- **Checked:** `npm test` 7/7. Demo screenshot: the neighbouring "Edit · App.tsx" / "Write · schema…" tags now stack cleanly instead of covering each other; 60 fps, no errors.
- **Kept.**
- **Next 3:** #22 follow a robot with the camera (clarity), #24 long-idle robots doze (office life), #16 black bands at Fit (polish).

### Run 22 — clarity: stronger nudge after 2 min of waiting (idea #23)
- **Changed:** `hud.js`, `index.html`. Once a robot has waited for you for more than 2 minutes (`LONG_WAIT_MS`, my choice), its badge in the office pulses faster with a bigger red halo and shows how long it has waited ("3M") underneath. Its top-bar icon gets a red border and a faster red glow, and the tooltip adds "· waiting 3m". Under 2 minutes nothing changes.
- **Checked:** `npm test` 7/7. Demo, zoomed out at 2× density, one waiting robot's wait start moved back 3 min: crops show the red halo + "3M" timer over Kilo-25 and the red-bordered first icon in the top bar; tooltip read "Servo-17 needs your OK · waiting 3m" in an earlier pass. No errors.
- **Kept.**
- **Next 3:** #24 long-idle robots doze (office life), #22 follow a robot with the camera (clarity), #16 black bands at Fit (polish).

### Run 23 — office life: long-idle robots wind down and doze (idea #24)
- **Changed:** `robots.js`. New `longIdle` getter: a lead robot whose session has had no real turn for over 1 hour (my choice), using the same "last finished" time as the hud. Its breaks then go to charging docks and nap spots (×12) or the lounge (×3, always the napping pose), everything else ×0.1, never a random wander; dozing lasts 3× longer so it stays put. As soon as the session works again, status is no longer idle and it goes back to its desk as before. Based only on real session timestamps.
- **Checked:** `npm test` 7/7. Live app: Gizmo-19 (your session, idle 21 h) is `longIdle`; 3000 sampled break choices → 2940 dozing spots, vs 914 when the same robot is treated as just finished. Live screenshot: Gizmo-19 dozing on the meeting-room couch with a "z", office fine, no errors.
- **Kept.**
- **Ideas left:** #6 coins, #7 spend coins (tycoon), #8 labels cropped, #16 black bands at Fit (polish), #21 teammates cheer a eureka (office life), #22 follow a robot (clarity).
- **Next 3:** #22 follow a robot with the camera (clarity), #16 black bands at Fit (polish), #21 teammates cheer (office life).

### Run 24 — clarity: double-click a robot to follow it (idea #22)
- **Changed:** `main.js`. Double-clicking a robot selects it, zooms in and keeps it centred every frame as it walks. A small "🎥 Following <name> · Esc to stop" chip shows at the top. Dragging the map, pressing F (fit) or Esc stops following (the first Esc only stops following; a second one deselects as before). Mouse-wheel zoom still works while following. Following ends by itself when the robot leaves. Double-clicking empty floor still resets the view.
- **Checked:** `npm test` 7/7. Demo: double-clicked a walking robot (Beep-40) via a real dblclick event → following on; distance from screen centre sampled every 0.5 s: 53 → 25 → 24 → 28 px while walking, then it sat at a top-row desk where the camera stops at the wall (174 px, expected). Esc stopped following. Screenshot shows the chip and the robot in view, no errors.
- **Kept.**
- **Next 3:** #21 teammates cheer a eureka (office life), #16 black bands at Fit (polish), #6 coins (tycoon).

### Run 25 — office life: coworkers cheer a real fix (idea #21)
- **Changed:** `robots.js`, new `cheerOn()` called from `feel()` on a eureka. A eureka is real: the server sends it only when a step succeeds after 2+ failures in a row. Up to 3 reactors, teammates first, then robots within 100 px: each turns toward the robot (if standing), hops in the existing 'cheer' pose with 👏/🎉/🙌, staggered 0.9–2 s; the first one also says a short line ("Nice one, <name>!", "Way to go!"…) unless already talking. Sleeping, chatting or already-emoting robots are skipped.
- **Checked:** `npm test` 7/7. Demo: fed one robot a eureka through `handleEvent` (same path as the real event). Its two neighbours (24 px, 35 px) each got a 🎉, and the nearest said "Way to go!" to it; screenshot shows "Aha! That was it." + "Way to go!" + 🎉. No errors. First pass also showed cheers far away; those were turn-finish cheers already in the game (line 211), not this change.
- **Kept.**
- **Ideas left:** #6 coins, #7 spend coins (tycoon), #8 labels cropped, #16 black bands at Fit (polish). Fewer than 3 non-tycoon ideas → next run plays the app and adds 5 ideas.
- **Next 3:** #16 black bands at Fit (polish), #6 coins (tycoon), new ideas from playing.

### Run 26 — tycoon: coins for finished real turns (idea #6)
- **Changed:** `hud.js`, `index.html`. When a session's robot finishes a turn (working/waiting → idle, the same moment it gets the ✓), the office earns 5 coins + 1 per real tool step in that turn (max +15, so 5–20). Picked by me, easy to tune. A gold "+13 🪙" floats up from the robot and a new gold counter in the top bar bumps. Saved in this browser under its own key `ro-coins`, so no existing data changes. Each turn pays once, even with two tabs open (remembered per session by turn start). Test-preview robots earn nothing, and demo coins are pretend and never saved. Limits: turns that finish while the page is closed aren't paid, and a turn already running when the page opened pays only the base 5.
- **Checked:** `npm test` 7/7. Demo: two turns finished → "+5 🪙" (already running at load) and "+13 🪙" (8 steps); counter 18; `localStorage['ro-coins']` stayed empty. Top-bar crop shows the gold "18 🪙" counter. Live page loads with counter 0, 2 robots, no errors.
- **Kept.**
- **Next 3:** #7 spend coins on decor (tycoon), #16 black bands at Fit (polish), new ideas from playing (only 3 left).

### Run 27 — bug: turns started by slash commands (new idea #25)
- **Played the app first:** 90 s demo check for working robots not seated >20 s, duplicate names, robots lingering after their session ended → none, no errors.
- **Found:** this session's pod sign said "busy 21h". `isRealPrompt` skips every message starting with `<command-`, so a turn started by `/loop` (or any skill/custom command) never reset `turnStartTs`. Effects: wrong busy/idle times on pod signs and in the recap, the "this turn" steps list stretched back to an old prompt, failing-streak moods didn't reset, and run 26's coins (one payment per turn start) would pay command-started turns only once.
- **Changed:** `server.js`. A `<command-…>` message is remembered and starts the turn only when Claude actually answers it (the next assistant record). A `<local-command-stdout>` reply means a local command like /model or /clear, so it is dropped. Turn-start code moved into `startTurn()`, unchanged; the remembered command is also cleared by a normal prompt. XP counting is untouched. New test `test/command-turn.test.js`: /loop answered → new turn; /model → no turn.
- **Checked:** new test fails on the old code (turn start 30 min back) and passes on the new; `npm test` 8/8. Restarted my server (task bsrkg5hgt, old one stopped). Live `/api/state`: this session's turn starts at 10:58, when this run began; pod signs read "busy 4m" / "idle 4m" (the other session really was used at 10:53–10:57, confirmed in its transcript). Screenshot fine, no errors.
- **Kept.**
- **Next 3:** #7 spend coins on decor (tycoon), #16 black bands at Fit (polish), #8 labels cropped (polish). Then play the app for new ideas.

### Run 28 — tycoon: spend coins on wall posters (idea #7)
- **Changed:** `world.js`, `hud.js`, `index.html`. Clicking the gold coin counter opens a small "Office shop". One item for now: a wall poster for 30 🪙 (about 2–3 finished turns), which hangs in the next of 6 fixed wall slots I picked by eye so they never cover anything: billiard wall ×2, charging bay ×2, meeting room, library lounge. Posters only, because plants make their tile solid and could block a walkway. Five poster designs, two of them new. On purchase: coins drop, sparkles at the poster, and the camera glides over to show it. Bought posters are saved with the coins (`ro-coins.decor`, same key, nothing else touched) and stay in sync across tabs. Demo purchases are pretend and not saved, as the shop says. The button greys out when you can't afford it ("Earn N more 🪙…") or the walls are full.
- **Checked:** `npm test` 8/8. Previewed all 6 slots filled at 2× density: none overlap furniture or other wall decor. Demo: wallet 75 → bought 2 → 15 coins, posters 0 & 1 on the billiard wall, camera panned there, button disabled with the right note, nothing saved. Live: shop opens ("0/6 hung · Earn 30 more"); I bought nothing with your coins. No errors.
- **Kept.**
- **Ideas left:** #8 labels cropped, #16 black bands at Fit (both polish). Fewer than 3 → next run plays the app and adds 5 ideas.
- **Next 3:** new ideas from playing (bug/clarity first, since this run was tycoon), #16, #8.

### Run 29 — clarity: speech bubbles no longer cover each other (new idea #26)
- **Played the app first:** demo measurement (bubble rectangles sampled every 0.25 s for 45 s): two or more bubbles overlapped in 26 of 180 samples (14%), mostly a lead and its worker at neighbouring desks. Added 5 new ideas (#26–#30).
- **Changed:** `main.js`. Same approach as run 21's status tags: bubble boxes are laid out first, placed bottom-up in a stable order, and a bubble that would cover one already placed moves just above it (up to 5 steps). A moved bubble gets a thin line in its border colour back down to the speaker. Typewriter text, pop-in and colours are unchanged.
- **Checked:** `npm test` 8/8. Same 45 s measurement, but on the boxes the game actually draws: 0 of 174 samples overlapping (up to 6 bubbles on screen at once), 60 fps, no errors. Screenshot: "@Volt-96 Profile the slow endpoint" stacked cleanly above "Done - wrote it up, too." Note: the Mac was very slow this run (macOS duetexpertd and storage-management services busy for over a day, load ~5), so headless Chrome took minutes to start; nothing to do with Robot Office.
- **Kept.**
- **Next 3:** #29 full name on pod-sign hover (clarity), #28 waking up after a long idle (office life), #27 coins per session (tycoon).

### Run 30 — clarity: hover a pod sign for the full session name (idea #29)
- **Changed:** `main.js`. Each pod sign's box is recorded as it's drawn; when the mouse is over one (and not over a robot), a blue tooltip above it shows the full session name (wrapped up to 3 lines) and, in the status colour, project · busy/idle/waits time · team size ("3 robots" when workers are there).
- **Checked:** `npm test` 8/8. Live, at 2× density, hovering the first pod: the sign reads "Pixel-agents-style robot offi…" and the tooltip shows "Pixel-agents-style robot office" / "~ (home) · busy <1m" in green. No errors. (Run started on the user's "try again" after the previous attempt stalled while finding the end of the overlay function; nothing had been changed yet then.)
- **Kept.**
- **Next 3:** #28 waking up after a long idle (office life), #27 coins per session (tycoon), #16 black bands at Fit (polish).

### Run 31 — office life: dozing robots wake up for a new turn (idea #28)
- **Changed:** `robots.js` `setSession`. If a lead robot was `longIdle` (no real turn for over an hour, run 23) right before its session starts working again, it now stretches its arms up (1.4 s, existing pose), gives a little jolt, and says a sleepy line ("*yawn* …oh! We're on!", "Five more minutes… okay, I'm up!", "Good morning, office! ☕" before 11:00) as it heads to its desk. Recently active robots just get the existing "!". It doesn't delay sitting down, and it only fires on a real idle→working change.
- **Checked:** `npm test` 8/8. Demo: one idle robot made to look idle for 2 h, another finished 1 min earlier; both switched to working through `setSession` (the real update path). Moxie-27 (dozy) stretched and said "Huh? Oh — back to work!"; Bolt-13 (fresh) did neither. Screenshot shows the line; no errors.
- **Kept.** Dropped the coffee detour from the idea: it would delay a working robot reaching its desk and look like the wrong state.
- **Next 3:** #27 coins per session (tycoon), #16 black bands at Fit (polish), #30 desk plants in the shop (tycoon). Then play the app for bug/clarity ideas.

### Run 32 — tycoon: each session's card shows the coins it earned (idea #27)
- **Changed:** `hud.js`, `main.js`, `index.html`. Each payout is now also added to a per-session tally (`ro-coins.earned`, same save, pruned together with the per-session paid marker). In the side panel, a lead's card shows a small gold "🪙 45" after its session name once it has earned anything, so you can see which work pays. Worker rows show none (their lead's turn pays). Guarded so the panel never depends on `hud.js` having loaded first (the run 11 lesson).
- **Checked:** `npm test` 8/8. Demo: two turns finished → Juno-26 "🪙 5", Moxie-27 "🪙 5", total 10 = sum. Panel crop with every lead given 12: chip sits after the session name in gold, workers have none. Live page: loads, no errors (the headless browser has its own empty coin save).
- **Kept.**
- **Next 3:** play the app for bug/clarity ideas (runs 31–32 were office life + tycoon, so run 33 must be bug or clarity), #30 desk plants (tycoon), #16 black bands at Fit (polish).

### Run 33 — clarity: show the real step while a robot walks to its desk (new idea #31)
- **Played the app first:** 2 min demo with wider checks (idle robots stuck at desks >12 s, orphan workers >40 s, desk owned by someone else, working without a desk, done workers not reporting >20 s) → none, no errors. Live: the 2 running Claude processes match the 2 robots exactly (both live, no leftovers). No bug found, so I went for clarity.
- **Changed:** `main.js` `doingText`. A working robot (lead or worker) that hasn't reached its seat yet now shows its session's real current step with a walking icon, e.g. "🚶 Edit — App.tsx", in the side-panel card, hover plate, inspector and banner. "Heading to desk…" / laptop text only shows when no step is known yet. Every turn starts with this walk, so the "on what" was hidden for the first few seconds of each turn.
- **Checked:** `npm test` 8/8. Demo, first 3 s after load: 2 walking working robots → "🚶 WebFetch — docs.python.org", "🚶 Edit — App.tsx"; none still showing "Heading to desk…"; panel crop shows both. No errors.
- **Kept.**
- **Next 3:** #30 desk plants (tycoon), #16 black bands at Fit (polish), #8 labels cropped (polish). Only 3 left → next run plays the app and adds 5 ideas.

### Run 34 — polish: a grass lot instead of black bands (idea #16)
- **Changed:** `main.js`. The screen around the building used to be cleared to flat near-black, which showed as empty bands above and below the office at Fit once the annex widened it. It's now a dim pixel-grass lot (32 px repeating tile with sparse tufts) that pans and zooms with the office, one grass pixel per art pixel and no smoothing. Darker blue-green at night (same `skyColors()` clock as the windows). The building casts a soft offset shadow onto it. Colours are kept very dark so the office stays the focus (my choice).
- **Checked:** `npm test` 8/8. Demo with the annex open (`?annex=2`) at Fit (s=1.67): bands are now dark grass with the building's shadow along the bottom edge; office, labels and panels unchanged; 60 fps; no errors.
- **Kept.**
- **Ideas left:** #8 labels cropped (polish), #30 desk plants (tycoon). Fewer than 3 → next run plays the app and adds 5 ideas (bug/clarity first).

### Run 35 — clarity: see a robot's team at a glance (new idea #32)
- **Played the app first:** live office (2 sessions) matches reality: this session at its desk, Gizmo-19 napping, labels visible, no errors. Added 5 new ideas (#32–#36).
- **Changed:** `main.js`. When you hover or select a robot, every member of its team (the session's lead + its sub-agent workers) gets a small diamond in the team colour beside its head, gently bobbing; the hovered/selected one has a white centre. Only shown when the team has 2+ robots. First tried a dashed ring at the feet plus dotted links on the floor, but seated robots cover their own feet, so neither was visible; moved it to the overlay layer instead.
- **Checked:** `npm test` 8/8. Demo at 2× density, lead Luma-15 selected with worker Gear-69 at a desk: both carry the red team diamond (lead with white centre); no errors.
- **Kept.**
- **Next 3:** #33 "?" help card (clarity), #34 glance at a robot with a question (office life), #36 "idle 1d" signs (polish).

### Run 36 — clarity: "?" shows every control (idea #33)
- **Changed:** `index.html` + `hud.js`. Pressing **?** toggles a CONTROLS card (same blue window style) listing every control that actually exists: N, 1–9, R, click robot, double-click to follow, click map to send an idle robot, drag/wheel, F, Esc, and the 🪙 coin shop. The bottom hint bar (which fades after 10 s) now ends with "? all controls". Esc closes the card first without also deselecting or unfollowing (capture-phase listener). The card sits just above the hint bar (my layout choice) and is ignored while typing in a text box.
- **Checked:** `npm test` 8/8. Demo with real key events: ? opens, Esc closes and keeps the selected robot, a second Esc deselects as before, ? reopens. Screenshot: card clear of the hint bar and the office; no errors. (A first check sent keys straight to `window`, which skips the capture phase and wrongly showed a deselect; real keypresses come from the page body.)
- **Kept.**
- **Next 3:** #34 glance at a robot with a question (office life), #36 "idle 1d" signs (polish), #35 coffee machine upgrade (tycoon).

### Run 37 — office life: robots on break glance at one that needs you (idea #34)
- **Changed:** `robots.js` `glanceAt(r, t)`, called from `setSession` when a robot's real status turns `waiting` (a question or permission for you). Up to 3 robots on break within ~7 tiles (not working, not sleeping, not chatting, not walking) turn to face it one after another with a 👀. Half the time the nearest one says a line ("Luma-15 needs the boss.", "Someone ping the human!"…). After 2.2 s each turns back, but only if it's still doing the same activity. Distance, timing and lines are my choices.
- **Checked:** `npm test` 8/8. 90 s demo: glanceAt fired for 3 real waiting transitions, no errors; a matched case had Beep-40, having a drink, turn right toward Luma-15 91 px away (correct direction). Zoomed screenshot shows the 👀 rising over the robot on break.
- **Kept.**
- **Next 3:** #36 "idle 1d" signs (polish), #35 coffee machine upgrade (tycoon), #30 desk plants (tycoon). After this: 4 ideas left (#8, #30, #35, #36).

### Run 38 — polish: readable long times on signs (idea #36)
- **Changed:** `main.js` `dur` (pod signs "busy/idle/waits", the red long-wait timer, tray tooltips) now gives `<1m · 42m · 1h25m · 14h · 3d`: minutes are kept under 10 h, so a long turn's sign changes more often than once an hour, and anything ≥24 h shows days. `ago` (panel "since" text) gains "Nd ago" after 24 h. Format is my choice.
- **Checked:** `npm test` 8/8. Printed samples: 59m→59m, 85m→1h25m, 125m→2h05m, 599m→9h59m, 600m→10h, 1440m→1d, 4500m→3d. Live office: signs render "busy <1m" and "idle 23h" (Gizmo-19, about to roll over to 1d); screenshot fine; no errors.
- **Kept.**
- **Next 3:** #35 coffee machine upgrade (tycoon), #30 desk plants (tycoon), #8 labels cropped (polish). Only 3 left → next run plays the app and adds 5 ideas, bug/clarity first (the last two runs were office life + polish).

### Run 39 — bug: robots no longer pile onto one tile (new idea #37)
- **Found by playing:** 2-min demo hunt (stuck walking, waiting robots not seated, duplicates, off-map, stacked robots) → one stacked pair: Beep-40 "visiting" Juno-26 landed on Juno's own tile at the sink. A second run caught 6 pairs of finished workers stacked while reporting back to the same lead at the same time.
- **Cause:** `visit` only skipped tiles with an occupied furniture spot, and `goReport` always took the first walkable tile below the lead, so every worker picked the same tile.
- **Changed:** `robots.js` new `tilesBeside(o, offs)`: walkable tiles around a robot that no other robot is standing on or walking to. Used by `visit` (plus the old spot check) and `goReport` (4 more offsets; if all are taken it falls back to the old first-walkable tile so a worker always reports).
- **Checked:** `npm test` 8/8. Demo 3 min: 21 report-backs, 0 stacked robots (before: 6 pairs in 2 min); visit check: visitor landed on a free tile. Zoomed screenshot: two workers reporting from separate tiles beside their lead. No errors.
- **Kept.**
- **Next 3:** #38 what a ✓ robot finished (clarity), #35 coffee machine (tycoon), #39 lights out at night (office life). Added 5 ideas (#37–#41).

### Run 40 — clarity: hover a ✓ in the tray to see what it finished (idea #38)
- **Changed:** `hud.js` `doneTip(recap)`. A finished (✓) robot's tray tooltip now adds, from the server's real recap of that turn: "You asked: …" (your last prompt, first line, ≤90 chars), "Took 4m · 3 files touched", and "It said: …" (first line of Claude's last reply, ≤120 chars). Lines are skipped when the data isn't there. Waiting robots' tooltips are unchanged.
- **Checked:** `npm test` 8/8. Demo: waited for a ✓ tray robot; its tooltip read "Luma-15 finished — your turn / “Dark mode polish” / You asked: Polish dark mode… / Took 1m · 2 files touched / It said: …". Top bar screenshot unchanged; no errors. The tooltip itself is a native browser tooltip, which headless screenshots can't show, so I read its text directly.
- **Kept.**
- **Next 3:** #35 coffee machine (tycoon), #39 lights out at night (office life), #41 shorter report bubbles (polish).

### Run 41 — tycoon: espresso machine upgrade in the shop (idea #35)
- **Changed:** `hud.js`: a second shop row "☕ Espresso machine · pantry upgrade" for 60 🪙 (`ESPRESSO_PRICE`), saved as `w.up.espresso` in the same `ro-coins` wallet (old saves without `up` still load). Buying it spends the coins, sparkles at the machine and pans the camera there; the button then reads "Installed ✓". `world.js`: `upgrades` flag + `espressoBody` sprite: chrome body with a gold top edge, a pressure gauge and two white cups warming on top. Only the top of the machine shows above the counter, so the difference is drawn there. `robots.js`: a robot starting a coffee break at the upgraded machine sometimes says "Ooh, real espresso ☕" / "Double shot, please!". `index.html`: shop buttons stay on one line. Price, colours and lines are my choices.
- **Checked:** `npm test` 8/8. Demo (wallet not saved): 100 → buy → 40 coins, button "Installed ✓" and disabled, second click charges nothing. Zoomed before/after screenshots of the pantry show the plain dark machine vs the chrome one with gold top and cups. Shop at 45 coins: poster buyable, espresso greyed out, buttons on one line. Live page loads with your saved wallet (espresso off), no errors. Your real coins were not touched.
- **Kept.**
- **Next 3:** #39 lights out at night (office life), #41 shorter report bubbles (polish), #40 coin milestone plaque (tycoon).

### Run 42 — office life: lights out in empty rooms at night (idea #39, reshaped)
- **Changed:** `world.js`. After dark (19:30–05:00, same clock as the windows), a room's ceiling lights now follow who's actually in it: full while any robot is inside, easing down over ~0.5 s to a dim night-light once the last one leaves. Empty rooms also get a soft dark-blue shade over their floor (up to 30%), so you can see at a glance which parts of the office are in use. Daytime is unchanged. Rooms too small for ceiling lights (pantry, lounge, meeting) keep their lamps as before. I reshaped the idea from "robots switch off monitors" because monitors already go off when nobody's at a desk; lights following occupancy shows the same thing truthfully. Fade speed and shade strength are my choices.
- **Checked:** `npm test` 8/8. Demo with night forced: room light levels = workspace/game/billiard/charge 1.6 (robots inside), empty annex 0.2; screenshot shows the empty annex clearly dimmer than the busy workspace; no errors. (It's daytime here, so the live office looks the same until 19:30.)
- **Kept.**
- **Next 3:** #41 shorter report bubbles (polish), #40 coin milestone plaque (tycoon), #30 desk plants (tycoon). Next run should be bug/clarity if one turns up (the last two were tycoon + office life).

### Run 43 — clarity: slash-command turns show their arguments (new idea #42)
- **Found by playing:** opened this session's card in the live office; "You last asked" said just "/loop", which doesn't tell you what the session was asked to do.
- **Changed:** `server.js`. When a `<command-…>` record starts a turn, the turn's text is now the command plus its `<command-args>` (whitespace collapsed, first 200 chars), e.g. "/loop tidy up", instead of only the command name. This feeds "You last asked", the history/chat tab, the ✓ tray tooltip and the goal of sessions that start with a command. Commands without arguments read as before. `test/command-turn.test.js` gets one more assertion (`recap.lastPrompt === '/loop tidy up'`); existing assertions untouched.
- **Checked:** `npm test` 8/8 (three times). The new assertion fails on the old server ("/loop") and passes on the new one. Restarted my own server task (needed for a server change: stopped bsrkg5hgt, started bolrr9as9). Live `/api/state`: this session's lastPrompt now starts "/loop Improve Robot Office by ONE small…", the other session's normal prompt is unchanged; the card screenshot shows it wrapped to 3 lines; no errors.
- **Kept.**
- **Next 3:** #41 shorter report bubbles (polish), #40 coin milestone plaque (tycoon), #30 desk plants (tycoon). After this: 4 ideas left (#8, #30, #40, #41).

### Run 44 — tycoon: award certificates for coin milestones (idea #40)
- **Changed:** `hud.js`: `AWARD_AT = [100, 250, 500, 1000]` lifetime coins. Lifetime = coins left + what the shop took (30 per poster, 60 for the espresso machine). That's exact because coins only come from finished turns and only go to the shop, so no new save field and your existing earnings count straight away. When a real turn's pay crosses a milestone, the new certificate appears with sparkles and a 🏆, and the robot that earned it says "🏆 100 coins earned — the office got an award!". The shop gains a row "🏆 Awards 1/4 on the wall · next at 250 earned (110 so far)". `world.js`: `awards` + `AWARD_SLOTS`, a 2×2 grid of small framed certificates (wood frame, cream paper, gold seal) on the open-workspace wall under the air conditioner, between the window and the ROBOT OFFICE sign. Milestones, look and spot are my choices.
- **Checked:** `npm test` 8/8. Demo: wallet 95 + a 15-coin turn → 110, awards 0→1, robot said the award line, shop row correct. Zoomed screenshots with all 4 earned: first version overlapped the baseboard and read like drawers, so I restyled them as certificates and moved them up into the free wall; the final screenshot shows them clear of the AC, window and sign. Live page loads, no errors (headless browser has its own empty storage, so it shows 0 there; yours uses your real earnings).
- **Kept.**
- **Next 3:** #41 shorter report bubbles (polish), #30 desk plants (tycoon), #8 labels cropped (polish). Only 3 left → next run plays the app and adds 5 ideas; it should also be bug/clarity (the last two were clarity + tycoon, so a 3rd office/tycoon/polish run in a row isn't allowed after the next one).

### Run 45 — clarity: teams that need you come first in the panel (new idea #43)
- **Played the app first:** 2-min demo hunt (stuck walking, waiting not seated, finished workers lingering >40 s, desks owned by someone else, workers in another team's pod, bubble length): nothing found, no errors. Idea #41 turned out to be already handled (3-line wrap + first sentence only). Added 5 ideas (#43–#47).
- **Changed:** `main.js` `renderPanel`: project teams are ranked: anyone waiting on you → first, anyone working → next, the rest last; alphabetical within each rank (was alphabetical only). A team whose main robots have all been idle over an hour gets a `quiet` class, dimmed to 62% (full on hover, tooltip "Quiet for over an hour"); CSS in `index.html`. Dim level is my choice.
- **Checked:** `npm test` 8/8. Demo, 64 samples over 45 s with a fresh render each time: order always correct (needs-you → busy → rest). Without forcing a render, 2 of 40 samples lagged a status change by under a second (the panel refreshes every 0.4–1 s), which is expected. Live office: "~ (home)" (busy) now above "FuelUp-worktrees", which is dimmed (idle ~1 day). Before, FuelUp sorted first alphabetically. Screenshot OK, no errors.
- **Kept.**
- **Next 3:** #47 question on pod-sign hover (clarity), #44 sub-agents walk in single file (office life), #45 big screen (tycoon).

### Run 46 — clarity: a waiting pod's sign tooltip shows the question (idea #47)
- **Changed:** `main.js` pod-sign hover tooltip (from run 30). When the pod's session is waiting on you, the tooltip adds the real ask in amber under the name/project/time line: "❓ <first question>" or "❗ <Tool>: <what>" (same text the tray uses), wrapped to 2 lines. Other signs are unchanged.
- **Checked:** `npm test` 8/8. Demo: waited for a waiting pod (Luma-15, question), hovered its sign with a real mousemove: tooltip read "Dark mode polish / ml-pipeline · waits <1m · 2 robots / ❓ Which approach do you prefer for the cache?"; zoomed screenshot fine; no errors.
- **Kept.**
- **Next 3:** #44 sub-agents walk in single file (office life), #45 big screen (tycoon), #46 typing ticks (polish).

### Run 47 — office life: arrivals step out of the lift one at a time (idea #44)
- **Changed:** `robots.js`: a shared `lastSpawnAt`. Each new robot coming through the lift waits until 0.7 s after the previous one (`spawnWait`, max 6 s in the queue), invisible in the lift; the lift stays open for the queue. So a lead that hands out several sub-agents at once sees them walk out in single file instead of popping out stacked. `placeNow` (robots already in the office when the page opens) clears its wait, and `main.js` resets the queue after that first batch so only robots that really use the lift hold slots. Spacing and cap are my choices.
- **Checked:** `npm test` 8/8. First test showed a bug in my first version: the robots placed at page load filled the queue, so a new robot waited ~6 s. Fixed as above. Demo after the fix: 3 sub-agents created in the same instant appeared at 0.04 s, 0.75 s, 1.44 s and were spread along the corridor (screenshot: single file out of the lift). Live page: both robots placed normally (alpha 1, no wait, queue 0), no errors.
- **Kept.**
- **Next 3:** #45 big screen (tycoon), #46 typing ticks (polish), #30 desk plants (tycoon). Next run must be bug/clarity if possible: after this run, two more 3–5 runs in a row isn't allowed (#45 would be the 2nd; fine once).

### Run 48 — tycoon: "Cinema setup" for the game room TV (idea #45, reshaped)
- **Changed:** `hud.js`: shop upgrades are now one `UPGRADES` list (espresso + cinema), so the rows, buying (`buyUpgrade`, `data-buy-up` buttons), `syncDecor` and lifetime earnings (used by the award certificates) all come from it; the espresso machine behaves as before. New "📺 Cinema setup · game room TV" for 80 🪙, saved as `w.up.cinema`. `world.js`: when installed, a soundbar under the TV with lights that blink while it's on, a coloured backlight matching the show, and a 4th show in the rotation (a racing game). `robots.js`: robots sitting down to watch TV sometimes say "Surround sound! 🔊" etc. The TV already fills its wall, so "bigger screen" became soundbar + backlight + new show. Price, colours and lines are my choices.
- **Checked:** `npm test` 8/8. Demo: 200 coins → bought cinema and espresso with the real shop buttons → 60 coins, both "Installed ✓", lifetime still 200 (awards unaffected). Zoomed screenshot during the racing show: soundbar lights and backlight visible, screen fine. Live page loads with your saved wallet (both upgrades off, 2 rows in the shop), no errors; your coins untouched.
- **Kept.**
- **Next 3:** next run must be bug/clarity (runs 47 + 48 were office life + tycoon). Then #46 typing ticks (polish), #30 desk plants (tycoon), #8 labels (polish). Only 3 left → next run plays the app and adds 5 ideas.

### Run 49 — clarity: the tab icon shows who needs you (new idea #48)
- **Played the app first:** live sessions match the 2 running Claude processes. 3-min demo hunt with extra checks (stuck in the lift >10 s, invisible robots, stuck in "idle" state, two robots on one furniture spot, working robots away from their desk >20 s, plus the earlier ones): nothing found, no errors.
- **Changed:** `hud.js` `paintFavicon(waiting, done)`, called where the tab title is set. It redraws the existing pixel robot-head icon with a badge: an orange dot with the count (max 9) when robots need you, a green ✓ dot when a turn finished and nothing waits, the plain head otherwise. Only repaints when that state changes. Colours match the tray badges.
- **Checked:** `npm test` 8/8. Demo, 30 s: icon state followed the title ("✓ Robot Office" → "(1) ✓ Robot Office"). The browser tab isn't in headless screenshots, so I drew the three generated icons large on the page: "2" orange badge, green ✓ badge, plain head; all clear. No errors.
- **Kept.**
- **Next 3:** #46 typing ticks (polish), #30 desk plants (tycoon), #8 labels (polish). Only 3 left → next run plays the app and adds 5 ideas.

### Run 50 — office life: lunch hour (new idea #49)
- **Played the app first** (3 ideas were left): added 5 ideas, #49–#53.
- **Changed:** `robots.js` `isLunch()` (12:00–13:30 your local clock). During lunch, break choices weigh eating ×5, microwave ×3, fridge/vending ×2 and games ×0.6, next to the existing night and sleepy weights. A robot sitting down to eat at lunch sometimes says "Lunch break! 🥪" etc. Hours, weights and lines are my choices. Idle-only: working robots are not affected.
- **Checked:** `npm test` 8/8. 3000 `chooseSpot` draws in demo: pantry 7% → 24% (eating 4% → 19%), games 28% → 13% with lunch forced on. With lunch forced on in demo, 2 robots were at the pantry within 96 s; screenshot shows one eating at the table and one at the microwave. No errors. Live it switches on by itself at noon.
- **Kept.**
- **Next 3:** next run must be bug/clarity (runs 48–50 were tycoon, clarity, office life; 49 broke the streak so polish/tycoon are allowed, but #51 clarity ranks first). #51 desk "worked here" tooltip (clarity), #46 typing ticks (polish), #50 going-home wave (office life).

### Run 51 — clarity: empty desks remember who worked there (idea #51)
- **Changed:** `robots.js` `releaseDesk` records `desk.lastUser` (robot name, colour, worker or not, its task/session name, time) when a robot leaves a pod desk (finished sub-agents, ended sessions; laptops excluded). `main.js`: hovering an empty desk within 30 min shows a small box: "↳ Rivet-67 worked here / “Profile the slow endpoint” / left 8s ago". Only real departures, nothing invented. I dropped the "last: Edit server.js" line from the idea because the last tool is cleared when a robot finishes, so it would usually be blank. 30 min, colours and wording are my choices.
- **Checked:** `npm test` 8/8. Demo: a real departure was recorded (Bolt-72, worker, "Review the diff for bugs"). In demo a new worker takes a freed desk within a second, so for the screenshot I copied a real record onto a desk in an empty pod and hovered it with a real mouse event: box drawn above the desk, readable, no errors. Live page loads with Atom-62 and Gizmo-19, no errors.
- **Kept.**
- **Next 3:** #46 typing ticks (polish), #50 going-home wave (office life), #52 "earned today" (tycoon).

### Run 52 — tycoon: "earned today" in the shop (idea #52)
- **Skipped #50** (going-home wave): it already exists (`sayBye` + a nearby robot on a break waves back), marked ALREADY HANDLED.
- **Changed:** `hud.js` `payTurn` also adds to `wallet.day = {date, coins, turns}` (your local day; resets on the first paid turn of a new day). The shop's first line says "Today: +N 🪙 from M finished turns", or "No finished turns yet today". `index.html`: `.shop-today` style (grey, coins in gold). Only real paid turns count; your saved wallet gains the new `day` field on its next payment and nothing else changes. The count starts now: turns paid before this change aren't in it.
- **Checked:** `npm test` 8/8. Demo: after 2 real paid turns the day record was {coins 10, turns 2}, matching the wallet's total earned (10); screenshot shows "Today: +10 🪙 from 2 finished turns" at the top of the shop. Live: shop opens with "No finished turns yet today", no errors, coins untouched.
- **Kept.**
- **Next 3:** #46 typing ticks (polish), #53 bubbles fade (polish), #30 desk plants (tycoon). 3 left (plus #8) → next run may need to add ideas. Next run must not be tycoon/office/polish three in a row: runs 50 office, 51 clarity, 52 tycoon → polish OK.

### Run 53 — polish: no speech bubbles pinned to the screen edge (idea #53)
- **Found:** bubbles already fade out over their last 0.35 s, so that half of #53 was done. The real problem: when zoomed in, a robot off-screen still drew its speech bubble, clamped to the screen edge next to nobody (visible in run 51's screenshot: "Sho…" and "Sprocket-21 Draft a migration plan" stuck at the left edge).
- **Changed:** `main.js`: speech bubbles are drawn only for robots on screen or just off it (30 px to the sides, 80 px below for tall bubbles). Status labels, edge arrows for robots that need you, and the panel are unchanged, so nothing that needs you gets hidden.
- **Checked:** `npm test`: the first run showed 7/8 because `moods.test.js` ran for 955 s while the Mac slept, so it timed out; that test passed alone (6 s), and a full rerun passed 8/8 in 13 s. The tests cover `server.js` only, which this run didn't touch. Demo zoomed to 3× on the east pods: at the moment of the screenshot 3 robots were speaking, all off-screen, and no speech bubbles were pinned to the edges; no errors. The Mac kept sleeping during this run, which froze longer headless checks (two timed out and I stopped them); I used one short check instead of a longer sample.
- **Kept.**
- **Next 3:** #46 typing ticks (polish), #30 desk plants (tycoon), #8 labels (polish). Only 3 left → next run plays the app and adds 5 ideas. Runs 52 tycoon + 53 polish → next run should be bug/clarity or office life.
