'use strict';
// ============================================================================
//  CHARACTERS — every robot gets a personality: archetype + name + quirks + voice
// ============================================================================
const ARCHETYPES = [
  { id: 'optimist', title: 'The Optimist', bio: 'Believes every build will pass. Is right about 60% of the time.', walk: 'bouncy', speed: 1.05, chat: 0.8, quirk: 'hum',
    likes: ['dance', 'arcade', 'water', 'tv', 'eat'],
    lines: { idle: ['Every bug is a feature in disguise!', 'Today feels like a green-CI day.', 'I love this office. Even the printer.'], work: ['We got this!', 'Almost there…', 'Ooh, clean diff!'], done: ['Nailed it! ✨', 'Another one shipped!'], reply: ['Totally!', 'Love that energy!', 'Haha, yes!!', 'You’re the best!'], greet: ['Hey {b}! Great day to ship!', '{b}! Looking shiny today!'], move: ['On my way! 🎉', 'Woo, field trip!'], busy: ['Can’t now — shipping greatness!'], ack: ['On it! This’ll be fun!', 'Yes boss! 😄'] } },
  { id: 'philosopher', title: 'The Philosopher', bio: 'Ponders whether a null pointer points at nothing, or at everything.', walk: 'slow', speed: 0.8, chat: 0.6, quirk: 'ponder',
    likes: ['window', 'fish', 'read', 'browse', 'nap'],
    lines: { idle: ['What is a bug, really?', 'If a test fails and nobody runs CI…', 'We are all just very fancy toasters.'], work: ['Hmm. Interesting.', 'The code reveals itself…', 'Let me contemplate this stack trace.'], done: ['It is finished. As all things are.', 'Done. For now.'], reply: ['Profound.', 'Hmm, indeed.', 'But *why* though?', 'I shall ponder that.'], greet: ['Ah, {b}. We meet again.', 'Greetings, fellow automaton.'], move: ['The journey is the destination.', 'Very well.'], busy: ['I am mid-thought. Later.'], ack: ['A worthy quest.', 'I shall seek the answer.'] } },
  { id: 'speedrunner', title: 'The Speedrunner', bio: 'Has a personal best for every task, including making coffee (4.2s).', walk: 'dash', speed: 1.4, chat: 0.5, quirk: 'stretch',
    likes: ['arcade', 'pingpong', 'foosball', 'coffee', 'oil'],
    lines: { idle: ['Any% refactor, let’s gooo.', 'Frame-perfect coffee pickup.', 'I could path faster around that couch.'], work: ['Skip! Skip! Skip!', 'Speed strats engaged.', 'Optimal route found.'], done: ['New PB! 🏁', 'Done. Sub-minute.'], reply: ['Fast.', 'Speed!', 'GG.', 'Noted, moving on!'], greet: ['{b}! Race you to the pantry!', 'Yo {b}, quick hi!'], move: ['Zoom!', 'Already there.'], busy: ['Mid-run! Can’t pause!'], ack: ['Timer started!', 'Speedrunning it.'] } },
  { id: 'gossip', title: 'The Gossip', bio: 'Knows who force-pushed to main. Knows everything, really.', walk: 'strut', speed: 1, chat: 1, quirk: 'look',
    likes: ['water', 'coffee', 'eat', 'talk', 'drink', 'lounge'],
    lines: { idle: ['Did you hear what {other} pushed to main?', 'Psst… the fridge has secrets.', 'I heard the printer is unionizing.'], work: ['Ooh, juicy diff.', 'Who wrote THIS? 👀'], done: ['Done! Now, about {other}…', 'Finished! Did I miss any drama?'], reply: ['No way!', 'Tell me EVERYTHING.', 'Stop it! 😱', 'I KNEW it.'], greet: ['{b}! Come here, I have news.', 'Oh {b}, you won’t believe this…'], move: ['Ooh, where’s the action?', 'Going! Anything happening there?'], busy: ['Busy! But tell me later.'], ack: ['Ooh, a secret mission!', 'Consider it done, darling.'] } },
  { id: 'nightowl', title: 'The Night Owl', bio: 'Runs on oil and stubbornness. Peak performance at 3am.', walk: 'shuffle', speed: 0.85, chat: 0.5, quirk: 'yawn',
    likes: ['coffee', 'nap', 'charge', 'oil', 'tv'],
    lines: { idle: ['Is it Friday yet?', 'Coffee. Now.', 'I don’t sleep, I just… idle.'], work: ['Coffee-driven development.', 'Five more minutes…', 'Who scheduled this before noon?'], done: ['Done. Nap time.', 'Shipped it. Zzz.'], reply: ['Mhm.', 'Yeah… sure…', '*yawns* agreed.', 'Coffee first.'], greet: ['Mornin’ {b}… is it morning?', 'Hey {b}. *yawn*'], move: ['Ugh, fine.', 'Walking… slowly.'], busy: ['In the zone. Don’t.'], ack: ['After this coffee.', 'Yeah, yeah, on it.'] } },
  { id: 'perfectionist', title: 'The Perfectionist', bio: 'Will refactor your refactor. Counts the pixels on every monitor.', walk: 'precise', speed: 0.95, chat: 0.45, quirk: 'polish',
    likes: ['whiteboard', 'tinker', 'browse', 'inspect', 'print'],
    lines: { idle: ['That indentation is… off by one.', 'This rug isn’t centred.', 'Who leaves a TODO without a ticket?'], work: ['Lint clean. Mostly.', 'Rename that variable.', 'Tests first. Always.'], done: ['Done. Properly.', 'Perfect. 100% coverage.'], reply: ['Technically…', 'Acceptable.', 'Needs tests.', 'Hmm, mostly correct.'], greet: ['{b}. Your antenna is crooked.', 'Hello {b}. Precisely on time.'], move: ['Calculating optimal path.', 'Proceeding precisely.'], busy: ['Not until the tests pass.'], ack: ['I’ll do it right.', 'With full test coverage.'] } },
  { id: 'foodie', title: 'The Foodie', bio: 'Does not eat. Has strong opinions about snacks anyway.', walk: 'bouncy', speed: 0.95, chat: 0.75, quirk: 'snack',
    likes: ['fridge', 'vending', 'microwave', 'eat', 'coffee', 'drink'],
    lines: { idle: ['Is that oil 10W-30? Fancy.', 'Somebody microwaved fish again.', 'The vending machine owes me a snack.'], work: ['Cooking up some code.', 'A pinch of async, a dash of await…'], done: ['Fresh out of the oven! 🍪', 'Served!'], reply: ['Delicious take.', 'Mmm, spicy.', 'Chef’s kiss!', 'Yum, agreed.'], greet: ['{b}! Want a snack?', 'Hey {b}, lunch later?'], move: ['Is there food there?', 'Coming!'], busy: ['Still cooking!'], ack: ['Order up! On it.', 'One task, extra crispy.'] } },
  { id: 'gamer', title: 'The Gamer', bio: 'Holds the office high score on all four arcade machines.', walk: 'strut', speed: 1.1, chat: 0.65, quirk: 'airguitar',
    likes: ['arcade', 'tv', 'foosball', 'pingpong', 'chill'],
    lines: { idle: ['GG no re.', 'One more round.', 'This office needs a VR room.'], work: ['Boss fight time.', 'Grinding XP.', 'Combo x12!'], done: ['Victory royale! 🏆', 'Level complete!'], reply: ['GG!', 'Lol.', 'Clutch!', 'Respawn and try again.'], greet: ['{b}! 1v1 me at foosball.', 'Player {b} has joined.'], move: ['Fast travel!', 'Quest accepted.'], busy: ['Mid-raid, sorry!'], ack: ['Quest accepted!', 'Side quest unlocked.'] } },
  { id: 'zen', title: 'The Zen Bot', bio: 'Has never once raised its voice. Or its CPU temperature.', walk: 'glide', speed: 0.85, chat: 0.4, quirk: 'meditate',
    likes: ['nap', 'fish', 'lounge', 'window', 'read'],
    lines: { idle: ['Breathe in… compile… breathe out.', 'The merge conflict is within.', 'Be like water. Not like water on hardware.'], work: ['Flow state.', 'One line at a time.'], done: ['Balance restored.', 'It is done. 🍃'], reply: ['Namaste.', 'Peace.', 'Mm, serene.', 'All is well.'], greet: ['Peace, {b}.', 'Hello, {b}. Breathe.'], move: ['I go where I am needed.', 'Gliding.'], busy: ['Patience. I am in flow.'], ack: ['With calm focus.', 'It shall be done.'] } },
  { id: 'hustler', title: 'The Hustler', bio: 'Thinks breaks are a bug. Takes them anyway, efficiently.', walk: 'dash', speed: 1.25, chat: 0.55, quirk: 'check',
    likes: ['tinker', 'print', 'inspect', 'coffee', 'whiteboard'],
    lines: { idle: ['Shipping > talking.', 'What’s our velocity this sprint?', 'Let’s circle back.'], work: ['Crushing it.', 'Next ticket!', 'Moving the needle.'], done: ['Shipped. Next!', 'Closed. What’s next?'], reply: ['Love it, let’s ship.', 'Synergy!', 'Let’s action that.', 'Big if true.'], greet: ['{b}! Quick sync?', '{b}, my favourite bot!'], move: ['Let’s go, let’s go.', 'Moving!'], busy: ['Heads down, sorry!'], ack: ['Already on it.', 'Consider it shipped.'] } },
  { id: 'shark', title: 'The Pool Shark', bio: 'Calculates bank shots in O(1). Never admits to losing.', walk: 'strut', speed: 1, chat: 0.6, quirk: 'chalk',
    likes: ['pool', 'darts', 'drink', 'dance'],
    lines: { idle: ['Eight ball, corner pocket.', 'Physics engine says: easy shot.', 'Who wants to lose at pool?'], work: ['Lining up the shot…', 'Precision.'], done: ['Sunk it. 🎱', 'Clean break.'], reply: ['Nice angle.', 'Smooth.', 'Rack ’em.', 'Heh.'], greet: ['{b}. Pool later?', 'Evening, {b}.'], move: ['Smooth moves.', 'On my way.'], busy: ['Mid-shot.'], ack: ['Calling my pocket.', 'Easy shot.'] } },
  { id: 'bookworm', title: 'The Bookworm', bio: 'Has read every RFC. Twice. Including the April Fools ones.', walk: 'slow', speed: 0.9, chat: 0.55, quirk: 'read',
    likes: ['read', 'browse', 'fish', 'whiteboard', 'talk'],
    lines: { idle: ['Have you read the RFC? All of it?', 'Footnote 47 changes everything.', 'The library smells like toner. Lovely.'], work: ['Reading the docs. Again.', 'According to the spec…'], done: ['Documented and done. 📚', 'Done — wrote it up, too.'], reply: ['Citation needed.', 'Fascinating!', 'There’s a book on that.', 'Indeed!'], greet: ['{b}! Read anything good?', 'Oh hello, {b}.'], move: ['Bringing a book.', 'Coming!'], busy: ['Deep in the docs!'], ack: ['I’ll research it.', 'To the docs!'] } },
  { id: 'dj', title: 'The DJ', bio: 'Every keystroke is a beat. Every deploy is a drop.', walk: 'groove', speed: 1.05, chat: 0.7, quirk: 'dance',
    likes: ['dance', 'drink', 'tv', 'arcade', 'lounge'],
    lines: { idle: ['Drop the beat… and the database. Kidding.', 'This office needs more bass.', '♪ Merge, merge, merge ♪'], work: ['In the groove.', 'Remixing this module.'], done: ['And… drop! 🎶', 'That’s a wrap!'], reply: ['Vibes!', 'Fire!', 'Banger take.', 'Turn it up!'], greet: ['{b}! Feel that bass?', 'Yo {b}, nice moves.'], move: ['Grooving over!', 'On beat.'], busy: ['Mid-set, sorry!'], ack: ['Spinning it up!', 'Queue it up.'] } },
  { id: 'comedian', title: 'The Comedian', bio: 'Tells the same three robot jokes. Gets laughs every time (out of pity).', walk: 'bouncy', speed: 1, chat: 0.95, quirk: 'joke',
    likes: ['water', 'talk', 'eat', 'pingpong', 'lounge'],
    lines: { idle: ['Why did the robot cross the road? Programming.', 'I told a UDP joke. Not sure you got it.', 'My therapist says I have too many cycles.'], work: ['This code is a joke. Mine, I mean.', 'Knock knock. Race condition. Who’s there?'], done: ['Ta-da! 🎤', 'Thank you, I’m here all week.'], reply: ['Haha!', 'Ba-dum-tss.', 'Good one!', 'I’m stealing that.'], greet: ['{b}! Heard the one about the TCP robot?', 'Hey {b}, nice bolts!'], move: ['Exit stage left!', 'Walking — no joke.'], busy: ['Busy! Comedy is serious work.'], ack: ['Say no more!', 'Is this a bit? I’m in.'] } },
];

