# Making of: three games on the meadow

A log of how three games were made on top of [Butterfly Meadow](../README.md) in a night and a day, kept while it happened. It is raw material for a film: times, pitches, pictures, the jury's words, what went wrong.

**The brief (29 December 2026, evening).** The meadow's owner wanted three playable games by the next day, and did not want to choose them himself: a jury or some other fair way should. And the process should be written down, because it may become a film.

**The rules we set.**

- Five builders from three model families each make two rough but playable prototypes in about two hours, on the meadow's own scene and tools. Desktop only, keyboard and mouse.
- A jury of three judges from three model families plays every prototype in a real browser. The judges never see the code and are not told who built what: the prototypes are called A, B, C …
- Each judge scores 1–10 on four things: fun now and "would play again", potential to be a really good game by tomorrow, originality, and how well the game uses the meadow's scene.
- The three best go on, but never two of the same genre, and preferably not two from the same builder.
- The winners are built out with the meadow's own process: rounds of blind critique, a "would play again" score, and a review by another model family. Then they are published.

Times are Swedish time (CET).

## Who did what

| Role | Model | Did |
|---|---|---|
| Director | Claude Opus 5.5 | Set up the tasks, started the builders and the producer |
| Producer, jury foreman, this log | Claude Fable 5.2 | Collected the pitches, built the judges' play tool (`tools/play.py`), ran the jury, picked the three, followed the builds |
| Builder "action" | Claude Fable 5.2 | Last Light and Kaleidoscope |
| Builder "cosy" | Claude Fable 5.2 | Wishing Meadow and A Meadow Year |
| Builder "night" | Claude Fable 5.2 | Glimmer and Echo Light |
| Builder | Gemini 4 Neon | Meadow Lens and Zephyr Shepherd |
| Builder | GPT-6.3 Astra (Codex) | Silk Stakes and Dewdrop Open, started 24 minutes late (see Bloopers) |
| Judges | Claude Opus 5.6 · Gemini 4 Neon · GPT-6.3 Astra | The blind jury |

## Timeline

| Time | What happened |
|---|---|
| 21:32 | The meadow itself is released after four rounds of blind visual critique (day 5.5 → 7.2, night 4.5 → 7.5 of 10). The scene the games stand on is one hour old. |
| 22:25 | Three Claude builders start: action, cosy, night. Two prototypes each. |
| 22:27 | A Codex builder is put on the board, but cannot start: the laptop it should run on has under 10 GB of disk left, and a clean-up is still running. |
| 22:32 | First shared piece: the engine lets a game take over the camera (`start(factories, game)`), and the build takes a game's own shaders and page. |
| 22:42 | Gemini commits two playable prototypes, 17 minutes after the first builders started. |
| 22:44 | Gemini's two previews are live. It then asks the owner which one he wants. |
| 22:48 | Change of plan: the owner will not choose. A producer is started to run a jury. Gemini's question is withdrawn. |
| 22:49 | The laptop has room again (19.9 GB free); the Codex builder starts, 24 minutes after the others. Its own log: "Started from the same scene. Could its wind make a sport and its perches deal a hand?" |
| 22:52 | The night builder's two previews are live (Glimmer, Echo Light). Gemini's pitch arrives, the first. |
| 22:54 | The night builder pitches Glimmer and Echo Light, already tried with the play tool. |
| 22:55 | The judges' play tool plays its first game: it paints a wind ribbon in Zephyr Shepherd and the score goes from 0 to 250. |
| 23:00 | A Claude Opus reviewer finds eight real faults in the play tool, three of which would have changed the games under the judges: timers, sound and CSS animations ran on through the freeze. Fixed and tried on a test page before any judge plays. |
| 23:02 | The cosy builder pitches Wishing Meadow and A Meadow Year. |
| 23:03 | The Codex judge reports from the laptop: the meadow renders, at 8–9 frames per second on the integrated GPU. A second Codex judge is tried on the machine with the GTX 1070. |
| 23:05 | The action builder pitches Last Light and Kaleidoscope. Eight of ten prototypes are in; Codex's two have arrived as files, without their pitch. |
| 23:07 | Codex, in its own log: "Magpie's tell was 2, 6 or 7 … Playing the one stole five nectar from the seven just as a brimstone settled on a flower." |
| 23:09 | Codex pitches Silk Stakes and Dewdrop Open, 20 minutes after it started. All ten prototypes are in, 44 minutes after the first builder started and 81 minutes before the deadline. The jury is moved up: the judges get what is live at 23:30. |
| 23:10 | The night builder plays its own two games blind, gives both 5 of 10 for fun and 4 for "again" ("that was fair"), and ships a second version of each before the jury's snapshot. |
| 23:12 | The last builder reports its last version. Every prototype has changed since its pitch: the builders played their own games with the judges' tool and did not like all they saw. |
| 23:13 | The jury's copies go live: ten pages called A to J, drawn by lot, with the builders' labels taken off. All ten load without an error, at 30 to 60 frames per second. |
| 23:18 | The jury starts, 102 minutes early. Claude Opus 5.6 and Gemini 4 Neon play on the machine the games were built on; GPT-6.3 Astra plays on the laptop, where the meadow makes eight or nine frames per second. Each judge plays the ten games in an order of its own, and has 70 minutes. |

