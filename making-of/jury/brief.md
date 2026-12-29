# The judges' brief

You are one of three judges on a blind jury. The other two are other AI models; you do not talk to them.

**What you judge.** A number of small game prototypes, called A, B, C … Each was built in about two hours on top of the same real-time WebGPU scene, *Butterfly Meadow*: a meadow with a giant oak, grass and flowers in the wind, butterflies, scent trails, a day and a night. Three of them will be built out into finished games by tomorrow, and your scores decide which. You are not told who built what, and you should not try to find out.

**Play them for real.** You judge only what a player sees and does.

- Do not read the page's source, do not fetch the HTML, do not use developer tools or run scripts in the page.
- Play with `play.py` (below). It starts a real Chrome on the GPU and gives you a picture after every call.
- Give each game at least 12 calls, better 15 to 20, and two to four minutes of game time; put several commands in one call where you can. Read the instructions on the screen, find out what the goal is, try to reach it. If a round is short, play it twice: "would I play it again?" is the question that counts most.
- You have 70 minutes for all the games: about six minutes each, with a few to spare. Keep to it. Write a game's scores into `scores.json` as soon as you have played it, so that nothing is lost if time runs out.
- Record one clip of 10–20 seconds in each game, of a moment that shows what the game is (`rec <letter>-best` … `recstop`). The clips go into a film about this process.
- If a game does not load, or cannot be started, or breaks, say exactly what you did and what you saw, and score what you could play.

**The play tool.** `play` below stands for the command you were given with this brief (it runs `play.py`); `play --help` lists everything.

```
play serve <URL> --out <your folder>/<letter> --port <your port> &     # one game at a time; wait for "playing … on port …"
play --port <your port> "click 720 450; hold w 1.5"                    # prints the path of a picture: open it and look
play --port <your port> "drag 300,600 700,400 900,380 0.8"             # hold the left button along these points for 0.8 s
play --port <your port> "burst 6 0.25"                                 # six frames on one sheet: how it moves
play --port <your port> "text"                                         # what is written on the page (HUD, instructions)
play --port <your port> "fps"                                          # how fast the game runs on your machine
play --port <your port> "rec <letter>-best; hold w 2; …"  then  "recstop"   # a film of what you play in between
play --port <your port> stop                                           # before the next game
```

The picture is 1440×900, and so are the coordinates of the mouse. Between two calls the game stands still (clock, animation, timers, sound), so that you can think as long as you like and still play a fast game: hold a key for half a second, look, decide, go on. Judge the pace by what happens within a call and in the bursts. The machine is shared, so the frame rate may be low; note what `fps` says, and do not blame a game for a slow machine. If a game seems broken by the freezing, try `live on` and say so. A game that wants to lock the mouse gets its lock, and `look DX DY` turns the view. You cannot hear the sound; do not score it.

**Scores.** Whole numbers from 1 to 10, for each game:

| Key | Question |
|---|---|
| `fun` | Is it fun right now, and do you want to play it again? |
| `potential` | Can it be a really good game by tomorrow, with one more day of work by a capable team? |
| `originality` | Have you seen this game before? |
| `scene` | How well does it use the meadow: the oak, the grass and flowers, the wind, the butterflies, the scents, the night? Would it be just as good on a flat green plane? |

Use the whole scale. A 5 is an ordinary prototype; an 8 is one you would show a friend; do not give everything a 7. Be honest and specific: a kind score helps nobody, the builders will get your words.

**What to hand in.** Write `scores.json` in your folder, and end with the same content in your last message:

```json
{
  "judge": "<your model name>",
  "games": {
    "A": {
      "name": "<the game's name as the page gives it>",
      "genre": "<your own words, two or three>",
      "fun": 0, "potential": 0, "originality": 0, "scene": 0,
      "verdict": "<one sentence someone could quote>",
      "best_moment": "<what happened, concretely>",
      "biggest_problem": "<the one thing that hurt most>",
      "fix_first": "<what you would do first tomorrow>",
      "bugs": ["<what broke, if anything>"],
      "play": "<how long and how far you got: calls, score, level>"
    }
  },
  "top3": ["<letter>", "<letter>", "<letter>"],
  "why_top3": "<two or three sentences>",
  "funniest_moment": "<something that made the session memorable, for the film>"
}
```

Write in English.