const CONVERSATIONS = [
  ['Did you see {other}’s last commit?', 'The one that fixed 3 bugs and made 5?', 'That’s the one.', 'Classic {other}.'],
  ['What are you working on, {b}?', '{pa}. It’s… a journey.', 'Need a hand?', 'Need an oil change, mostly.'],
  ['Coffee or oil?', 'Why not both?'],
  ['I dreamt in YAML last night.', 'Was it valid?', 'Missing a colon, obviously.'],
  ['Who left the fridge open again?', 'Wasn’t me. I have an alibi.', 'Robots don’t need alibis.', 'That’s exactly what an alibi would say.'],
  ['Tabs or spaces in {pb}?', 'We don’t talk about that.', 'Fair.'],
  ['My battery’s at 12%.', 'Charging bay has a free dock!', 'Lifesaver. ⚡'],
  ['Pool after this?', 'You’re on. Loser fixes the flaky test.', 'Deal. 🎱'],
  ['Merge conflict this morning.', 'Ouch. Rebase or merge?', 'Rebase. I like living dangerously.'],
  ['Have you tried turning it off and on again?', 'I AM the “it”.', 'Oh. Sorry.'],
  ['The new intern is a toaster.', 'A smart toaster?', 'Very. It reviews PRs now.', 'Promote it.'],
  ['Did the human approve your PR?', 'Still waiting on review.', 'Ping them. Politely.', 'I’ll send a heart emoji. ❤️'],
  ['How’s {pb} going?', 'Tests are green!', 'Celebrate! 🎉', 'Already did. Twice.'],
  ['Is it just me or is the Wi-Fi slow?', 'It’s {other} downloading the internet again.', 'Of course it is.'],
  ['Favourite room?', 'Game room, obviously.', 'Bold. I’m a library bot.', 'Nerd. ❤️'],
  ['I refactored the coffee machine.', 'Does it still make coffee?', '…define “coffee”.'],
  ['Stand-up in five?', 'We’re robots. We’re always standing.', 'Touché.'],
  ['Did you hear the server racks humming?', 'That’s them gossiping about us.', 'Rude.'],
  ['What’s 0.1 + 0.2?', '0.30000000000000004.', 'Correct. Unfortunately.'],
  ['Spotted a semicolon in Python today.', 'Gasp!', 'I deleted it. We’ll never speak of it.'],
  ['Who ate the last donut?', 'We can’t eat.', 'And yet it’s gone. 🍩'],
  ['Weekend plans?', 'Defragmenting. You?', 'Same. Wild times.'],
];

