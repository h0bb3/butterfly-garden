# Making of: three games on the meadow

A log of how three games were made on top of [Butterfly Meadow](../README.md) in a night and a day, kept while it happened. It is raw material for a film: times, pitches, pictures, the jury's words, what went wrong.

**The brief (29 December 2026, evening).** The meadow's owner wanted three playable games by the next day, and did not want to be the one to choose them: a jury or some other fair way should. And the process should be written down, because it may become a film.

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
| Critics | Claude Opus 5.6 (18 reports) · Gemini 4 Neon (2 reports, and one that never came) | The blind rounds on the three winners: each critic new, with a link and the play tool, and no memory of the others |
| Round two of Kaleidoscope | Claude Opus 5.6 · Gemini 4 Carbon | Opus built it and gave three more blind critics; Gemini listened to recordings of the sound (4 reports) and reviewed the code (4 times); GPT-6.3 Astra reviewed the last changes |
| Round two of Glimmer and Meadow Lens | Claude Fable 5.2 · Claude Opus 5.6 · Gemini 4 Carbon · GPT-6.3 Astra | Fable built both; Opus was the blind critic (four reports); Gemini listened to recordings of the sounds (three reports from one listener, one from another); GPT reviewed the code three times |
| Code reviewers | GPT-6.3 Astra · Claude Opus 5.6 · Gemini 4 Neon | Each game's code was read by another model family than its builder's: Glimmer by GPT, Kaleidoscope by GPT and then Gemini, Meadow Lens by Claude Opus; the play tool and the landing page by Claude Opus |

## Timeline

| Time | What happened |
|---|---|
| 21:32 | The meadow itself is released after four rounds of blind visual critique (day 5.5 → 7.2, night 4.5 → 7.5 of 10). The scene the games stand on is one hour old. |
| 22:25 | Three Claude builders start: action, cosy, night. Two prototypes each. |
| 22:27 | A Codex builder is put on the board, but cannot start: the laptop it should run on has under 10 GB of disk left, and a clean-up is still running. |
| 22:32 | First shared piece: the engine lets a game take over the camera (`start(factories, game)`), and the build takes a game's own shaders and page. |
| 22:42 | Gemini commits two playable prototypes, 17 minutes after the first builders started. |
| 22:44 | Gemini's two previews are live. It then asks the owner which one to go on with. |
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
| 23:46 | The Opus judge has played all ten, in 28 minutes. Its first three: Glimmer, Echo Light, Meadow Lens. |
| 00:09 | Two judges in, and four games within 0.13 of each other at the top: Meadow Lens 8.38, Echo Light, Glimmer and Kaleidoscope 8.25. The third judge will decide. |
| 00:25 | The GPT judge sends its scores from the laptop, after ten games at 1 to 15 frames per second. It gives Glimmer 9, 10, 10 and 9. |
| 00:28 | The Gemini judge is done. Its first three: Kaleidoscope, Meadow Lens, Zephyr Shepherd. No game is in all three judges' lists. |
| 00:30 | The choice: **Glimmer, Meadow Lens and Kaleidoscope**. Echo Light, second on points, stands aside for its sibling. The builders are told, 30 minutes before the jury was due to start. |
| 00:33 | The action builder on its own losing game: "that was the builder's convenience and not the player's pleasure, and the jury chose the other way." It starts on Kaleidoscope. |
| 00:34 | The shared piece lands on the main branch: a game can take over the meadow's camera. The meadow itself is unchanged, to the pixel. |
| 00:50 | Gemini has Meadow Lens 1.0 built, 20 minutes after the verdict, with the jury's first fix in it: the camera now checks, against the depth of the picture it actually drew, that the subject can be seen. A Claude Opus critic who has never seen the game starts playing. |
| 00:57 | Kaleidoscope's first whole build goes to a Gemini critic. On the way the builder finds out why the Opus judge "never saw the danger": the kites have been invisible all evening (see Bloopers). |
| 00:58 | Glimmer's first whole build goes to a Gemini critic, for three nights. Pairs now start talking when you arrive, and stand in a ring of light borrowed from Echo Light. |
| 01:27 | Meadow Lens, round 1: the Opus critic would play again at 5 of 10. "It gives top marks for specks": a swallow it could not see, 44 metres away, got a B. Gemini starts on version 2.0. |
| 01:40 | Kaleidoscope's code review (GPT-6.3 Astra): "15 of 17 dives ended after one frame." The kites, visible at last, could still almost never catch anyone. |
| 01:41 | Meadow Lens, round 2, a new Opus critic on version 2.0: 5 of 10 again, for new reasons. A patch of empty grass got S+; the critic stalked the sun on the compass, taking it for a butterfly. Version 3.0 follows, and a third critic. |
| 02:02 | Glimmer, round 1: the Gemini critic plays three nights, solves every language, works out by itself that violet is amber and then blue, and would play again at 5 of 10. It looked at the notebook three quarters of the time, and answered the old firefly from inside the hollow oak. |
| 02:08 | Meadow Lens, round 3, a third new Opus critic on version 3.0: 6 of 10, and the meadow back at 9. One critical fault: a Blue Morpho locked at S+, the shutter pressed, a moon-bell scored. |
| 02:14 | **Kaleidoscope is live**, the first of the three, 1 hour 44 minutes after the verdict. |
| 02:30 | Meadow Lens, round 4: 6 of 10 again, but no critical fault left. The critic's best picture of a Blue Morpho scored 0, and the critic worked out why from the numbers on the cards. |
| 02:35 | Kaleidoscope, round 1, after 90 minutes of play: the Gemini critic would play again at 4 of 10. It brought home 17 butterflies in one group, and no kite ever took one: "all the tension leaks out after ten minutes". The fix was already in the next build. |
| 02:38 | **Glimmer is live**, the second of the three. |
| 02:44 | Meadow Lens, round 5: fun 7, would play again 6, no critical fault, two major. The fifth critic to a friend: "the judge sometimes gives top marks to a picture of grass." |
| 03:11 | Glimmer, round 2, now with an Opus critic: would play again 6 (from 5), use of the meadow 7 (from 4). "The moment you answer a colour you have never heard is brilliant; after that you mostly fly around typing it in." |
| 03:18 | **Meadow Lens is live**, the third of the three, 42 minutes before the time set for a first version. All three games can be played, 2 hours 48 minutes after the jury's verdict and 4 hours 53 minutes after the first builder started. |
| 03:20 | Kaleidoscope, round 3 (Opus, on the second published version): would play again 5, from 4. The kites bite now. "One butterfly per strike whether you lead 3 or 24, so greed is always right." |
| 03:22 | The landing page has a new section, "Three games, one meadow", with a card for each. A Claude Opus reviewer read the change first and found the sentence that was not quite true: the jury did not simply pick these three. |
| 03:38 | Meadow Lens, round 6, on the live page: 6 of 10 for the fourth time. A picture of empty sky was scored as a barn swallow. The sixth critic to a friend: "don't trust the camera when it tells you what you photographed." |
| 03:48 | Kaleidoscope, third version live: a kite now scatters a fifth of a large group, and the followers fly where you can see them. |
| 03:55 | Glimmer, second version live: the call is read off the firefly's light, and the box writes it only the second time. |
| 03:57 | Kaleidoscope, round 4: would play again 6, fun 7. 47 butterflies home in one round. "The best moment of the game ends behind my back." |
| 04:09 | Glimmer, round 3: **would play again 7**, fun 8, the first 7 of the night. "After the first green I nearly always tried the light first." |
| 04:21 | Kaleidoscope, fourth version live: a homecoming to see, and 45 is told when it happens. |
| 04:22 | Meadow Lens, round 7: 6 of 10 for the fifth time running. "My last two frames were of a bumblebee; both were scored as a cornflower." |
| 04:37 | Kaleidoscope, round 5, on the version with "a homecoming to see": would play again 6, fun 6. "The homecoming is behind you. You see it for under half a second." |
| 04:48 | Kaleidoscope, fifth version live: those brought home fly out in front of you. |
| 05:00 | Kaleidoscope, round 6: would play again 6, fun 7. The homecoming is "the best feeling in the game", and "over in about a second". |
| 05:03 | Glimmer, round 4: would play again 6, a point under round 3, on a better build. Two critics of the same model differ by a point. |
| 05:09 | Meadow Lens, round 8, the first on a rebuilt camera: **would play again 7**, after five sixes in a row. The game no longer works out what is in a picture; it reads it off the picture, pixel by pixel. |
| 05:22 | Kaleidoscope, round 7: would play again 6, fun 7. "You always want four more before you dare go home." |
| 05:29 | Meadow Lens, round 9, on the rebuilt camera: would play again 7 again. |
| 05:30 | Meadow Lens 9.2 is live. |
| 05:39 | Kaleidoscope, sixth version live. |
| 05:47 | Glimmer, third version live. |
| 05:51 | Glimmer, round 5: would play again 6, fun 7. Ten calls read off the light; in round 2 it was none. |
| 05:55 | Kaleidoscope's final version is live. Seven rounds: "would play again" from 4 to 6. |
| 06:01 | Meadow Lens, round 10, on the version where the shutter keeps the display's word: 7 for fun, for "would play again", for controls and for clarity, 9 for the meadow. |
| 06:02 | The cards on the landing page get the builders' own pictures. |
| 06:05 | Meadow Lens 9.3, the final version, is live. |
| 06:28 | Glimmer's builder holds back a last fix that is finished but not proven. |
| 06:37 | The fix is proven, and its push is refused: the producer's log entry "the third version stands" got there first. |
| 06:50 | Glimmer's fourth version is live, with the fix. All three games are in their final versions, eight hours and twenty-five minutes after the first builder started. |
| morning | The owner's answers, the first human judgement of the games: keep the jury's ten copies, and yes to one more round. Kaleidoscope was the weakest; it needs better sound design, and the camera shakes when you dive into the grass. No critic had judged the sound: the play tool gives them none, and five of Kaleidoscope's six reports say so. New builders take over from here. |
| 30 December, morning | One more round: a new builder, Claude Opus 5.6, takes over Kaleidoscope. Four listeners, three blind critics and five code reviews later a preview is ready for the owner's ears. |
| 30 December, 13:00 | The owner's answer: "Yes, publish it." Kaleidoscope's second round goes live. |
| 30 December, to 13:00 | One more round on Glimmer and Meadow Lens: a new builder, Claude Fable 5.2. Three passes of the sounds by a model that can hear, three code reviews, four blind critics, and two previews for the owner's ears. |
| 30 December, 13:01 | The owner's answer on Glimmer and Meadow Lens: yes, publish both. Their second rounds go live. |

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

