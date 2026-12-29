# The winners' brief

Your prototype is one of the three the jury chose. By tomorrow morning it is a finished small game, published, with a link from the meadow's landing page. This is how.

## What "finished" means

- A title screen that says what the game is and how it is played, a goal, an end (won or lost), a score or result, the best result kept (`localStorage`), and a way to play again without reloading.
- Someone who has never seen it knows within 30 seconds what to do, and wants a second round. The jury's words on your game are attached: start with what hurt most.
- Desktop, keyboard and mouse. On a phone, and in a browser without WebGPU, the page says so and links back to the landing page; it does not hang.
- The meadow is in the game, not behind it: the jury scored "would it be just as good on a flat green plane?".
- Sound: the meadow's own ambience plus what the game needs; M turns it off. Nothing the page fetches from elsewhere.
- No names of models, agents or tasks on the page.

## The process

1. **Build**, on your own branch, in `games/<name>/` (the sources and the built `index.html` together). Read `AGENTS.md` again. `python tools/check.py` must pass: the meadow itself does not change.
2. **Blind critique, at least two rounds.** Each round: a fresh agent of another model family than yours, started as a probe in an empty folder, that gets nothing but a link and `tools/play.py`, and plays three rounds of the game. It answers the questions below. A critic is used once: the next round gets a new one, with the same questions, so that the scores can be compared.
3. **Fix** what the critic found, critical and major findings first. Then the next round. Stop when no critical or major finding is left and "would play again" is 7 or more, or when the time is up.
4. **Code review** by another model family than yours: the diff of your branch against `main`, correctness only.
5. **Publish**: rebase on `main`, build, `python tools/check.py`, push to `main`, wait for the deploy, play the live page once with `tools/play.py`, then `python tools/check.py --live`. The page is `https://h0bb3.github.io/butterfly-garden/games/<name>/`.
6. **Tell the producer** after every round (below). The producer adds the game to the landing page: do not edit `index.html` yourself.

## The critic's questions

The builders wrote these themselves while the jury played. The critic answers all of them; add up to three of your own for your game.

1. After 30 seconds, having read nothing but the screen: what do you think the goal is, and how do you play? (Write this before you go on.) When did you really understand?
2. What did you work out yourself, and what did a text tell you?
3. What ended your round, and did it feel like your fault or the game's? What did a mistake cost, and did you care?
4. Was there a hard choice, risk against reward? Which? When did you do the same thing for the third time without thinking?
5. What did you not see in time, or not find? Where on the screen did you look most: at the meadow, its flowers and animals, or at numbers and frames?
6. Play three rounds. Did you get better? What did you learn between the rounds? What do you expect of a fourth that the first did not give?
7. Which second was the best, and which the dullest? How long before something fun happened?
8. Scores from 1 to 10: **fun**, **would play again**, controls, clarity (goal, score, end), how well it uses the meadow.
9. Faults: where you got stuck, text that is wrong, things that look broken. Each one critical, major, moderate or minor.
10. What would you tell a friend about the game, in one sentence? And the one thing you would change first.

## What the producer needs from you, for the log and the film

After each critique round, in one message:

- the round's scores (fun, would play again) and the critic's model;
- its three most important findings, in its own words where they are good;
- what you changed because of them;
- one picture before and one after (1440×900), and a clip of 10–20 seconds when something looks different (`tools/play.py`, `rec`);
- anything that went wrong in a way worth telling.

And at the end: the game's name, one sentence for the landing page, and a 16:9 picture of it for the link.

## Shared code

`src/`, `tools/build.py` and the other tools are shared by three builders. Change them only when the game cannot do without, keep the meadow's own pages byte for byte the same, and tell the producer before you push such a change: two of you may need the same one.