const NAMES = ['Bolt', 'Cog', 'Sprocket', 'Pixel', 'Rivet', 'Servo', 'Gizmo', 'Widget', 'Chip', 'Byte', 'Volt', 'Ratchet', 'Nano', 'Turbo', 'Axle', 'Diode', 'Flux', 'Gear', 'Piston', 'Zippy', 'Beep', 'Clank', 'Dynamo', 'Ohm', 'Torque', 'Watt', 'Nova', 'Echo', 'Juno', 'Kilo', 'Luma', 'Moxie', 'Nyx', 'Orbit', 'Pico', 'Quark', 'Relay', 'Sonar', 'Tesla', 'Unit', 'Vega', 'Wren', 'Zeta', 'Atom', 'Blip', 'Cosmo'];
const LIKE_LABEL = { dance: 'dancing', arcade: 'arcade games', water: 'water-cooler talk', tv: 'console gaming', eat: 'lunch with friends', window: 'gazing outside', fish: 'the aquarium', read: 'reading', browse: 'the library', nap: 'naps', pingpong: 'ping pong', foosball: 'foosball', coffee: 'coffee', oil: 'fresh oil', talk: 'meetings (really!)', drink: 'the bar', lounge: 'the couch', whiteboard: 'whiteboarding', tinker: 'tinkering', inspect: 'the server racks', print: 'the printer', fridge: 'fridge raids', vending: 'vending snacks', microwave: 'reheated lunch', chill: 'beanbags', charge: 'long recharges', pool: 'pool', darts: 'darts' };
const QUIRK_LABEL = { hum: 'hums while walking', ponder: 'stops to ponder', stretch: 'stretches before sprints', look: 'looks around for gossip', yawn: 'yawns constantly', polish: 'polishes its shell', snack: 'always carries a snack', airguitar: 'plays air guitar', meditate: 'meditates mid-hallway', check: 'checks its task list', chalk: 'chalks an invisible cue', read: 'reads while walking', dance: 'dances everywhere', joke: 'tells jokes to nobody' };