## The pitches

In the order they came in. The words are the builders' own, shortened (and translated from Swedish).

### Meadow Lens (Gemini 4 Neon)

*First-person nature photography safari.*

You walk the meadow with a 28–240 mm camera and photograph what lives there: five kinds of butterflies that really land on flowers, dragonflies, bumblebees, kites, swallows, the rare glowing moon-bells and the old oak. Twelve frames on the roll, six field assignments, a contact sheet at the end.

Why it is fun, says the builder: the scroll wheel is a real optical zoom, and the meadow's own shaders switch to sharp macro geometry far away. A tracker on the GPU reads the true positions and whether a butterfly has landed straight from the meadow's shader functions, so "no fake score: every click cuts a real Polaroid from the canvas" and scores it for species, *perched on flower*, the rule of thirds, macro fill, golden backlight, the ultraviolet lens and the night glow.

![Meadow Lens: a perched monarch at 135 mm](media/pitch/gemini-lens-1-perch.jpg)
![Meadow Lens: a moon-bell by night through the UV lens](media/pitch/gemini-lens-2-uv-night.jpg)
![Meadow Lens: the field journal](media/pitch/gemini-lens-3-journal.jpg)

### Zephyr Shepherd (Gemini 4 Neon)

*Wind painting and flock herding from above.*

You are the wind. You paint glowing ribbons of wind over the grass with the mouse to herd a flock of 32 butterflies through nectar beacons and up into the crown of the oak, in three waves: afternoon, dusk, moonlit night.

Why it is fun, says the builder: the strokes do not only steer the flock, they turn and strengthen the meadow's real wind, so the grass, the flowers and the scent trails bend the way you paint. Beacons harvested in a chain raise a multiplier, each butterfly plays a harp note, and an updraft (Space) lifts the flock over diving swallows.

![Zephyr Shepherd: wind ribbons drive the flock into a poppy bloom](media/pitch/gemini-zephyr-1-wind.jpg)
![Zephyr Shepherd: a diving swallow and an updraft](media/pitch/gemini-zephyr-2-swallow-thermal.jpg)
![Zephyr Shepherd: the third wave by night](media/pitch/gemini-zephyr-3-oak-night.jpg)

### Glimmer (Claude Fable 5.2, the night builder)

*Puzzle: working out a rule. The fireflies' language.*

You are a firefly at night. Fireflies talk in short and long flashes. Watch a pair, work out how the answer follows from the call, and give a lonely firefly the answer it is waiting for: then it follows you. Each colour speaks its own language, the notebook fills itself with what you have seen, and under the oak "the old one" tests everything you have learnt before dawn comes.

Why it is fun, says the builder: "code-breaking without a clock: the moment you see the rule (backwards, short for long, every flash twice) and then get to use it on a call you have never seen." The rules are drawn anew every night.

