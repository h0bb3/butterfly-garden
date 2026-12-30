*Round 1 on Kaleidoscope, the first whole build (before the code review's fixes). The critic: Gemini 4 Neon, fresh, in an empty folder, with a link and the play tool. Three rounds, 90 minutes. Its report, as it wrote it; the names in backticks are its own pictures.*

# Critique — Kaleidoscope (r1)

Recorded clip: `shots/best.mp4` (18.0 s, 294 frames — Round 2: waking the 10th sleeper butterfly, diving into the foxgloves and poppies as a kite stoops overhead, rising back out, racing a diving kite back to the oak, and banking `10 home +5,500` through the glowing ring).

## 1. After 30 seconds, having read nothing but the screen: what do you think the goal is, and how do you play? When did you really understand?

**Written at 30 seconds (Round 1, 0/20 home, 4 butterflies following):**
- **Goal:** Wake sleeping butterflies by flying through their vertical golden columns of light so they trail behind you, then lead them back through the glowing ring of light under the big oak tree before the `daylight` bar at top-center empties. Top-left reads `0 / 20` ("20 make a swarm") and `0 points`; bringing a larger group at once multiplies points sharply (`1` = `100`, `3` = `600`, `4` = `1,000`). Avoid patrolling kites—when one spots you (`a kite has seen you` plus a red diamond marker), dive into the grass or shelter under the oak canopy until `it lost sight of you`, or it will take the last butterfly in your line.
- **How to play:** Hold `Space` (or left mouse) to beat wings, move forward, climb, and rise out of the grass; release to glide; hold `Shift` (or right mouse) to dive into the grass and hide (`hidden` appears top-right and a blue glow marks your butterfly through the stems); steer with `A`/`D`, arrows, or mouse. Screen-edge icons point toward sleepers (`✦`) and the oak (`O`).
- **Still unclear at 30 seconds:** Whether entering the oak canopy is enough to bank or you must pass directly through the ring plane (I flew right under the oak next to the ring at ~28 s, became `hidden`, and didn't bank my 4 butterflies); whether mouse pitch steers vertically or flight altitude is strictly `Space`/`Shift`; what the glowing colored ribbon currents over the flowers do; what a kite strike actually looks like and costs; and whether hitting `20 / 20` ends the round early.

**When I really understood:**
- **Banking & scoring (~45 s, Round 1):** Passing directly through the glowing ring triggered an expanding golden shockwave and banked `6 / 20` for `2,100` points (confirming the triangular scoring formula $n(n+1)/2 \times 100$). Reaching `20 / 20` near the end of Round 1 clarified that the round continues until nightfall (`20 are home! Every one after counts too`), and the end screen revealed the higher tier (`45 make a kaleidoscope`).
- **Vertical flight (~5 s into Round 2):** Pitching up with the mouse (`look 0 -150`) revealed that mouse Y controls flight pitch and does *not* auto-level—holding `Space` while pitched up climbed high above the meadow and flew right over both sleeper columns and the oak ring without triggering them.
- **The real truth about kites (mid–Round 2):** After deliberately staying in open air during multiple active dives (`a kite is diving!` / `it dives! down into the grass`), seeing `it missed` repeatedly, and still losing 0 butterflies even while gliding untouched or circling directly under a kite's shadow in Round 3, I understood that the predator threat is effectively broken/toothless.

## 2. What did you work out yourself, and what did a text tell you?

**Told by text:**
- The title screen spelled out nearly the entire ruleset upfront: wake sleepers in columns of light, lead them home to the ring under the oak before night, `20 make a swarm`, big groups score far more than small ones, kites take the last in line, and grass + oak hide you—plus the full control table and icon legend (`✦`, `O`, red chevron).
- Live HUD/toast text told me exact group value (`worth 1,000 at the oak`, `worth 12,000 at the oak`), stealth state (`hidden`), kite state (`a kite has seen you`, `a kite is diving!`, `it dives! down into the grass`, `it lost sight of you`, `it missed`), countdown urgency (`night is coming`), and round-end tiers (`a swarm (45 make a kaleidoscope)`).

**Worked out myself:**
- That scoring follows $n(n+1)/2 \times 100$, so a single group of 17 (`15,300`) is worth nearly twice as much as three deliveries totaling 20 (`6 + 8 + 6 = 7,800`).
- That you must fly *through* the ring itself, not merely enter the oak's shade, and that from certain approaches the oak trunk partially blocks the ring.
- That vertical mouse pitch persists without auto-leveling, letting you climb high to scout the meadow—or accidentally sail right over sleeper pillars and the oak ring—and that skimming low in the grass tips noticeably slows forward speed compared to cruising slightly above the flowers.
- That diving into the grass with `Shift` still carries you forward (you can even scoop sleeper columns while diving) and you can steer down in the grass.
- That kites almost never (in my 3 rounds, *never*) connect on a dive against a moving—or even gently gliding—butterfly, making hiding optional.
- That `P` only opens the pause overlay and does not close it again.

## 3. What ended your round, and did it feel like your fault or the game's? What did a mistake cost, and did you care?

Every single round ended the same way: the 3-minute `daylight` timer ran out (`Night has fallen. They are home.`), leaving whatever butterflies were still trailing behind me unbanked (2 in Round 1, 3 in Round 2, 0 in Round 3).

That ending felt fair enough structurally—a fixed-length day—except for two things that felt like the game's fault:
1. The sky stays bright midday blue through almost the entire `night is coming` warning and only darkens in the final few seconds, so the world itself barely communicates how little time is left; you have to stare at the top bar.
2. Slow flight speed (at ~11 fps on this setup) and deceptive depth perception on the glowing columns meant misjudging a pillar's distance or overshooting the oak ring by a hair cost 8–12 seconds of turning and commuting, which in Rounds 1 and 2 stranded 2–3 butterflies outside the oak at nightfall.

**What a mistake cost, and whether I cared:**
- **Ignoring a kite:** Cost literally nothing. Across three full rounds and 15+ kite encounters—including staying high in open sky with 8, 11, 15, and 17 followers—I lost **0 butterflies**. After Round 2, I stopped caring about kites entirely.
- **Misjudging a pillar or turning early:** Cost 5–10 seconds of boring slow turnaround. Mildly annoying, not dramatic.
- **Missing the oak ring on approach:** Happened twice (Round 1 at ~28 s and again carrying 2 followers when I flew right past its edge). Cost ~6–8 seconds to loop back around, which stung only near nightfall.
- **Over-staying before nightfall:** The only real stake left in the game—failing to bank a big chain before zero daylight wipes out that entire group's points.

## 4. Was there a hard choice, risk against reward? Which? When did you do the same thing for the third time without thinking?

There is *supposed* to be a great push-your-luck decision: bank 6–8 butterflies safely now, or stretch to 12–17 for huge quadratic points while a kite stalks your tail and daylight drains.

In practice, only half of that dilemma exists:
- **Real choice (against the clock):** Late in Round 2 (~12% daylight left, holding 6 butterflies), I spotted 4 pillars just past the oak and gambled on grabbing them for 10 (`+5,500`) and sprinting back before nightfall. I barely made it through the ring with a sliver of purple bar left (`20 / 20`, `11,000 points`). That genuinely felt tense.
- **Collapsed choice (against kites):** Because kites never actually took a butterfly—even when I ignored `a kite is diving!` with 15 and 17 butterflies—the risk of carrying a huge chain evaporated. There was never a hard choice between banking early vs. risking predation, or hiding in grass vs. racing the clock.

**When I did the same thing for the third time without thinking:** By mid–Round 2, whenever `a kite has seen you` or `it dives! down into the grass` popped up, I stopped reacting at all and just kept holding `Space` straight toward the next pillar. By Round 3, the opening routine itself (fly straight off spawn into the exact same starter pillars, swing left/right toward the next bright group, ignore the birds, cruise back to the oak) was on pure autopilot.

## 5. What did you not see in time, or not find? Where on the screen did you look most: at the meadow, its flowers and animals, or at numbers and frames?

**What I did not see in time or did not find:**
- **Distance to sleeper pillars:** Because the columns are soft, uniform vertical shafts with no ground footprint or ring at their base, I repeatedly misjudged whether a pillar was 2 seconds or 8 seconds away, turning too early (`shots/079.jpg`, `shots/148.jpg`, `shots/160.jpg`) or sailing past them.
- **Oak ring occlusion:** Approaching from behind the oak trunk hides most of the ring until you're close (`shots/045.jpg`).
- **Off-screen sleeper indicator (`✦`):** The tiny pale star on the screen edge has almost no dark backing and blends right into pink foxgloves and sunlit haze (`shots/097.jpg`).
- **Meaning of the glowing ribbons:** Swirling cyan, magenta, and gold ribbon streams arc across the meadow (`shots/010.jpg`, `shots/060.jpg`, `shots/114.jpg`). I flew through them repeatedly and never discovered any gameplay effect—if they do anything (like thermals or wind boosts), it was too subtle to notice; if they're purely decorative/trails, they look deceptively like interactive wind currents.
- **Any kite actually catching a butterfly:** Even when I deliberately tried to give kites a free shot in Rounds 2 and 3, I never saw a single successful strike.

**Where I looked most:**
- About **60% at HUD markers, text, and light columns** (`O` ring icon, `✦` star icon, red chevron/diamond, the `daylight` bar, the white center crosshair dot, and vertical white shafts on the horizon) and **40% at the meadow itself**. Because you navigate a flat, wide field by lining up thin vertical beams and edge icons—and because none of the flowers or terrain features affect flight—your eyes end up locked on the horizon line, the top bar, and screen-edge icons rather than reading the meadow.

## 6. Play three rounds. Did you get better? What did you learn between the rounds? What do you expect of a fourth that the first did not give?

**Progression across the three rounds:**
- **Round 1:** 20 home · `7,800 points` · biggest group 8 (`6 + 8 + 6`) · 0 lost to kites
- **Round 2:** 20 home · `11,000 points` · biggest group 10 (`10 + 10`) · 0 lost to kites
- **Round 3:** 22 home · `16,200 points` · biggest group 17 (`17 + 2 + 3`) · 0 lost to kites

Yes, I improved substantially—more than doubling my score from 7,800 to 16,200—mostly through three lessons learned between rounds:
1. **Round 1 -> Round 2:** Mouse steering (`look`) is dramatically sharper than `A`/`D` at low framerate; pitching slightly above the flower tops avoids grass drag and lets you cruise faster; and banking in 10s instead of 6s–8s explodes your score.
2. **Round 2 -> Round 3:** Kites are a paper tiger—ignoring them saves huge amounts of daylight previously wasted hiding in the grass, which lets you string together a massive 17-butterfly chain in one sweep (`+15,300` in a single pass through the oak ring).

**What I expect of a fourth round that the first did not give:** Honestly, nothing new. Rounds 1, 2, and 3 all started facing the identical cluster of pillars, with the same oak, the same ineffective kites, and the same 3-minute clock. A fourth round would only be a route-optimization grind to see how close I can get to `45 make a kaleidoscope` (which feels borderline unreachable in 3 minutes at current cruise speed—my cleanest round with zero time wasted hiding still only banked 22).

## 7. Which second was the best, and which the dullest? How long before something fun happened?

- **How long before something fun happened:** About **3–4 seconds** into Round 1—gliding straight through the first cluster of golden shafts right off spawn and watching colorful red, yellow, and cream butterflies wake up and trail behind me as the top-right counter jumped `1 -> 3 -> 4 (worth 1,000 at the oak)`.
- **Best second:** Round 3, flying through the glowing ring under the oak with **17 butterflies** fluttering in a cloud behind me while two kites circled overhead, watching the golden ring expand outward and `17 home +15,300` pop on screen (`shots/138.jpg` -> `shots/139.jpg`). Close runner-up: Round 2's buzzer-beater dash into the oak with 10 butterflies as `night is coming` hit its last sliver.
- **Dullest second:** Any of the repeated 6–10 second stretches holding `Space` straight forward across flat empty grass toward distant light pillars that barely seemed to get any closer (e.g., mid–Round 1 heading out after banking 14, `shots/048.jpg`–`052.jpg`, or crossing back toward distant pillars in Round 2, `shots/098.jpg`–`099.jpg`).

## 8. Scores from 1 to 10

- **Fun:** 5 / 10 — Waking a cloud of butterflies and banking a huge triangular multiplier feels good, and the world is lovely, but toothless predators and slow empty commuting drain the excitement fast.
- **Would play again:** 4 / 10 — Once you learn the scoring curve and realize kites don't punish you, there is no escalating challenge or variety to pull you into Round 4.
- **Controls:** 6 / 10 — Smooth mouse yaw and very clean grass-diving/rising, held back by sluggish keyboard turning, non-leveling vertical pitch that lets you accidentally fly over objectives, low-altitude grass drag, and a `P` pause key that cannot unpause.
- **Clarity (goal, score, end):** 7 / 10 — Rules, live point values, and end-of-round stats are immediately understandable, but depth perception on pillars, ring hitbox strictness, clobbered banking toasts, low-contrast HUD/pause text, and a flipping behind-camera oak icon muddy moment-to-moment play.
- **How well it uses the meadow:** 5 / 10 — Visually gorgeous and the grass-cover camera works well, yet all the rich meadow variety (different flowers, boulders, glowing ribbons) is mechanically inert scenery; the meadow acts mostly as a big slow lawn with an "in grass / above grass" toggle.

## 9. Faults

- **Critical — Kites never actually catch butterflies:** Across 3 full rounds and well over a dozen dives—including gliding with zero inputs in high open air (`shots/084.jpg`–`085-burst.jpg`), circling directly beneath a kite's shadow with 11 followers (`shots/126.jpg`–`127-burst.jpg`), and flying straight through two kites with 15 and 17 followers (`shots/134.jpg`–`135.jpg`, `shots/138.jpg`–`139.jpg`)—every dive either flashed `it missed` or abruptly aborted/climbed away within ~0.5 s of flashing `it dives! down into the grass`. Final loss tally: `0 lost to the kites` in all 3 rounds. This collapses the entire stealth/risk-reward design.
- **Major — Heavy rendering / sluggish performance (~11 fps):** Measured `11 frames per second` (`fps 2`, zero JS console errors). Combined with a large meadow and slow cruise speed, travel between clusters feels bogged down and `A`/`D` keyboard turning feels unresponsive compared to mouse `look`.
- **Major — Center-screen alert clobbering suppresses delivery & milestone feedback:** When banking while a kite alert is active (`a kite has seen you`, `it lost sight of you`, `it dives! down into the grass`), the old kite message stays on screen and swallows the delivery toast (`6 home`, `8 home`, `10 home`, `3 home`)—and in Round 3 even swallowed the `20 are home!` milestone when banking from 19 to 22 (`shots/025-burst.jpg`, `shots/047.jpg`, `shots/110.jpg`, `shots/156.jpg`).
- **Moderate — Behind-camera home marker flips to the top edge:** When the oak is directly behind you with a slight downward camera pitch, the yellow `O` marker jumps to the top-center of the sky pointing straight up (`shots/126.jpg`), misleading you about where home is.
- **Moderate — Vertical mouse pitch does not auto-level and lets you fly over objectives:** Pitching slightly up (`look 0 -150`) leaves your nose tilted upward indefinitely; holding `Space` then lifts you right over sleeper columns (`shots/072.jpg`) and above the oak ring (`shots/083.jpg`) without waking or banking anything, with no altitude cue telling you you're too high.
- **Moderate — Pause key (`P`) does not unpause, and pause text is unreadable:** Pressing `P` pauses, but pressing `P` again does nothing—only click or `Enter` resumes. Worse, the pause overlay has no dark scrim, so `paused` and `click, or press Enter, to fly on` are nearly invisible over bright sleeper beams (`shots/116-pause.jpg`).
- **Moderate — Deceptive depth perception on sleeper columns:** Soft vertical light beams with no ground ring or base marker make distance very hard to judge, repeatedly causing premature turns or overshoots.
- **Moderate — `night is coming` sky mismatch:** The bar labels the final stretch `night is coming` while the sky stays bright blue midday until roughly the last 5% of the bar, undermining urgency.
- **Minor — Night stars leak into the start of the next round:** Clicking/pressing Enter to fly again after nightfall starts Rounds 2 and 3 with nighttime stars and dark twilight sky for the first 1–2 seconds before lerping back to morning (`shots/071.jpg`, `shots/116-pause.jpg`).
- **Minor — Low-contrast HUD and title text:** `hidden · worth X at the oak` in top-right is faint pale grey-green against bright clouds (`shots/007-grass1.jpg`, `shots/041-duck.jpg`, `shots/128-deepgrass.jpg`); title screen gold text sits over bright sunbeams (`shots/003.jpg`); the white `✦` edge indicator blends into bright flowers (`shots/097.jpg`).
- **Minor — Harsh vertical lighting/fog seam near the oak:** A sharp vertical edge cuts across the golden haze just to the right of the oak tree (`shots/056.jpg`, `shots/057.jpg`).
- **Minor — Identical spawn layout every round:** Rounds 1, 2, and 3 all open on the exact same cluster directly ahead of the player (`shots/004.jpg`, `shots/071.jpg`, `shots/116-pause.jpg`).

## 10. What would you tell a friend about the game, in one sentence? And the one thing you would change first.

- **One sentence to a friend:** It's a gorgeous sunlit butterfly-herding game where you build glowing chains of butterflies across a wildflower meadow, except the hawks patrolling overhead can't actually catch you so all the tension leaks out after ten minutes.
- **The one thing I would change first:** Fix the kites so a dive you don't duck into the grass *actually connects and rips butterflies off the back of your chain*—give the dive a clear telegraphed shadow sweep and high-speed pursuit that you genuinely cannot outrun in open air, so diving into the grass and deciding when to cash in your group suddenly matter.

## 11. The birds of prey: did you see one before it struck? What told you first, and what did you do about it?

- **Did I see one before it struck?** Yes, every time—though none ever successfully struck.
- **What told me first:** (Note: playing through screenshots I judged visual cues only, not audio cries.) Usually the **text `a kite has seen you` paired with the red diamond reticle or red edge chevron (`<` / `>`)** alerted me first, or I spotted the **dark bird silhouette itself** circling high against the bright sky. The **shadow on the grass** was rarely the first warning—it only became clearly visible once the kite was already swooping low in front of me (`shots/018.jpg`, `shots/026.jpg`, `shots/126.jpg`, `shots/134.jpg`), and never when it approached from behind or off-screen.
- **What I did about it:** In Round 1 (and once in Round 2 for the clip), I held `Shift` for ~1.2–1.5 seconds to drop into the grass until `hidden` and `it lost sight of you` appeared, or ducked under the oak canopy. Once I tested staying in open air and watched dive after dive miss or abort (`it missed`), I stopped hiding altogether in late Round 2 and Round 3—even when two kites hunted me simultaneously—and lost zero butterflies.

## 12. How many butterflies did you bring home in each round, and what was the biggest group you dared to lead at once? Why not bigger?

- **Round 1:** 20 butterflies home (`7,800 points`), biggest group **8** (deliveries of 6, 8, 6; 2 still following at nightfall).
- **Round 2:** 20 butterflies home (`11,000 points`), biggest group **10** (deliveries of 10, 10; 3 still following at nightfall).
- **Round 3:** 22 butterflies home (`16,200 points`), biggest group **17** (deliveries of 17, 2, 3).
- **Biggest group & why not bigger:** **17** in Round 3 (`+15,300` in one delivery). I didn't push it even higher *not* out of fear of kites (which never caught a single butterfly), but purely because **daylight was past halfway** and my sweep brought me directly in front of the oak ring—banking 17 secured a massive score without risking losing the whole chain to nightfall on an extra loop across the slow meadow.

## 13. Down in the grass: could you see where you were, and could you get out again when you wanted?

Yes to both—this is one of the best-executed mechanics in the game.
- **Visibility:** Even holding `Shift` for 3 full seconds (`shots/128-deepgrass.jpg`), the camera stays perched neatly near grass-top height instead of burying your vision in opaque green walls. You can still see the oak, its glowing ring, distant sleeper pillars, the horizon, and kites overhead, while a soft pale-blue radial glow marks your butterfly's exact position among the stems (with your followers tucked beside you). Occasionally a close foxglove or poppy crowds the foreground for a moment (`shots/019-burst.jpg`, `shots/091.jpg`), and the `hidden` HUD label in top-right is too faint against bright sky, but I never lost my bearings.
- **Getting back out:** Holding `Space` lifted me cleanly back above the wildflowers in roughly 1.5–2 seconds every single time (`shots/008-rise1.jpg`, `shots/129-outgrass.jpg`), with zero snagging on grass or flowers, and you can also steer smoothly while staying hidden down in the grass (`shots/043-grass_turn.jpg`).

SCORES fun=5 again=4 controls=6 clarity=7 meadow=5