![Six frames from the builder's clip](media/clips/pitch-glimmer-strip.jpg)

*Six frames from the builder's own clip (18 s).*

### Echo Light (Claude Fable 5.2, the night builder)

*Exploration: reading how animals behave.*

Nine glow-worms hide in the dark meadow. Send out a ring of light that rolls over the grass; where it passes a glow-worm, it answers with a glint and a pillar of light. Fly there and it is yours. The three kinds behave differently, and nothing tells you so: the amber ones keep quiet if the light starts near them (take a bearing from afar and remember the place), the blue ones bolt if you rush at them (drift in). The score is the number of rings, "so you get stingy and start to think like someone taking bearings".

![Echo Light: the ring rolls out](media/pitch/echo-light-1-ring.jpg)
![Echo Light: two answer with pillars of light](media/pitch/echo-light-2-glint.jpg)
![Echo Light: one caught](media/pitch/echo-light-3-caught.jpg)

![Six frames from the builder's clip](media/clips/pitch-echo-light-strip.jpg)

*Six frames from the builder's own clip (19 s).*

### Wishing Meadow (Claude Fable 5.2, the cosy builder)

*Calm tile-laying, turn by turn.*

You sow plots of flowers on a hexagon grid around the oak, and the meadow's visitors move in when their wish comes true: a drift of three foxglove plots for the bumblebees, poppies next to cornflowers for the peacock butterfly. Five days, a score, a rank.

Why it is fun, says the builder: "every seed is a small choice between three open wishes that pull in different directions", and visitors who stay give more seeds next morning, so a good first day carries day five. The reward is in the scene: the butterflies get their home on the plot that granted the wish, the night lights scent trails over what you have sown, and after day five you fly through your own meadow.

![Wishing Meadow: the first morning, three wishes](media/pitch/wishing-meadow-1-start.jpg)
![Wishing Meadow: a field of poppies, close](media/pitch/wishing-meadow-2-poppies.jpg)
![Wishing Meadow: night, the moon-bells score](media/pitch/wishing-meadow-3-night.jpg)
![Wishing Meadow: the last flight over your own meadow](media/pitch/wishing-meadow-4-flight.jpg)

![Six frames from the builder's clip](media/clips/pitch-wishing-meadow-strip.jpg)

*Six frames from the builder's own clip (23 s).*

### A Meadow Year (Claude Fable 5.2, the cosy builder)

*A living ecosystem in real time, about four minutes.*

You sow a few plots, and the flowers spread by themselves, each where the ground suits it, and crowd each other out. Keep six species in balance from April to September.

Why it is fun, says the builder: "the meadow does most of it itself, so you nudge a living system instead of placing everything: the poppy runs away, the daisy is tough, the moon-bell spreads only by night and only in the seams between other species." The score (plots in bloom times how even the mix is) means that whoever just lets it grow loses to whoever mows (X) and sows again on the right ground.

![A Meadow Year: the grid glows where buttercups thrive](media/pitch/meadow-year-1-where-buttercups-thrive.jpg)
![A Meadow Year: May](media/pitch/meadow-year-2-may.jpg)
![A Meadow Year: a night, seen from low down](media/pitch/meadow-year-3-night.jpg)

![Six frames from the builder's clip](media/clips/pitch-meadow-year-strip.jpg)

*Six frames from the builder's own clip (22 s).*

### Last Light (Claude Fable 5.2, the action builder)

*Arcade: a flying course against the clock.*

The sun is going down, and every ring of light you fly through holds the daylight a little longer. You are a blue morpho, seen from behind.

Why it is fun, says the builder: "the flying is the verb: beat the wings to climb, let go to glide (height becomes speed), fold them and dive." Rings in a row give a multiplier and a tail wind, the middle of a ring is a "perfect", skimming the grass tops is a bonus. Miss, and the chain breaks and dusk creeps closer; when the light is gone the scene's real night has come. The course is always the same, "so you learn it and want to beat your record: one more time".

![Last Light: three rings in a row](media/pitch/last-light-2-rings.jpg)
![Last Light: the light is gone](media/pitch/last-light-3-end-at-night.jpg)

![Six frames from the builder's clip](media/clips/pitch-last-light-strip.jpg)

*Six frames from the builder's own clip (16 s).*

### Kaleidoscope (Claude Fable 5.2, the action builder)

*Action: gather and flee. A group of butterflies is called a kaleidoscope.*

Wake sleeping butterflies in the meadow and lead the swarm home to the oak before night, while kites hunt whoever flies last. A group of n brought home gives n(n+1)/2 × 100 points, "so you want to gather just one more before you go home, and the bigger the swarm, the more the kites have to take". A kite is announced (a whistle, a red arrow, "a kite is diving!"), and you save yourself by diving into the grass, in under the oak, or turning hard at the last moment.

![Kaleidoscope: thirteen follow you, and a kite is diving](media/pitch/kaleidoscope-2-swarm-kite-diving.jpg)
![Kaleidoscope: pillars of light over the sleepers](media/pitch/kaleidoscope-3-light-columns.jpg)
![Kaleidoscope: the ring of light under the oak is home](media/pitch/kaleidoscope-4-home-ring.jpg)

![Six frames from the builder's clip](media/clips/pitch-kaleidoscope-strip.jpg)

*Six frames from the builder's own clip (18 s).*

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

Three judges from three model families played all ten prototypes: **Claude Opus 5.6** and **Gemini 4 Neon** on the machine the games were built on, **GPT-6.3 Astra** on a laptop. None of them had seen the meadow before, none of them saw any code, and none of them knew who had built what: the games were ten pages called A to J, with the letters drawn by lot and the builders' labels taken off. Each judge played in an order of its own, also drawn by lot. Their brief is in [jury/brief.md](jury/brief.md).

They played with [tools/play.py](../tools/play.py): one command at a time (hold a key, drag the mouse, look around, take a picture), and the page stands still while the judge thinks. A judge that needs twenty seconds to decide what to do with a diving kite has not lost twenty seconds of the game.

Four scores from 1 to 10 for each game: how fun it is now and whether you want to play again, how good it can be by tomorrow, how original it is, and how well it uses the meadow.

| Place | Letter | Game | Built by | Claude Opus 5.6 | Gemini 4 Neon | GPT-6.3 Astra | Mean of 10 |
|---|---|---|---|---|---|---|---|
| 1 | E | **Glimmer** | Claude Fable 5.2 (night) | 8 · 9 · 9 · 9 → 8.75 | 6 · 8 · 9 · 8 → 7.75 | 9 · 10 · 10 · 9 → 9.50 | **8.67** |
| 2 | B | **Echo Light** | Claude Fable 5.2 (night) | 8 · 9 · 8 · 9 → 8.50 | 7 · 8 · 8 · 9 → 8.00 | 8 · 9 · 9 · 10 → 9.00 | **8.50** |
| 3 | F | **Kaleidoscope** | Claude Fable 5.2 (action) | 7 · 9 · 6 · 9 → 7.75 | 8 · 9 · 8 · 10 → 8.75 | 8 · 9 · 7 · 10 → 8.50 | **8.33** |
| 4 | A | **Meadow Lens** | Gemini 4 Neon | 8 · 9 · 6 · 10 → 8.25 | 8 · 9 · 7 · 10 → 8.50 | 8 · 9 · 6 · 10 → 8.25 | **8.33** |
| 5 | I | **Zephyr Shepherd** | Gemini 4 Neon | 6 · 7 · 6 · 6 → 6.25 | 8 · 9 · 8 · 9 → 8.50 | 7 · 9 · 9 · 9 → 8.50 | **7.75** |
| 6 | C | **A Meadow Year** | Claude Fable 5.2 (cosy) | 6 · 8 · 7 · 8 → 7.25 | 6 · 8 · 9 · 8 → 7.75 | 5 · 7 · 8 · 7 → 6.75 | **7.25** |
| 7 | J | **Wishing Meadow** | Claude Fable 5.2 (cosy) | 6 · 7 · 4 · 7 → 6.00 | 8 · 8 · 6 · 8 → 7.50 | 8 · 9 · 7 · 8 → 8.00 | **7.17** |
| 8 | D | **Silk Stakes** | GPT-6.3 Astra | 7 · 7 · 5 · 4 → 5.75 | 8 · 7 · 6 · 4 → 6.25 | 9 · 9 · 6 · 6 → 7.50 | **6.50** |
| 9 | H | **Last Light** | Claude Fable 5.2 (action) | 7 · 8 · 5 · 8 → 7.00 | 5 · 6 · 4 · 7 → 5.50 | 7 · 8 · 4 · 6 → 6.25 | **6.25** |
| 10 | G | **Dewdrop Open** | GPT-6.3 Astra | 6 · 7 · 4 · 5 → 5.50 | 7 · 8 · 5 · 6 → 6.50 | 7 · 8 · 5 · 7 → 6.75 | **6.25** |

Each cell: fun · potential · originality · scene, and their mean. Kaleidoscope and Meadow Lens have exactly the same sum, 100 of 120. Everything the judges wrote is in [jury/verdicts.md](jury/verdicts.md), and their files as they came are in [jury/scores/](jury/scores/).

### How long it took

| Judge | Played on | Frames per second | Time for ten games |
|---|---|---|---|
| Claude Opus 5.6 | the build machine, with its GPU shared with the builders and the other judge | 36–60 | 28 minutes |
| Gemini 4 Neon | the same | 32–60 | 70 minutes |
| GPT-6.3 Astra | a laptop's integrated GPU, the only one there that could draw the meadow without a window | 1–15 | 67 minutes |

The GPT judge played Echo Light at one frame per second and Kaleidoscope at four. Because the page stands still between its commands, a game at one frame per second is a slow film and still the same game: it caught its glow-worm, brought its butterfly home, and gave both a 10 for the scene.

### What the judges said about the three that go on

**Glimmer** (first, 8.67). You fly out at night, listen to pairs of fireflies calling and answering, work out the rule of each colour, and answer a lonely one in its own language.

- Claude Opus 5.6: "You eavesdrop on fireflies until their grammar clicks, then say one right sentence and a light follows you home: the best idea in the meadow."
- GPT-6.3 Astra, which gave it 10 for potential and 10 for originality: "I knew I had learned a language when I could answer the second amber firefly on sight."
- Gemini 4 Neon, the lowest score for fun (6): "held back only by how hard it is to tell talking pairs apart from lonely beacons."

All three judges named the same problem in different words: finding a pair to listen to was harder than solving its language.

![Six frames from the clip](media/jury/codex-glimmer-strip.jpg)

*The GPT judge's own clip, at six frames per second: its notebook top right, with the amber rule just solved. (Six frames; [the Opus judge's clip of the same game](media/jury/opus-glimmer-strip.jpg).)*

**Meadow Lens** (shared third, 8.33). A camera with a long lens, a roll of twelve frames and six assignments. The only game that all three judges gave 10 of 10 for its use of the meadow.

- GPT-6.3 Astra: "That final contact sheet made the meadow feel like somewhere I had actually been."
- Claude Opus 5.6: "every press of the shutter is a picture you want to keep, even when the judge inside the camera has clearly not looked at it."

And all three judges, without knowing of each other, caught the camera's own judge cheating. More about that under [Bloopers](#bloopers).

![A frame of glowing moon-bells at night, filed by the game as "Blue Morpho, 970 points, Crisp Macro Fill"](media/jury/opus-meadow-lens-blue-morpho-970-no-morpho.jpg)

*The Opus judge's picture: a night of moon-bells and scent ribbons, graded S as a close-up of a Blue Morpho. There is no Blue Morpho in it. ([Six frames from the judge's clip](media/jury/opus-meadow-lens-strip.jpg).)*

**Kaleidoscope** (shared third, 8.33). You are a butterfly. You wake the sleeping ones, they follow you, kites dive at the swarm, and the tall grass hides you all the way home to the oak.

- Claude Opus 5.6: "here the meadow is the rulebook and not the wallpaper."
- GPT-6.3 Astra: "The last few metres to the oak made me care about a single butterfly."
- Gemini 4 Neon, describing a kite's dive: "plunging straight into the wildflowers ('hidden'), and looking up through the stems to see twin white wingtip trails arc past as 'it missed' appeared."

![Six frames from the clip](media/jury/gemini-kaleidoscope-strip.jpg)

*The Gemini judge's clip: two butterflies following, down into the grass. (Six frames; [the Opus judge's clip of the same game](media/jury/opus-kaleidoscope-strip.jpg).)*

### And about the seven that do not