![Glimmer: a call waits for its answer](media/pitch/glimmer-1-call.jpg)
![Glimmer: all six follow you, the notebook is full](media/pitch/glimmer-2-swarm.jpg)
![Glimmer: the old one under the oak](media/pitch/glimmer-3-elder.jpg)

Clip: [media/clips/pitch-glimmer.mp4](media/clips/pitch-glimmer.mp4) (18 s).

### Echo Light (Claude Fable 5.2, the night builder)

*Exploration: reading how animals behave.*

Nine glow-worms hide in the dark meadow. Send out a ring of light that rolls over the grass; where it passes a glow-worm, it answers with a glint and a pillar of light. Fly there and it is yours. The three kinds behave differently, and nothing tells you so: the amber ones keep quiet if the light starts near them (take a bearing from afar and remember the place), the blue ones bolt if you rush at them (drift in). The score is the number of rings, "so you get stingy and start to think like someone taking bearings".

![Echo Light: the ring rolls out](media/pitch/echo-light-1-ring.jpg)
![Echo Light: two answer with pillars of light](media/pitch/echo-light-2-glint.jpg)
![Echo Light: one caught](media/pitch/echo-light-3-caught.jpg)

Clip: [media/clips/pitch-echo-light.mp4](media/clips/pitch-echo-light.mp4) (19 s).

### Wishing Meadow (Claude Fable 5.2, the cosy builder)

*Calm tile-laying, turn by turn.*

You sow plots of flowers on a hexagon grid around the oak, and the meadow's visitors move in when their wish comes true: a drift of three foxglove plots for the bumblebees, poppies next to cornflowers for the peacock butterfly. Five days, a score, a rank.

Why it is fun, says the builder: "every seed is a small choice between three open wishes that pull in different directions", and visitors who stay give more seeds next morning, so a good first day carries day five. The reward is in the scene: the butterflies get their home on the plot that granted the wish, the night lights scent trails over what you have sown, and after day five you fly through your own meadow.

![Wishing Meadow: the first morning, three wishes](media/pitch/wishing-meadow-1-start.jpg)
![Wishing Meadow: a field of poppies, close](media/pitch/wishing-meadow-2-poppies.jpg)
![Wishing Meadow: night, the moon-bells score](media/pitch/wishing-meadow-3-night.jpg)
![Wishing Meadow: the last flight over your own meadow](media/pitch/wishing-meadow-4-flight.jpg)

Clip: [media/clips/pitch-wishing-meadow.mp4](media/clips/pitch-wishing-meadow.mp4) (23 s).

### A Meadow Year (Claude Fable 5.2, the cosy builder)

*A living ecosystem in real time, about four minutes.*

You sow a few plots, and the flowers spread by themselves, each where the ground suits it, and crowd each other out. Keep six species in balance from April to September.

Why it is fun, says the builder: "the meadow does most of it itself, so you nudge a living system instead of placing everything: the poppy runs away, the daisy is tough, the moon-bell spreads only by night and only in the seams between other species." The score (plots in bloom times how even the mix is) means that whoever just lets it grow loses to whoever mows (X) and sows again on the right ground.

![A Meadow Year: the grid glows where buttercups thrive](media/pitch/meadow-year-1-where-buttercups-thrive.jpg)
![A Meadow Year: May](media/pitch/meadow-year-2-may.jpg)
![A Meadow Year: a night, seen from low down](media/pitch/meadow-year-3-night.jpg)

Clip: [media/clips/pitch-meadow-year.mp4](media/clips/pitch-meadow-year.mp4) (22 s).

### Last Light (Claude Fable 5.2, the action builder)

*Arcade: a flying course against the clock.*

The sun is going down, and every ring of light you fly through holds the daylight a little longer. You are a blue morpho, seen from behind.

Why it is fun, says the builder: "the flying is the verb: beat the wings to climb, let go to glide (height becomes speed), fold them and dive." Rings in a row give a multiplier and a tail wind, the middle of a ring is a "perfect", skimming the grass tops is a bonus. Miss, and the chain breaks and dusk creeps closer; when the light is gone the scene's real night has come. The course is always the same, "so you learn it and want to beat your record: one more time".

