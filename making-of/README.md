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
| Builder "action" | Claude Fable 5.2 | Two action prototypes |
| Builder "cosy" | Claude Fable 5.2 | Two cosy/building prototypes |
| Builder "night" | Claude Fable 5.2 | Glimmer and Echo Light |
| Builder | Gemini 4 Neon | Meadow Lens and Zephyr Shepherd |
| Builder | GPT-6.3 Astra (Codex) | Two prototypes, started half an hour late (see Bloopers) |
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
| 22:52 | The night builder's two previews are live (Glimmer, Echo Light). Gemini's pitch arrives, the first. |
| 22:53 | The laptop has 19.9 GB free again; the Codex builder starts, with 97 minutes to its deadline. |
| 22:54 | The night builder pitches Glimmer and Echo Light, already tried with the play tool. |
| 22:55 | The judges' play tool plays its first game: it paints a wind ribbon in Zephyr Shepherd and the score goes from 0 to 250. |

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

## The jury

*Not yet convened. It starts at 01:00 at the latest, with what is live then.*

The judges' brief is in [jury/brief.md](jury/brief.md).

## The choice

*After the jury.*

## Building the three

*After the choice: the critique rounds, what they found, the scores before and after.*

## Bloopers

- **The disk was full.** The Codex builder could not start with the others: the machine it runs on had under 10 GB of disk left, and the fleet refuses to start agents there below that. A clean-up agent freed space, and Codex started 28 minutes after the others with the same deadline.
- **Asking the one person who did not want to be asked.** Gemini finished first by a wide margin, and immediately asked the owner to pick one of its two games. The whole point of the evening was that he would not pick.
- **A portrait of bark** (Gemini, Meadow Lens). In the first test run the moon-bell scanner forgot to sort by distance and kept only the 28 flowers farthest away. Asked for a moon-bell close-up, the camera fell back on a Blue Morpho by the oak and took "an artistic photo of 60 % tree trunk", which the game graded A, 744 points, and labelled *Ox-Eye Daisies*. Right after that the viewfinder "proudly locked *RARE MOON-BELL · 1.9 m* on a cornflower".
- **The radioactive UFO oak** (Gemini, Zephyr Shepherd). The first GPU run crashed because a struct field was called `meta`, a reserved word in WGSL. When it compiled, the wind ribbons looked like fluorescent tubes, and the night bloom turned the updraft rings around the oak into "a massive cyan UFO".
- **The nuclear dawn** (night builder, Echo Light). The lights in the night games are not lamps: they multiply what is already drawn. "It looked wonderful in the dark, until the first win: dawn came, nine glow-worms multiplied the daylight, and the meadow burnt white."

  ![Echo Light: dawn, multiplied by nine glow-worms](media/pitch/echo-light-blooper-dawn.jpg)
- **The test bot that rushed** (night builder, Echo Light). The builder's own test bot teleported to each blue glow-worm, which the game read as an approach at 3 750 metres per second, so they bolted every time. "The bot had to learn to sneak, just like a player."
- **Wrong firefly** (night builder, Glimmer). The same bot answered a green firefly's call to its amber neighbour, half a metre nearer, and got the game's first wrong answer.
- **The producer misses the button.** The play tool's first click on *Take Command of the Wind* landed 28 pixels below it. Six frames of a title screen followed, with butterflies drifting politely behind it.

## Media

- `media/pitch/`: the builders' own pictures, as they pitched them.
- `media/clips/`: short films, recorded with `tools/play.py` (`rec`).
- `media/jury/`: what the judges saw and filmed.