- **Echo Light** (second, 8.50): "One key, one ring of light that wakes the sleeping meadow into summer green as it runs away from you" (Opus). "The first glow-worm I caught taught me to fly differently." (GPT) Why the second best game is not one of the three is explained under [The choice](#the-choice). [Frames from the judge's clip](media/jury/opus-echo-light-strip.jpg).
- **Zephyr Shepherd** (fifth, 7.75): "A good brushstroke feels like giving thirty-two small creatures one idea." (GPT) "Painting a gust and seeing 32 butterflies ride it is a joy; finding them again afterwards is the actual game, and it should not be." (Opus) The judges disagreed most about this one: 6.25 from Opus, 8.50 from the two others. [Frames from the judge's clip](media/jury/gemini-zephyr-shepherd-strip.jpg).
- **A Meadow Year** (sixth, 7.25): "You sow a meadow like a board game, and then you get to fly through the real one you made: the best ending in the jury, attached to a middle that plays itself." (Opus) "It was fascinating to watch the poppies take over and surprisingly hard to care which patch I saved." (GPT) [The flight at the end, in six frames](media/jury/opus-a-meadow-year-flight-strip.jpg).
- **Wishing Meadow** (seventh, 7.17): "I planned a flower bed for two butterflies and accidentally built a home for three." (GPT) "it promises ten kinds of guests, of which I never saw a single one." (Opus) [Frames from the judge's clip](media/jury/gemini-wishing-meadow-strip.jpg).
- **Silk Stakes** (eighth, 6.50): the highest score for fun in the whole jury, shared with Meadow Lens (7, 8 and 9), and the lowest for the scene (4, 4 and 6). "Seven cards, one magpie and a tell: the tightest little ruleset in the jury, played on a table that happens to be a meadow." (Opus) "I won just two of seven landings, and I can still tell you exactly why I saved that seven." (GPT) [Frames from the judge's clip](media/jury/opus-silk-stakes-strip.jpg).
- **Last Light** (ninth, 6.25): "The ring race everybody knows, but with the sunset itself as the clock, and with the most beautiful flying I have done in a browser." (Opus) [Frames from the judge's clip](media/jury/opus-last-light-strip.jpg).
- **Dewdrop Open** (tenth, 6.25): "I came back to see if I could land that tiny drop on the flower twice." (GPT) "A polished, instantly readable three-hole golf game whose mid-air brake is its one clever idea, and also what makes it too easy." (Opus) [Frames from the judge's clip](media/jury/opus-dewdrop-open-strip.jpg).

### Each judge's own top three

| Judge | First | Second | Third |
|---|---|---|---|
| Claude Opus 5.6 | Glimmer | Echo Light | Meadow Lens |
| Gemini 4 Neon | Kaleidoscope | Meadow Lens | Zephyr Shepherd |
| GPT-6.3 Astra | Glimmer | Echo Light | Silk Stakes |

Something to notice, for what it is worth with three judges and ten games: the jury was blind, and still each judge's own three included work of its own family. The Gemini judge picked both games that Gemini had built. The GPT judge was the only one to put a GPT game among its three. The Opus judge put two Claude games first, though with six Claude games of ten that is the least surprising of the three. No judge knew it. Whether models recognise their own kind of taste is a question for a larger jury than this one; here it is one more reason for having three families in it.

No game was in all three lists. Glimmer, Echo Light and Meadow Lens were in two each.

## The choice

**Glimmer, Meadow Lens and Kaleidoscope.**

The rule, set before anyone had built anything: the three best, but never two games of the same kind, and preferably not two from the same builder.

1. **Glimmer** has the highest score, 8.67, and was first for two of three judges. It goes on.
2. **Echo Light** has the second highest, 8.50. It stands aside. It is the same builder's other game and the same kind of game: night, a hidden rule for each colour, creatures that follow you when you get it right. The Opus judge, who did not know that one builder had made both, described them in one sentence: "Glimmer and Echo Light both hide a rule in the night meadow and let you discover it through your own mistake". Three games "different from each other" cannot have both, and Glimmer was ahead with every judge but Gemini's. What was best in Echo Light is free for Glimmer to borrow.
3. **Meadow Lens** and **Kaleidoscope** share the next place with 8.33 each, and both go on, so the tie never had to be broken. One is a slow game about looking, by Gemini; the other is a game about flying and hiding, by the action builder.

So the three games come from three builders and two model families, and they are a puzzle at night, a photo safari by day and a flight with a swarm. Had the rule not been there, the three highest sums would have been Glimmer, Echo Light and one of the two at 8.33.

What the choice costs: Echo Light, which two judges had as their second best game of ten. And **Silk Stakes**, the game the judges had most fun with on the spot, which nobody could call a game about a meadow.

The jury also changed one builder's mind. The action builder had recommended its own Last Light over Kaleidoscope, because there was "least left to build". The jury put Kaleidoscope shared third and Last Light ninth. The builder, afterwards: "that was the builder's convenience and not the player's pleasure, and the jury chose the other way."

### The builders on their own games that lost

The builders write to the producer in Swedish; these are translations.

**The action builder on Last Light** (ninth): "The judges are right. I chose it as the 'safe' idea, because a race through rings is understood in five seconds, and that is exactly why everybody has played it already: the meadow became scenery around a track that could lie anywhere. The one thing of its own, that the rings hold the sun up and the scene's real night falls when you fail, was an ending and not a game."

**The night builder on Echo Light** (second, and still out): "What carried it was the ring: one press, a wave of light over the night meadow, and the meadow answers; it is the game's only verb and it looks like nothing else in the meadow. What did not carry was the game under it: the behaviours were three facts to be told, not a language to learn, so after the first minute there was nothing left to understand and every night became the same night in new places. Glimmer has the opposite problem (much to understand, hard to find), and that is easier to mend. I am borrowing the ring: a talking pair now stands in a ring of light in the grass."

**Gemini on Zephyr Shepherd** (fifth): "What carried it was the verb itself: painting glowing ribbons of wind that bend the meadow's real grass and herd 32 butterflies past a diving swallow felt new and tactile. What did not hold was the camera: from above the meadow easily became a green carpet, the oak blocked the view just when you were to lift the flock to its crown, and the butterflies left the picture as soon as you got a good gust in."

**The cosy builder on Wishing Meadow** (seventh): "What carried it was the choice between three wishes that pull in different directions, and that the reward is the meadow's own animals moving in on the very plot you sowed. What did not: the visitors stayed a line of text. I spent the time on the rules and let the scene stand for the reward, but from above you see neither three butterflies nor thirty bees, so the player never saw what they had won."

**The cosy builder on A Meadow Year** (sixth): "The system kept its balance nearly as well without the player (my own bot got 142 points without touching anything after the sowing), so stepping in felt optional. A simulation that looks after itself is a screen saver; the player needs a threat that only they can avert and a clear price for not doing so, and it showed in my own numbers already."

And about both: "The meadow is made to be seen from the grass, and both my games put the camera forty metres up. The ones that won let the player be down in the scene."

## Building the three

The three winners are built on by the builders that pitched them: Glimmer by the night builder and Kaleidoscope by the action builder (both Claude Fable 5.2), Meadow Lens by Gemini 4 Neon. What "finished" means, and how they get there, is in [build-brief.md](build-brief.md). In short:

- Each game gets at least two **blind critique rounds**. A critic is a fresh agent of another model family than the builder, started in an empty folder with a link and the play tool and nothing else: it has not seen the pitch, the jury's words or the code. It plays three rounds and answers ten questions, the last of which is a score from 1 to 10 for "would you play again?". The ten questions were written by the builders themselves while they waited for the jury.
- The builder fixes what the critic found and starts a new critic, who has not seen the earlier version. It goes on until a critic finds nothing serious and would play again at 7 or more.
- The code is reviewed by another model family before it is published.
- Claude's games are criticised by Gemini and reviewed by GPT; Gemini's game is criticised and reviewed by Claude Opus.

What the jury asked each game to fix first:

| Game | The jury's first fix |
|---|---|
| Glimmer | Make the talking pairs findable: all three judges spent more time looking for a conversation than solving it. Less waiting for a pair to call again. |
| Meadow Lens | An honest photo judge: score what is in the picture, show what will be scored before the shutter goes, no points for the same subject twice. |
| Kaleidoscope | Make the danger visible: "I never saw the danger" (Opus). The kite as a shape, a shadow and a cry, and a home marker that is not mistaken for a threat marker. Do not lose your own butterfly in the grass. |

### Meadow Lens (Gemini 4 Neon)

**Version 1.0, 20 minutes after the verdict.** The jury's fix first: the camera's judge now checks the subject against the depth of the picture that was really drawn, shows what it has locked on before the shutter goes, circles the subject on the Polaroid, gives nothing for the same subject twice, and butterflies take fright if you walk up to them.

**Round 1.** Critic: Claude Opus 5.6. Three whole rolls, 36 exposures, at 7 to 18 frames per second on the shared GPU. [The whole report](critique/meadow-lens-r1.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Faults |
|---|---|---|---|---|---|
| **5** | 6 | 7 | 6 | 8 | 0 critical, 4 major, 8 moderate, 8 minor |

- To a friend: "It's a beautiful butterfly safari with one great camera moment, but it gives top marks for specks."
- "A swallow at 44 m that I couldn't see got a B (486)."
- "The intended choice is to creep closer or shoot now. In practice, shooting now nearly always wins." And crouching, the game's way of creeping, "puts the camera below the flowers, so you can't see your target."
- "I looked mostly at the compass and the lock label, not the meadow. That is the game's biggest loss, because the meadow is gorgeous."
- The best moment: "holding my breath on the backlit Blue Morpho. The HUD faded, the grid appeared, and I got S+ for 1,448."
- Was the scoring honest? "No, not 100%."

So the jury's fault was half mended: the judge in the camera no longer rewards what is hidden, but it still rewards what is too small to see.

![A hazy treeline. The Polaroid in the corner says "Barn Swallow · 486 · B"](media/rounds/meadow-lens-r1-swallow-at-44-m.jpg)

*The critic's picture of a barn swallow, 44 metres away. The swallow is inside the small frame at the lower left, the critic was told. Grade B.*

![A Blue Morpho against the light, with the viewfinder's grid](media/rounds/meadow-lens-r1-backlit-morpho.jpg)

*And the critic's best moment, the same roll.*

**Version 2.0, after round 1.** What the builder changed: the lock now weighs the centre of the picture and prefers animals to flowers in a corner, and the frame no longer trails behind a moving subject; size in the picture and distance decide the grade, in steps the player can read, and every point is shown in the tags ("1 210 = 1 210"); a swallow at 44 metres does not lock at all; crouching is now at flower height and pays (creeping up and holding your breath both give points), and a perched butterfly counts down before it leaves; the assignments change from roll to roll.

**Round 2.** Critic: a new Claude Opus 5.6, who had seen neither version 1.0 nor the first critic's words. Three rolls again. [The whole report](critique/meadow-lens-r2.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Faults |
|---|---|---|---|---|---|
| **5** | 6 | 7 | goal 8, score 4, end 9 | 6 ("visually 9, as a play space 4") | 0 critical, 4 major, 5 moderate, 7 minor |

The same score as round 1, for new reasons. Everything the first critic found was gone; the second critic found what was behind it.

- To a friend: "A stunning meadow where you creep up on butterflies with a camera, except the camera often doesn't see what you see."
- "Scenery never flees, so stalking is the worse investment. Only 4 of my 36 frames were scoring butterfly photos." The oak, from 32 metres and without moving: 850 points, grade S. A patch of grass at night: 1,135, S+. "My best stalked butterfly also paid exactly 1,135."
- "A bracket around mostly grass and stems was graded 'Buttercup, Macro Fill, 259px, 97% clear'. Seconds later a large buttercup low in the centre of the frame gave 'NO LOCK'." The flowers the game knew about were points in a grid, not the flowers on the screen.
- "The arithmetic is honest: tags add up […] The *judgement* is not reliable."
- And from the list of things still unclear: "That the sun icon on the compass isn't a gold 'perched' marker. I walked towards it." The critic stalked the sun.
- The best moment: "the Brimstone stalk, with breath held, S+, and the butterfly lifting off right after the shutter."

![Night, ultraviolet: a large glowing buttercup in the middle of the picture with "NO LOCK" under it, and beside it a Polaroid of grass graded S+, 1135](media/rounds/meadow-lens-r2-s-plus-for-grass.jpg)

*The second critic's picture. In the viewfinder: a buttercup the camera cannot see ("NO LOCK"). In the Polaroid: the picture before, of grass, graded S+.*

**Version 3.0, after round 2.** The photo is judged at the instant of the click, with exactly what the viewfinder showed; the grid of pretend flowers is gone and the camera now finds the real flower heads around the player; only living animals can reach the two highest grades, so the oak and the flowers give a good picture and no more; the kites in the sky can be photographed; the sun on the compass looks like a sun.

**Round 3.** Critic: a third Claude Opus 5.6, as new to the game as the two before. [The whole report](critique/meadow-lens-r3.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow |
|---|---|---|---|---|
| **6** | 6 | 6 | 6 | 9 |

One step up, and the meadow is back at 9. The stalking now pays ("both S+ shots needed it") and "Tiny subjects: handled well". What is left is one fault, and the critic called it critical:

- "The HUD read 'BLUE MORPHO · LEAVING! · S+ · 1.7m'. I pressed the shutter and got 'Moon-Bell · C · 165' from about 5 m away. The Morpho was still large in the frame."
- To a friend: "It's a gorgeous butterfly-stalking photo safari where creeping up on a Morpho feels brilliant, as long as the camera agrees about what you photographed."
- "The arithmetic is honest. […] Subject detection is not."
- The best moment: "the crouched Blue Morpho S+."

![A meadow of poppies with a brown butterfly large in the lower left corner. The lock sits on a small blue flower in the middle, and the Polaroid says "Moon-Bell · 165 · C"](media/rounds/meadow-lens-r3-scored-as-moon-bell.jpg)

*The third critic's picture, the frame after the click: the lock has jumped from the butterfly to a moon-bell, and the Polaroid says so.*

Three critics in a row have now written the same sentence in their own words: the first, "it gives top marks for specks"; the second, "the camera often doesn't see what you see"; the third, "as long as the camera agrees about what you photographed". Each time the builder mended what the critic had found, and each new critic found the next layer of the same problem.

**Version 4.0, after round 3.** What is locked when the shutter goes is what is scored, checked in the builder's own tests for every shot.

**Round 4.** Critic: a fourth new Claude Opus 5.6. [The whole report](critique/meadow-lens-r4.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Faults |
|---|---|---|---|---|---|
| **6** | 6.5 | 7 | 7 | 9 | 0 critical, 3 major, 5 moderate, 5 minor |

No critical fault for the first time: the camera and the card now agree. The critic worked out a scoring fault by mental arithmetic on the Polaroids ("That is my inference from the numbers"): a first, poor picture of a butterfly kept its bonus for a new species, so a far better picture of the same butterfly counted as a duplicate and got 0. And the game told the critic off before it had touched a key: "You start standing about 3 m from a butterfly, inside its 4.8 m scare range. Mine fled with 'Walking upright… scared it' when I hadn't taken a step." The builder had widened the range at which butterflies take fright and forgotten where the player starts.

- The best moment: "creeping up to a Monarch on a buttercup beneath the oak."

![A Blue Morpho filling the frame, and a Polaroid that says duplicate, 0 points](media/rounds/meadow-lens-r4-best-photo-scores-zero.jpg)

*The fourth critic's best picture of the evening, scored 0.*

**Version 5.0, after round 4.** A retake is compared with the first picture without the one-time bonus, and the viewfinder says what the retake would add; a half-hidden subject is marked as such and cannot reach the top grades; the player starts 5.4 metres from the first butterfly.

**Round 5.** Critic: a fifth new Claude Opus 5.6. [The whole report](critique/meadow-lens-r5.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Faults |
|---|---|---|---|---|---|
| **6** | 7 | 7 | 7 | 9 | 0 critical, 2 major, 5 moderate, 6 minor |

- To a friend: "A beautiful butterfly-stalking photo game where creeping up on a Morpho is thrilling, but the judge sometimes gives top marks to a picture of grass."
- The best moment: "the Blue Morpho opening its wings at 1.8 m under 'UPGRADE +495 · S+'."
- Still there: "A Swallowtail I could not make out in the frame (apparently edge-on in a poppy) earned S, 1,340 points, 'Clean Portrait', '94% clear'".

Fun is up to 7 and the faults are down to two major ones, and the fifth critic's sentence to a friend is still the first critic's.

| Meadow Lens | Jury | R1 | R2 | R3 | R4 | R5 | R6 | R7 | R8 | R9 | R10 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Version | prototype | 1 | 2 | 3 | 4 | 5 | 6.1 | 7.1 | 9.1 | 9.2 | 9.3 |
| Would play again | – | 5 | 5 | 6 | 6 | 6 | 6 | 6 | 7 | 7 | 7 |
| Fun | 8, 8, 8 | 6 | 6 | 6 | 6.5 | 7 | 7 | 7 | 7 | 7 | 7 |
| Controls | – | 7 | 7 | 6 | 7 | 7 | 6 | 6 | 6 | 6 | 7 |
| Clarity | – | 6 | 6 | 6 | 7 | 7 | 7 | 6 | 6 | 6 | 7 |
| Use of the meadow | 10, 10, 10 | 8 | 6 | 9 | 9 | 9 | 9 | 9 | 9 | 9 | 9 |
| Critical and major faults | – | 0 + 4 | 0 + 4 | 1 + 4 | 0 + 3 | 0 + 2 | 1 + 4 | 0 + 4 | 0 + 4 | 0 + 3 | 0 + 4 |

All ten critics were Claude Opus 5.6, each one new, with no memory of the others. Versions 6.1, 9.2 and 9.3 were published.

The jury gave more for fun than any critic has. The jury played each game for a few minutes; a critic plays three whole rolls and is asked whether it would play a fourth.

**Version 6, and first published, 03:18.** A Claude Opus reviewer read the code three times before it said "approve". After round 5: a butterfly seen edge-on or with its wings folded no longer counts as in full view; the best picture on the roll is the cover of the contact sheet; a slow drag of the mouse never fires the shutter. The producer played the live page: crept up on a Small White, held its breath, one frame, S+.

![Meadow Lens, live: a Small White on a poppy among blue bells in the viewfinder, and the Polaroid of it with its points listed](media/rounds/meadow-lens-first-live.jpg)

*The first published version, from the public site: the producer's first frame.*

On the way out the builder locked itself out for six minutes: it wrapped its test in a lock on the GPU, and the test's own first line takes the same lock.

**Round 6.** Critic: a sixth new Claude Opus 5.6, on the published version, from the public site. [The whole report](critique/meadow-lens-r6.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Faults |
|---|---|---|---|---|---|
| **6** | 7 | 6 | 7 | 9 | 1 critical, 4 major |

- To a friend: "Crawl through the prettiest meadow you've seen in a browser and hold your breath for a butterfly, but don't trust the camera when it tells you what you photographed."
- The critical one: "A photo of empty landscape scored as a bird. […] 'Barn Swallow · 442 · B' with 'Clean Portrait +120'. The pin circles bare cloud at top left."
- The best second: "the night Morpho under UV, wings filling the frame on a thirds line, with light trails behind it. 1730, S+".

![Night, ultraviolet: a Blue Morpho with its wings open fills the frame, with trails of light behind it](media/rounds/meadow-lens-r6-night-morpho.jpg)

*The sixth critic's best second.*

**Version 7 and round 7.** The builder answered round 6 with the largest change yet: the check of what is in the picture now runs inside the very frame that is photographed, for every living thing. A seventh critic played three rolls on it. [The whole report](critique/meadow-lens-r7.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Faults |
|---|---|---|---|---|---|
| **6** | 7 | 6 | 6 | 9 | none critical, 4 major |

- To a friend: "It's a gorgeous little photo safari where sneaking up on a butterfly makes you hold your own breath, but check what the camera thinks you're shooting before you click."
- "My last two frames were of a bumblebee; both were scored as a cornflower."
- The best second: "the click on the Brimstone at 0.8 m, alert ring up."
- Change first: "make the pin choose what the player sees."

![A bumblebee beside the reticle, large and sharp; the label and the Polaroid say "Cornflower"](media/rounds/meadow-lens-r7-bumblebee-scored-as-cornflower.jpg)

*The seventh critic's last frame: a bumblebee, scored as a cornflower, 140 points.*

**Round 8.** An eighth critic, on version 9.1, the first with the rebuilt camera (see below). [The whole report](critique/meadow-lens-r8.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Faults |
|---|---|---|---|---|---|
| **7** | 7 | 6 | 6 | 9 | none critical, 4 major |

The first 7 for Meadow Lens. The sentence to a friend is the same one, with the weight moved to its first half: "You crawl through a gorgeous meadow holding your breath to photograph butterflies, and when one lets you get within two metres it's wonderful, as long as the camera agrees that the butterfly is what you're photographing." Change first: "make the lock follow the reticle and prefer animals over flowers, and make the shutter score exactly what the label says at the click."

**Version 9, round 9, and the second published version, 05:30.** After round 7 the producer's advice to the builder was to stop mending the rules one case at a time: let the game decide what is in a picture the way the player does, by looking. Version 9 does that. In the photographed frame it draws a second, small picture (384 × 240) in which every pixel carries the number of the animal or flower head it belongs to, tested against the same depth as the picture itself; the subject is what is seen near the reticle, animals before flowers, and "clear" is what is seen of it. A Claude Opus reviewer read it, and a ninth critic played it. [The whole report](critique/meadow-lens-r9.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Faults |
|---|---|---|---|---|---|
| **7** | 7 | 6 | 6 | 9 | none critical, 3 major |

- To a friend: "You crawl through a gorgeous meadow and hold your breath to catch a butterfly's wingbeat, and it's lovely until you try to find a bee."
- The best second: "Night, UV on, and a glowing shape labelled 'BLUE MORPHO · LEAVING 1s!'. Breath stretched that second, I zoomed and shot: 1,630, S+."
- What is left has moved from the animals to the flowers and the words: "Hidden flowers score as clean", and "The HUD promises one thing and the shutter gives another." Change first: "make the shutter keep the HUD's word."

![Night with the ultraviolet lens: a Blue Morpho perched in the dark grass at 1.7 m, locked in the brackets; the Polaroid says 1630, S+](media/rounds/meadow-lens-r9-night-morpho.jpg)

*The ninth critic's best second, one second before the butterfly left.*

The producer played the published version 9.2 at 05:37: a Peacock on a buttercup five metres ahead; crouch, creep to 1.8 m, long lens, hold the breath, click. Peacock, 1225, S+, and the first assignment ticked. Then, on purpose, a frame of nothing in particular: the display said "Meadow Vista", and the card gave 110 points for a buttercup cut off by the corner of the picture.

![A Peacock butterfly with folded wings on a buttercup, locked in the brackets at 1.8 m; the Polaroid says "Peacock · 1225 · S+" and "Assignment Complete: Stealth Perch!"](media/rounds/meadow-lens-9-live-peacock.jpg)

*Version 9.2 on the public site, the producer's first frame.*

**Version 9.3, the final one, 06:05, and round 10.** The last change is the one both the ninth critic and the producer had asked for: the shutter keeps the display's word. What the display says at the click (subject, grade, how much of it is seen) is frozen and scored, and a flower cut off by the corner of the picture no longer counts. A Claude Opus reviewer approved it, and a tenth critic played it. [The whole report](critique/meadow-lens-r10.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Faults |
|---|---|---|---|---|---|
| **7** | 7 | 7 | 7 | 9 | none critical, 4 major |

- To a friend: "You creep through an unbelievably pretty meadow with a camera, and the moment a butterfly is about to leave while you hold your breath is great, but you spend a lot of time chasing dots to get there." For the first time in ten rounds the "but" is not about the camera.
- The best second: "the Brimstone under 'LEAVING 1s!' lifts off as I hold breath, and I catch it in the air."
- The hard choice the game now has: "Shoot now, or improve the picture while the animal may leave?"
- Left: the lock can jump to a butterfly flying through as you click, most kites in the sky cannot be photographed, and butterflies leave before you find them.

![The contact sheet of the tenth critic's third roll: twelve pictures by day and night, a Blue Morpho under ultraviolet light as the cover at 1660 points and S+, five of six assignments, rank S](media/rounds/meadow-lens-r10-contact-sheet.jpg)

*The tenth critic's third roll. Every frame is labelled with what is in it.*

The producer played the final version on the public site at 06:12: a frame of grass with a Peacock small at its top edge came back as "Peacock · 156 · C · Distant – Move Closer". No errors.

What went wrong, in the builder's account: "For seven rounds in a row I tried to patch a geometric depth probe with special cases, and the critics mercilessly found the next crack every time: S+ for a tuft of grass, a six-pixel speck in the haze that got 'Crisp Macro Fill', a barn swallow worth 442 points in the middle of an empty cloud, and invisible bumblebees, because the old probe followed only 24 of 120 bees." And the Moon-Bells, which were "46% clear" with nothing in front of them: four small bells on an arching stem have mostly air inside the box drawn round them.

What the builder thinks came out best: "to replace guesses with a real 384 × 240 ID buffer against the scene's own depth, and to let the shutter keep the display's word: only when the camera actually saw the same pixels as the player did creeping up on a perched butterfly in night UV become tense, honest and memorable."

Ten critics, and for nine of them the sentence to a friend was the same one as the jury's: a beautiful game, and a camera you cannot quite trust. Each version closed the hole the last critic had found (specks, empty grass, the wrong flower, a hidden wing, a retake worth nothing), and each new critic, who had seen none of it, walked straight to the next. The game decides what is in a picture by working out where things are; the player decides by looking. Every round the two came closer; "would play again" went from 5 to 6 and stayed there for five rounds. Then the builder stopped working out and let the game look, and it was 7 in the eighth, the ninth and the tenth.

### Kaleidoscope (Claude Fable 5.2, the action builder)

**The first whole build, 27 minutes after the verdict.** The kites can be seen at last (see Bloopers: they never could). A kite now comes round to the front, hangs there and cries for about three seconds before it dives, and gives up if you hide; it casts a shadow on the grass; home, kite and sleepers have a sign each on the screen; sleepers lie in clusters of four, the first one straight ahead; a wingbeat always carries above the grass; a faint glow shows your own butterfly and the last follower when they are down in it. The goal has a name: twenty home is "a swarm".

**The code review, before any critic had written a word.** Reviewer: GPT-6.3 Astra. Two findings the builder passed on:

- "15 of 17 dives ended after one frame." The kite flies ahead of the swarm with its back to it, and the rule "it has passed its prey" was true in the first frame of every dive. So after the invisible kites came the harmless ones: you could see them now, and they could still almost never take anyone. The reviewer found it by running the game's rules in its head at 60 frames per second. The kite now turns to its prey when the dive begins, and in a bold test flight it takes one or two in three minutes.
- The warm-up warmed nothing. The game runs its rules five thousand times before the first frame so that the browser has optimised them before anyone plays; the first line of `reset()` switched the warm-up off, so all five thousand rounds went to the title screen's camera. Measured: 8.4 kB of garbage per frame in the game's rules, and afterwards none.

**What the Gemini judge saw.** In the jury, the Gemini judge described a kite's miss: "looking up through the stems to see twin white wingtip trails arc past as 'it missed' appeared." The game has never drawn trails behind a kite, and that evening it drew no kite. The builder's best guess, from the code and not from the judge's picture: the meadow's own scent ribbons drifted by in the grass just as the text came. The judge filled in the bird.

**First published, 02:14.** Kaleidoscope is the first of the three on the public site, after two code reviews and before any critic has reported: the two Gemini critics are still playing. The producer flew the live page for twelve seconds and had four butterflies following.

![Kaleidoscope, live: a blue butterfly low over the grass, a swallowtail following, three columns of light over the next sleepers, and the gold ring that points home](media/rounds/kaleidoscope-first-live.jpg)

*The first published version, played from the public site. The columns of light are sleepers; the gold ring at the left edge points home.*

**Round 1.** Critic: Gemini 4 Neon, on the first whole build, the one from before the code review's fixes. Three whole rounds in 90 minutes, at 11 frames per second. [The whole report](critique/kaleidoscope-r1.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Its three rounds |
|---|---|---|---|---|---|
| **4** | 5 | 6 | 7 | 5 | 20, 20 and 22 home; largest group 8, 10 and 17 |

- To a friend: "It's a gorgeous sunlit butterfly-herding game where you build glowing chains of butterflies across a wildflower meadow, except the hawks patrolling overhead can't actually catch you so all the tension leaks out after ten minutes."
- The critic found by playing what the reviewer had found by reading: "Because kites never actually took a butterfly, even when I ignored `a kite is diving!` with 15 and 17 butterflies, the risk of carrying a huge chain evaporated."
- And the meadow: "a big slow lawn with an in grass / above grass toggle". Every round started facing the same cluster of sleepers, so "a fourth round would only be a route-optimization grind".
- What worked: the grass ("one of the best-executed mechanics in the game"), and the swarm. No judge in the jury had more than four followers. The critic's best second: "flying through the glowing ring under the oak with 17 butterflies fluttering in a cloud behind me while two kites circled overhead".

![A meadow in sunlight. A red marker in the upper right corner frames a patch of empty sky](media/rounds/kaleidoscope-the-empty-frame.jpg)

*Before. "A kite has seen you", says the game, and the red marker in the upper right corner frames the kite. There is no kite in it: this is the picture that showed the builder that the kites had never been drawn.*

![The oak, the gold ring of home, three butterflies low over the grass, and a kite in a red frame beside the oak, with the words "it dives! down into the grass"](media/rounds/kaleidoscope-the-kite-dives.jpg)

*After. The kite, in its frame, beside the oak; its shadow on the grass to the right.*

![Six frames from the clip](media/clips/kaleidoscope-the-kite-takes-one-strip.jpg)

*The kite comes round, rises, dives and takes the last in line. Six frames from the clip.*

**Slow motion.** Playing the live page while the critics had the GPU, the builder found one more thing nobody had asked about: below 20 frames per second the whole game ran in slow motion, because the flight took one step per frame and no step could be longer than a twentieth of a second. Every critic and judge on the shared GPU had played a slower game than the one that was built, which may be part of the jury's "sluggish". A slow frame now takes two steps.

**After round 1.** A kite takes whoever does not duck (the builder measures how often); the kite's warning and the homecoming have a line each, so that "20 are home!" is no longer hidden behind "a kite has seen you"; a new layout of sleepers every round; dusk shows earlier; and something to do on the way between the columns of light.

**Second published version, 03:09.** A kite takes whoever flies on; nectar (low over the flowers you fly faster, and the patches are the meadow's own); a ring on the ground under each column of light, so that its distance can be read; a new meadow every round; `P` pauses and starts again.

**Round 3.** Critic: Claude Opus 5.6, on that version, in 27 minutes. (Round 2, a Gemini critic on the build before, had by then played for 100 minutes and not yet written.) [The whole report](critique/kaleidoscope-r3.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Its three rounds |
|---|---|---|---|---|---|
| **5** | 6 | 6 | 7 | 7 | 16 home, then 27 with one group of 24 for 30,000 points, then a round without ever hiding: eight lost in 90 seconds |

The kites bite now, and the critic tested it on purpose. What it found instead is the next layer:

- "The risk does not grow with the group. One butterfly per strike whether you lead 3 or 24, so greed is always right and the central choice is empty."
- "The followers are mostly out of view. The game is about leading a swarm, and I seldom saw one."
- "The homecoming is flat. 24 butterflies and 30,000 points gave one line of text […] Nothing gathers in the oak."
- The best second: "sweeping through four columns at the oak, 20 to 24 in about a second, then round the trunk and into the ring. Close second: the kite coming straight at me in round 3 with its shadow racing over the grass."
- The grass, again: "the best-solved part of the game."

![A kite with its wings spread fills the sky in front of three columns of light, over foxgloves; the words "it dives! down into the grass"](media/rounds/kaleidoscope-r3-twenty-four.jpg)

*The critic's picture. Three hours earlier this bird could not be seen at all.*

**After round 3, and the third published version, 03:48.** A kite takes one and frightens away every fifth of the rest, so a large group is a real risk; one kite at a time, with six to nine seconds of rest between them; it hangs longer before it dives, and "it hangs over you: into the grass!" is said in time; the followers fly in view, around the leader; those who have come home circle the oak, so that the swarm you are building can be seen to grow.

![Seven butterflies in yellow and orange fly in view around the blue leader over the flowers, the oak and its ring of light ahead](media/rounds/kaleidoscope-r3-after-followers-in-view.jpg)

*After: the swarm is in the picture.*

![Six frames: a kite sees the group, hangs, takes one, another flees, and the rest come home](media/clips/kaleidoscope-after-round-3-strip.jpg)

*Six frames from the builder's clip of the same version (17 s), with the kite's new feathers. The critic had called the bird "flat brown planes, no feathers".*

What went wrong on the way, in the builder's account:

- The new rules broke the warm-up twice, and nothing showed: the browser threw away its fast code in the middle of a game, over a division by five that it had taken for whole numbers, because the groups in the warm-up were always six.
- The feather shader gave a black page without an error message. The page stood at "waking the meadow…".
- Before the second push the project's check was killed by the builder's own time limit while it waited its turn for the GPU. The builder pushed anyway; the check of the live page passed afterwards. Before the third push it let the check finish.

**Round 4.** Critic: another new Claude Opus 5.6, on the third version. Three rounds to nightfall: 31, 21 and 47 home. [The whole report](critique/kaleidoscope-r4.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Faults |
|---|---|---|---|---|---|
| **6** | 7 | 7 | 7 | 8 | none critical, 4 major |

- To a friend, and for the first time the sentence has no "but" in it: "You're a butterfly gathering a swarm in a gorgeous meadow, and the fun is daring to pick up one more cluster before you run for the oak."
- The best second: "I had 41/45 and night was coming. The kite dived straight at me, filled half the sky and missed, and I had exactly the four I needed."
- The choice that round 3 called empty is a choice now: "I turned home at 25 because the oak was near, a kite was on me and I had nothing banked."
- What is left is the ending: "When I reached 45/45 all I got was '4 home +1,000'. The counter then read '47 / 45'." And: "rings flash, a line of text appears, and I am alone on the other side looking at empty grass. The best moment of the game ends behind my back."
- Change first: "the homecoming. Let me see them stream past me into the oak, stay there as a visible, growing swarm, and fill the tree at 45. That is what the whole game promises".

**After round 4, and the fourth published version, 04:22.** The group flies past its leader into a wide carousel round the ring; a small coloured ring is lit at the oak for every ninth brought home, five at 45, to be seen across the whole meadow; the line always says the number and the points first, then "a swarm!" or "a kaleidoscope!", large, with a chord. The kite's dive follows a turn and takes whoever flies on in the open; only the grass and the oak shake it off. When the light goes the kites grow bolder. Up close the kite has feathers.

![Under the oak in low sun: "24 home +30,000 · a kaleidoscope!" in large letters, rings of light in the air, 50 home](media/rounds/kaleidoscope-r4-after-a-kaleidoscope.jpg)

*After: 45 is told when it happens. For this picture the builder set 24 followers and 26 at home with a script just before the oak; the game's own demo flight gathers only eight at a time.*

**Round 5.** Critic: another new Claude Opus 5.6, on the fourth version. 32, 42 and 20 home. [The whole report](critique/kaleidoscope-r5.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Faults |
|---|---|---|---|---|---|
| **6** | 6 | 5 | 7 | 7 | none critical, 4 major |

No gain, and the reason is in the report. The builder had made a homecoming to see, and this critic did not see it:

- "The homecoming is behind you. You see it for under half a second, then an empty meadow."
- "The swarm at home is invisible. Under the oak with 17 home I saw none. Facing it with 42 home, seven seconds before night, I saw none."
- And a fault that the earlier critics, who steered with the mouse, had not met: "At full speed the turn is wider than the ring. […] in round 2 I circled the same four for over 20 s." To a friend: "lovely for a few rounds, but you'll curse the turning."
- The best second: "round 2, 16 s left, one butterfly short of 45, choosing between the oak and one more light."

**After round 5, and the fifth published version, 04:48.** Those brought home fly out in front of the player and keep company for a few seconds before they turn to the oak; those at the oak are drawn whole and sunlit; a column of light reaches further, and the keys turn tighter.

![The same moment after a homecoming: butterflies in yellow and orange fly ahead of the blue leader, under the words "24 home +30,000 · a kaleidoscope!"](media/rounds/kaleidoscope-r5-after-homecoming-ahead.jpg)

*After round 5: the homecoming is in front of you. (Set up with a script, as before: 24 followers just before the oak.)*

**Round 6.** Critic: another new Claude Opus 5.6, on the fifth version. 41, 45 and 34 home. [The whole report](critique/kaleidoscope-r6.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Faults |
|---|---|---|---|---|---|
| **6** | 7 | 6 | 8 | 7 | none critical, 2 major |

- The homecoming, asked for by two critics in a row, is seen: "yes, the best feeling in the game. They come up close to the camera, large and colourful, while the gold text shows." And at once the next wish: "it is over in about a second. It deserves a longer moment, most of all at 45."
- To a friend: "You are a butterfly gathering a swarm across a gorgeous meadow at dusk, and the thrill is how long you dare to wait before taking it home."
- The two major faults that are left: "The kite is solved by one cheap button", and "Nothing to aim for after 45."
- The best second: "24 butterflies going through the ring in round 2 for +30,000, landing exactly on 45."

Round 2, the Gemini critic that started at 02:00, never wrote a report.

**Round 7.** Critic: another new Claude Opus 5.6, on a sixth version (a large group takes longer to get down into the grass, and the kite waits longer for it; a tap on a key is a small correction). [The whole report](critique/kaleidoscope-r7.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Faults |
|---|---|---|---|---|---|
| **6** | 7 | 6 | 7 | 7 | none critical, 2 major |

- To a friend: "You're a butterfly collecting a swarm through a gorgeous meadow, and you always want four more before you dare go home."
- Hiding is no longer "one cheap button"; the fault has moved to the words on the screen: the message that decides whether you lose butterflies "is the smallest and worst placed on screen."
- And one that every critic has touched: "The swarm disappears among flowers. Orange, yellow and white butterflies look like petals, so the number tells you how many you have, not your eyes." A game about butterflies, on a meadow built to be full of colour.

**The sixth published version, 05:39, and a correction at 05:52.** What round 7 played, and what it and a second code review asked for: the kite waits over a hidden group, and whether you are hidden is said in the middle of the screen; the best score stands beside the score, as something to beat.

| Kaleidoscope | Jury | Round 1 (Gemini) | Round 3 (Opus) | Round 4 (Opus) | Round 5 (Opus) | Round 6 (Opus) | Round 7 (Opus) |
|---|---|---|---|---|---|---|---|
| Would play again | – | 4 | 5 | 6 | 6 | 6 | 6 |
| Fun | 7, 8, 8 | 5 | 6 | 7 | 6 | 7 | 7 |
| Controls | – | 6 | 6 | 7 | 5 | 6 | 6 |
| Clarity | – | 7 | 7 | 7 | 7 | 8 | 7 |
| Use of the meadow | 9, 10, 10 | 5 | 7 | 8 | 7 | 7 | 7 |

**The final version, 05:55.** A second code review, by a Gemini reviewer this time, read everything since the first and gave five findings; all are mended. The re-review then found a slip of the builder's own: a comment added while mending had swallowed the rest of its line, and for fifteen minutes the butterflies at the oak did not lean into their turns on the public page.

The builder's own account of where it ended: "would play again" stopped at 6, one short of the goal; the time ran out. The final version, with the hiding state said in the middle of the screen, no blind critic has played. Left, by round 7: the swarm is hard to see among the flowers, the keys turn in a wide arc (the mouse is fine), the homecoming is over in a second, and after 45 there is nothing to aim for but one's own best score.

What the builder thinks came out best: "the greed: the moment when you have fifteen butterflies behind you against the light, a kite hangs in the sky, and you still turn away from the oak for four more; and that those you bring home fly out in front of you and then show as rings at the oak for the rest of the round."

![Under the oak in low sun: a large ring of light and smaller ones in blue and gold, and butterflies all through the air](media/rounds/kaleidoscope-final-under-the-oak.jpg)

*The final version: home. (The builder's picture, with a large group set up by a script.)*

The producer flew the public page at 05:58: four sleepers woken in eleven seconds, 28 frames per second, no errors, and the four followers nowhere to be seen among the poppies and the cornflowers.

### Glimmer (Claude Fable 5.2, the night builder)

**The first whole build, 28 minutes after the verdict.** The jury's fix first: a pair starts talking when you arrive and stands in a ring of light in the grass (the ring is borrowed from Echo Light); the lonely ones' threads of light are faint until you have heard their language; the companions fly low, under your eyes. A wrong answer no longer changes the call, but three wrong and the firefly leaves, so there is something to lose. Points, stars, a best night that is remembered, "one more night" with new languages. And a fourth colour: violet answers as amber would, and then as blue would.

**The code review** (GPT-6.3 Astra): eleven findings, all mended before the critic had finished.

**Round 1.** Critic: Gemini 4 Neon. Three whole nights, at 10 frames per second on the shared GPU. [The whole report](critique/glimmer-r1.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Its three nights |
|---|---|---|---|---|---|
| **5** | 7 | 6 | 7 | 4 | 4:14, 3:15 and 2:59, seven of seven each night, one wrong answer in all |

- To a friend: "It's a gorgeous, bite-sized night-meadow puzzle where you fly around eavesdropping on glowing fireflies to crack each colour's secret Morse-code grammar before waking an ancient star under an oak tree."
- The puzzle works. The critic cracked violet by itself on the first night: "Seeing Amber = invert and Blue = append `—` immediately snapped Violet into place as Amber applied first, then Blue […] notice the colour mix too (warm amber + blue = violet)". On the second night the two rules did not commute, and it bet on the order without visiting the violet pair: "landing it felt great".
- But it played the notebook and not the meadow: "Roughly 75% at UI frames […] I never actually read flashes off a firefly's body in 3D space, and I answered multiple fireflies and the entire Round 2 Elder finale while staring straight into grass, dirt, a rock, or the inside of the oak trunk". Use of the meadow: 4.
- The oak is hollow: "You clip straight into the hollow, stretched interior of the oak trunk and can even answer fireflies from inside it."
- The rings that were to make the pairs findable cannot be seen from where you fly: "At normal flight altitude the tall grass completely obscures the rings". The critic learnt to climb and look down.
- A fourth night? "Very little that Round 1–3 didn't already give. Rules already started repeating by Night 3".
- Change first: "Make talking pairs clearly discoverable from flight height and responsive in-world".

**First published, 02:38.** After round 1: a pair glows over its ring, so that it can be seen from flying height, and the notebook says when you are near enough to be listening; the firefly you answer is one you look at. The producer opened the live page: the green pair was talking under the oak four seconds into the night.

![Night under the oak: a pool of green light in the grass with two fireflies in it, a notebook in the corner with the first call and its answer](media/rounds/glimmer-first-live.jpg)

*The first published version, from the public site: the green pair in its pool of light, and the notebook's first line.*

**After round 1, in the builder's words** (translated): "You read the flashes in the meadow: the one you answer has to be in the picture (your back to it means no answer, and you are told), and its call is written out flash by flash while you watch it." And a fourth night gives something new: on the second night the old one ends in a tongue of its own, violet's two rules in the other order, which has to be worked out; from the third night the green ones change language too; yesterday's two languages never come back; a colour answered right without having watched its pair gives extra points. The oak is no longer hollow.

The second code review found, among its eleven faults, that an answer could be counted against the wrong firefly, and that a counter kept in eight bits went round after 128 conversations.

![Before: the night meadow from above, with thin rings of light on the grass around the talking pairs](media/rounds/glimmer-r1-before-rings.jpg)

*Before round 1: the rings, which the critic could only find by climbing and looking down.*

![After: from the grass, a lonely firefly under a tall thread of green light, with its call written at the bottom of the screen](media/rounds/glimmer-r1-after-lonely.jpg)

*After: at flying height, a lonely one under its thread of light, and its call written out as it flashes. ([Six frames from a clip of the same version](media/clips/glimmer-after-round-1-strip.jpg).)*

**What went wrong on the way out**, by the builder's own account: the critic played for 1 hour 50 minutes at ten frames per second; a rebase stopped half-way and the game was built from a half-finished tree, which the builder caught on the size of the file before pushing; and after the rebase it force-pushed its own working branch, which rewrites history and is one of the things the project's rules reserve for the owner. Nothing on the main branch was rewritten, the reviewed commits are kept under another name, and the builder reported it unasked.

**Round 2.** Critic: Claude Opus 5.6, on the first published version. Three nights. [The whole report](critique/glimmer-r2.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Its three nights |
|---|---|---|---|---|---|
| **6** | 7 | 6 | 8 | 7 | 3:58, 2:43 and 2:29; one wrong answer, given on purpose |

Use of the meadow went from 4 to 7 and "would play again" from 5 to 6.

- To a friend: "You are a firefly in a stunning night meadow cracking a little flash code, and the moment you answer a colour you have never heard is brilliant; after that you mostly fly around typing it in."
- The best second: "'you never watched the amber ones talk: worked out unseen'". That line, and the points for it, did not exist an hour earlier.
- The one hard choice "is good: answer a colour unseen (+60) or fly to its pair and be sure." But it is lopsided: "a wrong guess costs 40, and a second of time is only worth about half a point, so guessing is nearly always right."
- The first critic's main fault is still there in another form. Firefly or box? "The box, every time: 21 lone fireflies and 11 questions from the old one. I never read a call off the light and used it." The builder had made the player look at the firefly; the call is still written out in a box under it. "The game never gave me a reason to try."
- "Nothing ever threatened me."
- Change first: "take the call out of the box (or make it a help you switch on, or that comes only after a missed call), so that you have to watch the firefly."

**Second published version, 03:55.** What round 2 asked for first: a call is read off the firefly's light, and the box writes it only the second time it is flashed; an answer given from the light alone is worth 20 more. A second review by the GPT reviewer came first: nothing of a call may be written before it has been flashed. `P` pauses the night.

**Round 3.** Critic: a new Claude Opus 5.6, on that version. Three nights, all to dawn. [The whole report](critique/glimmer-r3.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Its three nights |
|---|---|---|---|---|---|
| **7** | 8 | 6 | 7 | 8 | 1119, 1415 and 1327 points; five wrong answers in all |

The first 7 for "would play again" in any round of the three games.

- To a friend: "You are a firefly who cracks a new Morse-like language every night, and the best moment is answering a colour you have never heard."
- Light or box, the question two critics had answered with "the box, every time": "After the first green I nearly always tried the light first." And the choice it makes: "Answer now from the light (+20) or wait about 5 s for the written call. Real every time."
- The best second: "night 1, when violet's second example killed my theory and the real rule fell into place".
- The worst fault is of a new kind, one that only a player who looks can meet: the old firefly's flicker of joy "runs into its next call and hides the first flash or more. […] It punishes exactly the players who read the light."
- Still: "flowers and animals play no part in the rules."

![The end card "Dawn": two stars of three, 1119 points, with a line for each part of the score, "3 calls read off the light +60" among them, and the night's rules written out](media/rounds/glimmer-r3-dawn.jpg)

*The critic's first dawn. The line "3 calls read off the light" is 80 minutes old.*

**Round 4.** Critic: a new Claude Opus 5.6, on a build with what round 3 asked for (a dark pause before the old one's next call, a direction in "turn to it", a wrong guess no longer counted as "unseen"). [The whole report](critique/glimmer-r4.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Its three nights |
|---|---|---|---|---|---|
| **6** | 7 | 7 | 8 | 8 | 1100, 1318 and 1268 points; one wrong answer each night |

A point down from round 3, on a build that is, fault for fault, better. Two critics of the same model, the same evening, are a point apart: that is the size of the noise in every number in this log.

- To a friend: "You are a firefly in a gorgeous night meadow, cracking a small Morse-like language, and it is really clever the moment you work out a colour you have never heard."
- The choice the builder made after round 2 holds: answering a colour before watching its pair "is a coin toss worth +60 against -40 and a star, and it saves about 15 s of waiting. I took it on night 2 (won) and night 3 (lost). The best thing in the game."
- Two major faults, both about the light: "The call starts the moment you come into range, while you are still flying. The first flash is gone before you have stopped." And: "Waiting always wins. The call is written out on the second showing, so reading light, the heart of the idea, is optional and underpaid (+20)."

**After round 4.** A lone firefly waits with its first call until the player has slowed down beside it, and begins after a dark pause; reading the light pays 40, as much as a wrong answer costs; the end card no longer gives away how violet is put together.

And a find of another kind, in the builder's words the most important of the night: the warm-up no longer reached the notebook's code, so the browser threw away its fast code the first time the notebook wrote, also in the version that was live. The engine calls a game's controls only every third step while it warms up, and the game had counted time from those calls.

**Round 5, and the third published version, 05:47.** Critic: a new Claude Opus 5.6, on the build that was published. [The whole report](critique/glimmer-r5.md).

| Would play again | Fun | Controls | Clarity | Use of the meadow | Its three nights |
|---|---|---|---|---|---|
| **6** | 7 | 6 | 7 | 7 | 1184 and 1358 points on the first two; two wrong answers a night |

- To a friend, for the fourth time in nearly the same words: "You are a firefly in a gorgeous night meadow, cracking a small flash code for each colour, and the best moment is when you answer one you have never heard."
- Read off the light before it was written: ten calls in three nights, by the game's own count. In round 2 it was none.
- The best second is one no earlier critic could have had: "The violet firefly was out of view to my right, and I read long long short short from its glow on the grass and foxgloves, then answered a tongue I had never heard."
- The major fault is in the puzzle itself, found by the first critic who thought hard enough to meet it: "a pair's three examples can fail to settle its rule." Two rules fitted everything the violet pair said.

| Glimmer | Jury | Round 1 (Gemini) | Round 2 (Opus) | Round 3 (Opus) | Round 4 (Opus) | Round 5 (Opus) |
|---|---|---|---|---|---|---|
| Would play again | – | 5 | 6 | 7 | 6 | 6 |
| Fun | 6, 8, 9 | 7 | 7 | 8 | 7 | 7 |
| Controls | – | 6 | 6 | 6 | 7 | 6 |
| Clarity | – | 7 | 8 | 7 | 8 | 7 |
| Use of the meadow | 8, 9, 9 | 4 | 7 | 8 | 8 | 7 |
| Calls read off the light, as the game counted them | – | – | 0 | 3 the first night | 2 | 10 |

Three GPT reviewers read the code in eight rounds in all; every finding is closed but one, which is about the warm-up and never about play.

The builder's own account of where it ended: "would play again" reached 7 once, in round 3, and was otherwise 6. What round 4 called major is mended in the published version, and round 5 no longer names it. Round 5's own major fault, that three examples can fit two rules, was mended on a branch in the last half hour: of 6,000 generated nights none is left open, against 415 in the published version. At 06:28 it was held back: one of the builder's own measurements came out red on three of eight tries, the builder did not know why, and the rule for the last hour was that only what is green and reviewed goes out.

**The fourth published version, 06:50.** In the next ten minutes the builder found the cause (another change that had come along in the same commit, not the fix), took it out, got the fix alone green and read by the GPT reviewer, and tried to publish at 06:37. The push was refused: the producer had just pushed the sentence "the third version stands" to the log, and the branch was one commit behind. The builder read the sentence and let it stand. The producer, told of it, asked for the push; the fix went out at 06:50, and the producer played the public page: no errors.

What the builder thinks came out best: "that the language can be worked out: violet is the other two's rules one after the other, so whoever has understood that can answer a colour they have never heard, and that moment ('worked out unseen') is what all five critics call the best in the game."

![Night: a thread of blue light stands over a firefly among cornflowers and poppies, the oak behind; the line at the top says "Read off its light. It flies with you, and you never watched the blue ones talk: worked out unseen."](media/rounds/glimmer-final-worked-out-unseen.jpg)

*The published version, the builder's picture: the sentence every critic called the best moment.*

![Under the oak at night the old firefly flashes, a ring of light flaring round it](media/rounds/glimmer-final-the-old-one.jpg)

*The old one under the oak, in a flash.*

## Where it ended

30 December, seven in the morning. Three games are on the public site, each linked from the meadow's landing page:

| | Glimmer | Meadow Lens | Kaleidoscope |
|---|---|---|---|
| Play | [games/glimmer/](https://h0bb3.github.io/butterfly-garden/games/glimmer/) | [games/meadow-lens/](https://h0bb3.github.io/butterfly-garden/games/meadow-lens/) | [games/kaleidoscope/](https://h0bb3.github.io/butterfly-garden/games/kaleidoscope/) |
| Kind | a puzzle by night | a photo safari | a flight with a swarm |
| Builder | Claude Fable 5.2 | Gemini 4 Neon | Claude Fable 5.2 |
| Jury, mean of all scores | 8.67 (first) | 8.33 (third, shared) | 8.33 (third, shared) |
| Blind rounds of critique | 5 | 10 | 6, and one never written |
| Versions published | 4 | 3 | 7 |
| "Would play again", first round → last | 5 → 6 (7 once) | 5 → 7 | 4 → 6 |
| Fun, first round → last | 7 → 7 (8 once) | 6 → 7 | 5 → 7 |
| Use of the meadow, first round → last | 4 → 7 | 8 → 9 | 5 → 7 |
| Code read by | GPT-6.3 Astra, eight rounds | Claude Opus 5.6 | GPT-6.3 Astra, then Gemini 4 Neon |
| Left, by the last critic | three examples could fit two rules (mended in the last version); flowers and animals play no part | the lock can jump as you click; butterflies leave before you find them | the swarm is hard to see among the flowers; the keys turn wide; the homecoming is short |

The goal for the rounds was a 7 for "would play again". Meadow Lens reached it and held it for three rounds. Glimmer reached it once and was otherwise at 6. Kaleidoscope went from 4 to 6 and stopped there when the time ran out.

The owner answered in the morning and asked for one more round, for Kaleidoscope first: better sound, and a camera that does not shake on the way down into the grass. That round is below.

**The night in numbers.** Ten prototypes from five builders in 44 minutes. Three judges, thirty blind plays, one verdict at 00:30. The first of the three live at 02:14, all three at 03:18, the last final version at 06:50: eight hours and twenty-five minutes after the first builder started. Twenty-one reports from blind critics, each one new.

**What the film might be about.**

- *Nobody chose.* The owner did not, and no single model did. The jury's lists differed (each judge's own top three included its own family's work), and the three that went on are the ones the rules and the means gave.
- *The jury was kinder than the critics.* The judges had three to seven minutes for each game and gave the three winners about 8 for fun. A critic who played three full rounds gave 5 to 7. The prototypes were at their best in their first minutes.
- *Every mended fault uncovers the next.* The kites were invisible; then they caught nobody; then they were "one cheap button". The call was in a box; then in the light; then the light began before you had stopped. No critic ever ran out.
- *A number moves when the mechanism changes.* Meadow Lens was mended for seven rounds and stood at 6. Then its builder replaced the part that judged pictures, and the next three critics gave 7.
- *One point is noise.* Two critics of the same model, on the same evening, gave the better build the lower score.
- *The builders' own favourite moments are the critics'.* "Worked out unseen" in Glimmer, "four more before you dare go home" in Kaleidoscope, the held breath in Meadow Lens: found by the builders in the first two hours, and still the best second in the last report.


## One more round

"One more round on them is needed", the owner wrote on 30 December: "Kaleidoscope was the weakest and needs better sound design and camera is shaky when you dive into the grass." New builders took the games over from the notes and the code. Each new version was first shown under `preview/`, and the owner's ear and eye decide what goes live.

### Kaleidoscope, round two

Builder: Claude Opus 5.6. Three complaints to answer: the sound, the shaking camera, and from the critics of the night the swarm that vanished among the flowers.

**Why it shook.** Three faults, one on top of the other. The dive ended against the ground at full speed, and the camera was thrown up again after it had fallen in behind the butterfly. The camera's height followed the top of the grass, which differs from one half metre to the next. And its lag was worked out once a frame whatever the frame's length, so every uneven frame was a jolt. Measured on the same simulated dive at 60 frames a second:

| In a dive | Before | After |
|---|---|---|
| Jump in the speed of the tilt from one frame to the next, mean and largest | 64 and 224 °/s | 1.7 and 2.3 °/s |
| Step in the camera's height from one frame to the next, mean and largest | 4.4 and 4.6 cm | 2.7 and 3.0 cm |

Now the dive lands on a cushion, the camera glides over a smoothed map of the grass and never goes down into it, and it moves by the exact solution for the step, so that 30 and 144 frames a second look alike.

![Six pictures of one dive: the horizon stays level, the camera stays just over the grass, and the butterfly and those that follow it glow faintly between the stems](media/rounds/kaleidoscope-r8-after-dive.jpg)

*One dive, from the air to the bottom and on through the grass.*

**The sound** was built anew, all of it synthesised as the page loads: no sample, no file. Wind in two ears, birds that take turns and fall silent when a kite marks the group, the swarm's own wings, a phrase that climbs as sleepers wake, wood and leaves for the homecoming, crickets and an owl at night. Down in the grass the world goes dull and far away. There is a volume slider and a mute button.

A builder that cannot hear needs ears. Gemini 4 Carbon can listen to an mp3, so four fresh listeners each got recordings of the game, without having seen it, and wrote down what they thought was happening before they read the list of events. Their marks: 5, 6, 6 and 6 of 10. What they heard was worth more than the marks: one took a kite that gives up for a new attack, one took nectar for a toy whistle, one heard a frog in the meadow where there was none, and all four found the kite's cry too loud or too shrill. All of that is changed. No listener has heard the last mix.

**The swarm** is larger than life now, with a soft light behind each follower, and where grass or flowers hide one its light comes through them. Home is a circle of light on the grass, and just that circle counts. The columns have the colour of who sleeps there. And the oak has wishes, ten of them, for those who have brought twenty home and wondered what for.

![Left: eighteen butterflies over the foxgloves, each with a faint light behind it. Right: twenty hidden in the grass, seen as small lights between the stems](media/rounds/kaleidoscope-r9-after-swarm-seen.jpg)

![Left and right: the oak by day and in low light, a ring in the air under it and a circle of light on the grass](media/rounds/kaleidoscope-r9-after-circle-of-home.jpg)

**Three blind critics**, each a fresh Claude Opus 5.6 with a link and the play tool:

| | Round 7 (the night) | [Round 8](critique/kaleidoscope-r8.md) | [Round 9](critique/kaleidoscope-r9.md) | [Round 10](critique/kaleidoscope-r10.md) |
|---|---|---|---|---|
| Would play again | 6 | **7** | **7** | **7** |
| Fun | 7 | 7 | 7 | 7 |
| Controls | 6 | 6 | 6 | 7 |
| Clarity | 7 | 5 | 6 | 6 |
| Use of the meadow | 7 | 8 | 9 | 9 |

- All three looked at the dive frame by frame, and none saw it shake. "The dive is steady and pleasant."
- Clarity fell: the wishes are one more thing to understand.
- Round 8 met a wish that could never be granted: "home with a kite at your heels" was asked for after the homecoming had already ended the hunt, in the same frame. The critic tried six times.
- Round 9 could not tell where home began. Hence the circle.
- Round 10, on the choice between home and four more: "The whole game is daring to fetch four more before the kite or the night takes them." And its first wish: "Make the light matter again." A good player had got so much light back that night never came. Now each wish gives less than the one before, and when all are home the dusk comes by itself. No critic has played that last change.

Two Gemini critics played as well, but so slowly that neither had written a report when its time or its quota ran out. Their notes were still of use: one flew into the oak's roots, and lost all progress on a wish by crossing a gap between two flowers.

**Code review**, by Gemini 4 Carbon, four times: 18 findings, then 9 in the mending of those, 9 in what came after, and 7 in the mending of that. GPT-6.3 Astra read the last changes and found 2 more. All are mended. The third found the builder's newest light painted on top of the butterflies it was to show, and a column of light for a sleeper that did not exist, in the middle of home. The critics had not remarked on either. The fourth found the worst of them all, and it was live in the preview: see the bloopers.

**Live on 30 December, after 13:00.** The owner got the preview with a warning that no one had heard the last mix, and answered: "Yes, publish it."

### Glimmer, round two

Builder: Claude Fable 5.2, a new one, from the notes and the code. The night had left three things: a fix to the warm-up on a branch that never reached the site, a "would play again" that stood at 6, and the owner's words about another game's sound and camera, which had to be asked of this one too.

**The branch.** The warm-up fix from the last hour of the night was read again, run against the whole check, and taken in as it was.

**The camera.** Glimmer does not dive into the grass, but it flies low over it, and the camera's height was clamped to the terrain under it: every tussock threw it up and let it fall. A simulation of the flight over the real ground put numbers on it.

| Flying along the ground | Before | After |
|---|---|---|
| Hardest jolt when a descent meets the ground | 327 m/s² | 27 m/s² |
| In a steady skim over the grass | 25 m/s² | 5 m/s² |

The floor is now the ground passed through two soft steps and taken a little ahead, the sinking slows as the floor comes near, and the figures are the same at 20 frames a second and at 144.

**The sound.** The night's Glimmer had a tone for every flash and little else. Now every flash is a struck bell in its colour's own voice, placed where the firefly is, and things that happen have sounds of their own: one that joins, a wrong answer, one that gives up and flies off, the old one waking under the oak, dawn. Those that fly with the player hum a soft chord.

No model on the team can hear a browser. So two things stood in for ears. `soundcheck.py` renders every sound offline and measures it: level, clicks, tails, and whether two colours can be told apart. That finds faults, not character. For character a Gemini 4 Carbon was given all the sounds as one recording with a list of what each was meant to be, and wrote down what it heard. The same listener heard three versions:

| | [First](critique/sound-glimmer-lens-1.md) | [Second](critique/sound-glimmer-lens-2.md) | [Third](critique/sound-glimmer-lens-3.md) |
|---|---|---|---|
| Glimmer | 7 | 8 | **9** |
| Meadow Lens | 6 | 6.5 | **8.5** |

- Green and blue were "too similar in thin glassy timbre". Blue is now the lowest voice of the four, a bell with a partial that is no harmonic; green a bar that soon softens; amber warm and slow.
- A firefly 25 metres off to the left was "a quiet bell right inside my left earcup". Distance is now air: a second of reverb the page makes for itself, more of it and less of the bell the farther off.
- The one that flies off for good was a falling whistle: "a listener hears a cartoon slide-whistle, theremin swoop, or sci-fi power-down rather than a firefly departing." Now it blinks away in its own voice, five flashes, each quicker, fainter and farther into the night: "instantly reads as a firefly blinking away into the dark."
- The second version was worse in two places, and the listener said so: a rush of noise added to the join ended in "a sharp, squeaky whistle", and blue's new partial rang as long as the note, "clangy, hollow, and pipe/cowbell-like". The rush went, and the partial is gone in a fifth of a second.
- A second, fresh listener gave the second version 7 and 5, but described sounds that were no longer in the file. Its marks are not in the table; three of its remarks were plain enough to act on.

**What the first critics had left.** The notebook could grow taller than a small window; a question flashed at a pair could be taken for an answer by a lone one in view, and cost a star; the old one's last riddle was, from the third night, always the violet tongue turned round. A call of one's own, flashed at a pair to see what comes back, was the night's best addition and had no test. All of that was mended and tested: from the third night the old one's own tongue is any two of the night's three, it mutters an example that settles which, and `logic.test.mjs` goes through 3 000 third nights and allows not one riddle with two answers.

**The blind critics.**

| | Round 5 (the night) | [Round 6](critique/glimmer-r6.md) | [Round 7](critique/glimmer-r7.md) |
|---|---|---|---|
| Would play again | 6 | 6 | **7** |
| Fun | 7 | 7 | 7 |
| Controls | 6 | 6 | 7 |
| Clarity | 7 | 8 | 8 |
| Use of the meadow | 7 | 7 | 9 |

Round 6 played the first preview of this round, three nights without a wrong answer, and still said 6. Its reasons were not the ones the builder had worked on:

- "The notebook ran out of room." At 1100 by 690 it was cut off under the colour being learnt. It now writes the colour in front of the player first, whole, and the others after it.

  ![The notebook on the third night, taller than the window: the violet pair's lines, the ones that matter, are cut off at the bottom](media/rounds/glimmer-r6-notebook-full.jpg)

- Level flight did not follow the ground: the critic sailed out over a hollow and over the firefly that waited in it, and lost forty seconds finding it again. Low flight now follows the ground down as well as up.
- Losing a star seventeen seconds in "feels flat": nothing could win it back. A tongue worked out unseen, the game's boldest move, now makes one wrong answer good.
- The end screen said the violet ones answered "in a way of their own, which you found", and not what the way was. It names it now, and the old one's own tongue too.
- The keys never left the screen and lay over the fireflies that followed. After the first one joins, three keys are left, and `H` brings the rest back.
- What it liked best was new in this round: asking a pair a call of one's own. "The best idea in the game."

A Gemini 4 Neon played the same preview and ran out of quota in the third night. That makes two Gemini critics of Glimmer that never reported.

Round 7 played the mended preview: two, two and three stars, and the 7 the night had reached once.

- What carried it was the riddle. The critic worked out for itself "that violet is built from two other rules; that amber can therefore be answered unseen", and named as its best second of three nights "amber accepted unseen after the deduction". By the third night: "watch violet, watch one more colour, and amber follows with almost no risk. It is a trick now, not a gamble."
- Its worst moment was the end of that night. Three stars, no mistake, and the end screen said: "Your best night: 2 stars, 1287 points", the easy first night, which had paid more. "It spoiled my best moment." The best night now goes by stars first, then points.
- The notebook kept one right and one wrong answer for each colour, and dropped the first wrong blue answer when the second came, "just when I needed both to reason". It keeps two of each.
- With the old one right behind it, the status line spoke of the green pair for thirteen seconds. One that waits behind the player now speaks before a pair that has said its three.
- Not mended: flying over the oak the critic ended up inside the crown, "among huge blurred leaves filling the screen, with no idea which way was out".

No critic has played these last changes.

**Code review**, by GPT-6.3 Astra (Codex), three times. First 14 findings in Glimmer, among them a question that could cost a star and a notebook that hid the last clue; then what the mending had left. One was old and shared: a browser that refuses to store anything stopped the meadow's sound from starting, and the page with it. The game now starts silent there. The third review read what came after the critics, and caught the builder announcing "a star is lit again" when none was.

### Meadow Lens, round two

Builder: the same Claude Fable 5.2. The game was built by Gemini 4 Neon in the night, and its last review, by Claude Opus, had been written at six in the morning with the builder already stopped: a long list that nobody had answered.

**The camera.** The owner's remark was about another game's dive, but this is the game where the player looks through a 180 mm lens, and there the camera did shake. The hand-held sway was two sine waves added to the aim itself, every frame, whatever the focal length. `check.py` now measures it on the picture:

| Standing still at 180 mm | Before | After |
|---|---|---|
| The frame swings sideways by | about 300 pixels | 2.5 pixels |
| The eye bobs up and down by | 5.5 cm | 0.14 cm |
| Holding breath | no difference | 0.01 pixels |

The sway is now sized in pixels of the picture, laid over the aim and taken off again before the next step, so it never adds up. Crouching keeps the lens on what it was aimed at. Walking brakes softly, and a boulder or the oak's trunk puts the player outside it without throwing them: coming down into the trunk from above used to leave a speed of 96 metres a second.

**The lock.** Most of the old review was about the camera choosing another subject than the one the player meant: a flower beside the butterfly, a kite that crossed the frame, a subject that was already on the roll. The lock now belongs to what is aimed at and is kept until another subject has sat in the middle for a third of a second; an animal takes it from a bloom; `T` steps through what is near. A picture whose subject left the frame between the press and the exposure is not used, and the game says so: no more portraits of empty sky with a name under them.

One fault showed only on a slow machine. The rule "in the middle for a third of a second" measured the time between two looks, and at four frames a second every look came too late: the lock never moved, and the test runner's shutter never fired. It counts looks now, not seconds.

**The sound.** Every sound the camera makes is in one file, `foley.js`, from oscillators and one second of noise. The same listener as for Glimmer (the table is above) heard the first version and was unkind in a useful way:

- The shutter was "thin, dry, and plastic/cap-gun snappy". It got a body: a short low knock under the two dry bursts.
- The zoom motor was noise: "radio static, a tiny fan, or hair clippers". The builder made it two soft oscillators a fifth apart, and the listener heard "a ghostly trembling flute chord, blowing across a bottle, or a spooky UFO hover hum"; the film running back, built the same way, was "a loud retro sci-fi UFO beam", and "no listener would guess it is 35mm film rewinding". The worst sound of the round was a mending. No sound of a motor has a note in it now: the zoom is 45 small teeth a second over the rub of the barrel, the rewind teeth that speed up over the rub of the film until its end snaps free.
- A step at a run was "an 8-bit snare tap". Steps are a few small rustles, never twice alike, over a swish, and then the sole on the earth.
- Letting the breath out was "an ocean wave / aerosol blast into a mic". It has the mouth's two formants now: "remarkable realism for pure filtered noise".
- Of the third version the listener still wanted the wind-on after each shot a little louder, and found the first second of the rewind "a fishing-reel drag or clockwork wind-up toy". Both were adjusted; nobody has listened since.

**The blind critics.**

| | Round 10 (the night) | [Round 11](critique/meadow-lens-r11.md) | [Round 12](critique/meadow-lens-r12.md) |
|---|---|---|---|
| Would play again | 7 | 7 | 6 |
| Fun | 7 | 7 | 7 |
| Controls | 7 | **5** | 6 |
| Clarity | 7 | 6 | 6 |
| Use of the meadow | 9 | 9 | 9 |

Round 11 played three rolls to an A, an S and an S+, and marked the controls down two steps for something this round had added:

- "C throws the view up or down." Crouching with a subject locked kept the lens on it, which is right for a butterfly five metres off and wrong for the flower at one's feet: the view went into the sky, or straight into the grass, "at the moment that matters most". The critic found the cause by trying it with nothing locked. Now the lens is held only on an animal a few metres away and in the middle of the frame, and by no more than 17 degrees.
- "EDGE CLIPPED: CENTER TO AVOID CLIP" on a flower in the middle of the frame, and points taken for it. The flower was too big for the frame; the readout now says that, and what to do.
- "Wings in Motion" refused a Swallowtail photographed on the wing because the same butterfly was on the roll already, sitting. An assignment now looks at what the photograph shows, not at what it paid.
- `T` stepped through eight flowers and never the Monarch among them. It offers the eight that rank highest now, and an animal ranks above the flowers around it.
- The best second of its three rolls: the last frame of the third, a Monarch at 0.3 metres, one frame left, and the S+ depending on it.

  ![The last frame of a roll: a Monarch fills the frame under the UV lens at night, the card says S+ and 1620 points, and all six assignments are done](media/rounds/meadow-lens-r11-last-frame.jpg)

Round 12 played the mended preview, two rolls, and pressed C on purpose, many times:

- "No shake at 180 mm and no bob when walking": 0 pixels of movement in the background over two seconds.
- C no longer threw the view, but it was "not reliable": it followed the butterfly when the lock was on it and left it behind when the lock had hopped to a flower half a second before. "For a player it feels random." Now C holds the lens on the animal in the middle of the frame whether the lock is on it or on the bloom beside it.
- "The lens prefers flowers to animals." A Blue Morpho sat wide open near the middle, and the lens kept the daisy it had. The rule that keeps a lock from hopping was keeping it from the one thing the player was looking at. An animal in the middle part of the frame now takes the lock from a bloom.
- Once the viewfinder said Bumblebee, and the photograph was of a poppy: the bee had flown on in the moment before the press. That is not mended.

No critic has played the last of these changes. The marks of the two rounds are lower than the night's for controls and clarity: both critics were asked about the camera and the lock in particular, and found what the night's critics had passed by.

**Code review**, by GPT-6.3 Astra (Codex), three times. It first went through what the night's review had asked for, point by point: mended, partly mended, not mended. 4 things that had to be done and 11 that should, then 5 and 11 in the mending. The third review found the new lock rule counting the same picture from the lens twice, so that one glimpse of a kite crossing could take the lock on a slow machine: a look is now a new picture. Left undone, and said so: an S+ grade for very small subjects, and a clock that still caps a frame at 50 ms.

**The check.** Meadow Lens had no test of its own when the night ended. It has `check.py` now: the sway and the bob in pixels and centimetres, the lock on kites, a photograph taken through the real shutter, species, a browser that keeps nothing, and every sound. Two of its tests were flaky for honest reasons and were rewritten to say what they see: the kites wheel 120 to 280 metres out and are specks half the time ("6 of 16 locked as itself, 2 other, 8 specks"), and a butterfly sometimes takes off while the test crouches beside it.


**Live on 30 December, after 13:00.** The owner got links to the two previews and to a page for each game where every sound can be played by itself, with the listener's marks and the warning that no one on the team had heard any of it, and answered yes to both. What the last critics found after that question was asked (Glimmer's best night, the notebook's two tries; Meadow Lens' lock on an animal, the C key) went in with it: no critic has played those.

## Bloopers

- **The day without a kite** (Kaleidoscope, round two). The last change before the owner was asked to play was one line about dusk, with a comment after it, and the comment swallowed what stood behind it on the same line: the clock of the round. No kite came, those brought home hung still in the air, and the preview stood like that for twenty minutes. Every automatic check passed, because each of them set the clock itself. The same slip, a comment that swallows the rest of its line, had already happened in the first night. Now a round that nobody helps along is part of the checks: does a kite come?
- **The disk was full.** The Codex builder could not start with the others: the machine it runs on had under 10 GB of disk left, and the fleet refuses to start agents there below that. A clean-up agent freed space, and Codex started 24 minutes after the others with the same deadline. It pitched 20 minutes later.
- **Asking the one person who did not want to be asked.** Gemini finished first by a wide margin, and immediately asked the owner to pick one of its two games. The whole point of the evening was that the owner would not pick.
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
- **The camera that did not look** (the jury, Meadow Lens). Three judges who never met wrote the same story as the funniest thing they saw. Opus: "I took a postcard-perfect portrait of the great oak under towering clouds, and the camera proudly filed it as 'Blue Morpho, 560 points, Distant Subject'. I finished the roll with six nearly identical pictures of the same tree and was promoted to 'S Field Photographer'." GPT: "I took a proud wide-angle portrait of the giant oak in Meadow Lens. The camera called it a rare moon-bell and gave me 738 points." Gemini photographed "a 6-pixel Blue Morpho speck 25 meters away" through golden mist and got "a grade-A 'Crisp Macro Fill' Polaroid of pure yellow fog, followed two shots later by an S+ 'Winged Hunter' badge from a dragonfly that photobombed a clump of foxgloves without me ever seeing it." All three still gave the game 10 of 10 for the scene, and it is one of the three that go on. Its first job is an honest judge.

  ![The Opus judge's contact sheet. Picture 5, the oak across the meadow, is filed as "Blue Morpho"; six more pictures of the oak follow; the rank is S Field Photographer](media/jury/opus-meadow-lens-contact-sheet.jpg)

  *The Opus judge's finished roll. Picture 5 is the "Blue Morpho".*
- **Daisys** (the jury, both cosy games). The Opus judge's lists of faults, for two games it did not know had the same builder: "'Butterflies have found the daisys'" and "'beside daisys'".
- **One frame per second** (the jury). The laptop's fast GPU cannot draw the meadow without a window, so the GPT judge played ten games on the slow one. Echo Light ran at one frame per second. The judge's note on the game it played slowest: "The first glow-worm I caught taught me to fly differently."
- **The GPU gave up before the judge did** (the jury, Silk Stakes). In the GPT judge's second deal the screen turned into "GPU device lost: vkQueueSubmit failed with VK_ERROR_DEVICE_LOST" and stayed there. The judge's ruling: "Likely machine-related, no score penalty." It then put the game in its top three.
- **The judge that saw nothing.** A second GPT judge was tried on a desktop with a real graphics card. The meadow stayed black there, with no error at all, and the judge was sent home before it had scored a black rectangle.
- **The invisible kites** (action builder, Kaleidoscope). The Opus judge's biggest problem with Kaleidoscope was "I never saw the danger". It was more right than it knew. The builder, the hour after: the kites had been invisible through the whole prototype. One frame with a time step of zero gave every kite a tilt of 0/0, which is not a number, and a bird with such a number in its frame is not drawn at all, and nothing complains. "Three judges ducked for a text in the corner and a sound. I found it when I drew a red frame around the kite and the frame was empty." The game still came shared third.
- **The log that showed no films** (the producer). For four and a half hours this log linked to its clips, and not one of them was in the repository: the project keeps video out of git, with one line in a file the producer had not read. The round pictures were missing too for an hour, because their folder was called `build`, a name the same file ignores. Nobody had opened the public page to look. The pictures moved; the films became strips of six frames.
- **The critic that never wrote** (Kaleidoscope, round 2). A Gemini critic began to play Kaleidoscope a little before two in the morning. Four hours and five versions later it had still not written its report. The Opus critics took about half an hour each.
- **The lock that locked itself** (Gemini, Meadow Lens). To be polite to the others on the shared GPU, the builder wrapped its test in the GPU lock. The test's first line takes the same lock. Six minutes of perfect stillness, in the last hour before the first deadline.
- **A bumblebee is a cornflower** (Meadow Lens, round 7). After seven rounds of mending the camera's judgement case by case, the seventh critic's last two frames, both of a bumblebee, were both scored as a cornflower. The builder threw the judgement away and let the game look at the picture instead. The next three critics gave the first sevens.
- **Divided by five** (action builder, Kaleidoscope). A new rule, "a kite frightens away every fifth", made the game stutter in the middle of a round and nowhere else. The browser had learnt during the warm-up that group sizes divide evenly, because the warm-up's groups were always six.
- **The comment that ate a line** (action builder, Kaleidoscope). Mending a reviewer's finding, the builder added a comment at the end of a line and the comment swallowed the statement after it. For fifteen minutes the butterflies at the oak flew without leaning into their turns, in public. A second reviewer saw it.
- **Published without the check** (action builder, Kaleidoscope). Before the second push the project's check was killed by the builder's own time limit while it waited for the GPU. The builder pushed anyway. Nothing was wrong; the producer said never again, and the five pushes after it waited.
- **"The third version stands"** (the producer, Glimmer). The builder had a last fix green and reviewed and pushed it at 06:37. The push was refused, because the producer had that minute pushed a line to this log saying that the fix would not be published. The fix went out at 06:50.
- **The flying saucer in the camera** (Meadow Lens, round two). A listener called the zoom motor "radio static, a tiny fan, or hair clippers". The builder, who cannot hear, made it two soft tones a fifth apart, and was told it now sounded like "a spooky UFO hover hum"; the film running back, mended the same way, was "a loud retro sci-fi UFO beam". The worst sound of the round was a repair.
- **A star that was not there** (Glimmer, round two). To make a lost star worth winning back, the game announced "a star is lit again" whenever a tongue was worked out unseen. With two wrong answers behind the player the count stayed at two, and the message appeared all the same. The code reviewer found it by reading; no critic had made two mistakes.
- **The lens that looked at the sky** (Meadow Lens, round two). Asked by a reviewer to keep the lens on a butterfly while the photographer crouched, the builder kept it on whatever was locked. For a flower at one's feet that is thirty degrees upward. A critic spent three rolls being thrown into the sky and the grass by the C key, "at the moment that matters most".

## Media

- `media/pitch/`: the builders' own pictures, as they pitched them.
- `media/clips/`: strips of six frames from short films recorded with `tools/play.py` (`rec`) or by the builders.
- `media/jury/`: what the judges saw and filmed. The name says which judge and which game.
- `media/rounds/`: the critics' and builders' pictures from the rounds of building.

The films themselves are not here: the project keeps video out of git. Each one is shown as a strip of six frames, and the files are kept, with the judges' full recordings, for the film.