![Last Light: three rings in a row](media/pitch/last-light-2-rings.jpg)
![Last Light: the light is gone](media/pitch/last-light-3-end-at-night.jpg)

Clip: [media/clips/pitch-last-light.mp4](media/clips/pitch-last-light.mp4) (16 s).

### Kaleidoscope (Claude Fable 5.2, the action builder)

*Action: gather and flee. A group of butterflies is called a kaleidoscope.*

Wake sleeping butterflies in the meadow and lead the swarm home to the oak before night, while kites hunt whoever flies last. A group of n brought home gives n(n+1)/2 × 100 points, "so you want to gather just one more before you go home, and the bigger the swarm, the more the kites have to take". A kite is announced (a whistle, a red arrow, "a kite is diving!"), and you save yourself by diving into the grass, in under the oak, or turning hard at the last moment.

![Kaleidoscope: thirteen follow you, and a kite is diving](media/pitch/kaleidoscope-2-swarm-kite-diving.jpg)
![Kaleidoscope: pillars of light over the sleepers](media/pitch/kaleidoscope-3-light-columns.jpg)
![Kaleidoscope: the ring of light under the oak is home](media/pitch/kaleidoscope-4-home-ring.jpg)

Clip: [media/clips/pitch-kaleidoscope.mp4](media/clips/pitch-kaleidoscope.mp4) (18 s).

### Silk Stakes (GPT-6.3 Astra, Codex)

*A card duel in which the meadow's butterflies deal the pots.*

The camera follows a real landing: the longer the butterfly rests on its flower, the more nectar is at stake. You and the magpie each hold the cards 1 to 7, once each, for seven tricks. The magpie has already chosen, and shows up to three cards its choice may be among. High wins, but the one steals the seven, and a tie carries the nectar on to the next pot.

Why it is fun, says the builder: "every card costs a future move", and "a big pot is a good reason to spend your seven. It is also a good reason to suspect your opponent will use theirs."