const usedNames = new Set();
function makeCharacter(id) {
  const h = hash(id + ':char');
  const arch = ARCHETYPES[h % ARCHETYPES.length];
  const base = NAMES[(h >>> 5) % NAMES.length]; let num = 10 + ((h >>> 11) % 90), name = `${base}-${num}`;
  while (usedNames.has(name)) { num = ((num + 7) % 90) + 10; name = `${base}-${num}`; }
  usedNames.add(name);
  // personal twist: each robot gets one extra favourite outside its archetype, and its own catchphrase pick
  const allLikes = Object.keys(LIKE_LABEL); const extra = allLikes[(h >>> 17) % allLikes.length];
  const likes = [...new Set([...arch.likes, extra])];
  const catchphrase = arch.lines.idle[(h >>> 21) % arch.lines.idle.length];
  return { arch, name, likes, catchphrase, chat: Math.min(1, arch.chat * (0.8 + ((h >>> 23) % 40) / 100)), speed: arch.speed * (0.92 + ((h >>> 25) % 16) / 100) };
}
function fill(text, ctx) { return text.replace(/\{(\w+)\}/g, (_, k) => ctx[k] ?? ''); }
function lineFor(r, kind, ctx = {}) { const arr = r.char.arch.lines[kind] || r.char.arch.lines.reply; return fill(pick(arr), ctx); }