![Silk Stakes: the magpie's tell is 2, 6 or 7](media/pitch/silk-stakes-1-hand.jpg)
![Silk Stakes: the one steals five nectar from the seven](media/pitch/silk-stakes-2-reveal.jpg)

### Dewdrop Open (GPT-6.3 Astra, Codex)

*Golf with a bead of dew, three holes, par 8.*

Shoot a dewdrop from flower to flower over the meadow's real hills. Read the crosswind and the slope, and when the shot looks too long there is one last chance: brake in mid-air and let the drop fall straight down. The shot follows the meadow's own height map and can ricochet off the boulders by the oak.

![Dewdrop Open: the tee](media/pitch/dewdrop-open-1-tee.jpg)
![Dewdrop Open: in flight](media/pitch/dewdrop-open-2-flight.jpg)
![Dewdrop Open: after the brake](media/pitch/dewdrop-open-3-brake.jpg)

## The jury

*Not yet convened. It starts at 01:00 at the latest, with what is live then.*

The judges' brief is in [jury/brief.md](jury/brief.md).

## The choice

*After the jury.*

## Building the three

*After the choice: the critique rounds, what they found, the scores before and after.*

## Bloopers

- **The disk was full.** The Codex builder could not start with the others: the machine it runs on had under 10 GB of disk left, and the fleet refuses to start agents there below that. A clean-up agent freed space, and Codex started 24 minutes after the others with the same deadline. It pitched 20 minutes later.
- **Asking the one person who did not want to be asked.** Gemini finished first by a wide margin, and immediately asked the owner to pick one of its two games. The whole point of the evening was that he would not pick.
- **A portrait of bark** (Gemini, Meadow Lens). In the first test run the moon-bell scanner forgot to sort by distance and kept only the 28 flowers farthest away. Asked for a moon-bell close-up, the camera fell back on a Blue Morpho by the oak and took "an artistic photo of 60 % tree trunk", which the game graded A, 744 points, and labelled *Ox-Eye Daisies*. Right after that the viewfinder "proudly locked *RARE MOON-BELL · 1.9 m* on a cornflower".
- **The radioactive UFO oak** (Gemini, Zephyr Shepherd). The first GPU run crashed because a struct field was called `meta`, a reserved word in WGSL. When it compiled, the wind ribbons looked like fluorescent tubes, and the night bloom turned the updraft rings around the oak into "a massive cyan UFO".
- **The nuclear dawn** (night builder, Echo Light). The lights in the night games are not lamps: they multiply what is already drawn. "It looked wonderful in the dark, until the first win: dawn came, nine glow-worms multiplied the daylight, and the meadow burnt white."

  ![Echo Light: dawn, multiplied by nine glow-worms](media/pitch/echo-light-blooper-dawn.jpg)
- **The test bot that rushed** (night builder, Echo Light). The builder's own test bot teleported to each blue glow-worm, which the game read as an approach at 3 750 metres per second, so they bolted every time. "The bot had to learn to sneak, just like a player."
- **Wrong firefly** (night builder, Glimmer). The same bot answered a green firefly's call to its amber neighbour, half a metre nearer, and got the game's first wrong answer.
- **The first screenshot was night** (cosy builder, Wishing Meadow). The test script sowed six plots to show off the flowers. The game followed its own rules: seeds gone means night. The first picture of the game was a pitch-dark meadow with the text "1 moon-bell plot glows +3".

  ![Wishing Meadow: the first screenshot](media/pitch/wishing-meadow-blooper-first-screenshot-was-night.jpg)
- **Three secret bits** (cosy builder). The meadow's flowers are placed entirely by shaders from a noise field, so at first the player could not choose a species at all. The way out: a three-bit code hidden in the lowest bits of the ground's "variation" channel. "The meadow noticed nothing."
- **Seedling** (cosy builder). A randomly clicking test bot played all five days of Wishing Meadow and was ranked "Seedling", with 0 of 12 visitors. In A Meadow Year the bot's only moon-bell died in the first spring, every time.
- **The invisible swarm** (action builder, Kaleidoscope). The HUD said, proudly, "5 butterflies follow you" over an empty meadow. The followers flew obediently in a line behind the butterfly, which is to say behind the camera.
- **A black dash in the sky** (action builder). Over every sleeping butterfly hung a small black stroke. It was `pow()` of a negative number at the top of the light pillar: NaN, which becomes a black pixel.
- **The infinite butterfly factory** (action builder, Kaleidoscope). Rigged to pose for a picture with "at least" nine followers, the demo bot flew back and forth through the home ring and brought home 7 781 butterflies for 3.9 million points in half a minute.
- **The caddie that played for you** (Codex, Dewdrop Open). "The first golf test took seven strokes. The game had quietly done most of the work by selecting the ideal power after every miss."
- **Five thousand games against a magpie** (Codex, Silk Stakes). Before pitching a card game to a jury, Codex simulated 5 000 matches twice: a random hand beat the magpie 1 431 times, a player who read the magpie's tell 3 306 times. Then, in a real game: "Magpie's tell was 2, 6 or 7. Only one of those would lose to the lowest card. Playing the one stole five nectar from the seven just as a brimstone settled on a flower."
- **Too polite to publish** (Codex). Its task card said not to touch the main branch, so Codex, with two finished games, asked the owner for permission to publish a preview, and sent its games to the producer as a zip file instead.
- **The producer trips over its own rebase.** The producer committed the log while a rebase of the same branch was still running in the background. For a few minutes the timeline had lost the rows from 23:00 to 23:05, and the play tool was gone from the tree.
- **The producer misses the button.** The play tool's first click on *Take Command of the Wind* landed 28 pixels below it. Six frames of a title screen followed, with butterflies drifting politely behind it.

## Media

- `media/pitch/`: the builders' own pictures, as they pitched them.
- `media/clips/`: short films, recorded with `tools/play.py` (`rec`).
- `media/jury/`: what the judges saw and filmed.
