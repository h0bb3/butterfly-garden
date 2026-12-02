# The original prompt

This project was built by Claude Code (Claude Fable 5.2, later Claude Opus 5.5) from the prompt below, quoted verbatim, typos included. The only change: a copy-paste had split the word "index.html" across two lines, and it is joined here.

---

Build a real-time fantasy meadow scene that runs in the browser wher you experience the world as a butterfly with the senses of a butterfly. It only needs to look beautiful and let me fly a free camera through it.

PRIORITIES (in this order when they conflict)
1. Visual quality
2. Stable frame pacing at the target spec
3. Small bundle size

CONSTRAINTS
- No Three.js/Babylon.js or other engines.
- WebGPU rendered.
- Everything procedural: no texture/model files. Deliverable is a single self-contained index.html. Report minified size.
- Zero per-frame JS allocations (no GC stutter). Preallocate all buffers.

TARGET
- Windows 11 25H2, Chrome 157, RTX 5070 Ti, Ryzen 7800X3D, 180 Hz monitor
- 2560×1440 at full resolution. GPU frame time ≤ 11 ms average, no frame > 16.7 ms during a scripted 60 s fly-through.

SCENE
- Dense, meadow with tall grass and colorful flowers, swaying in the wind
- A single hero tree that is at the center of the meadow, thing large oak, with a large outreach, twisted roots, sun shining throug the branhces and leafs
- Realistic clouds moving over the sky
- Some smaller rocks can complement the tree
- The senses of the butterfly is visually seen on the screen, the ferromones and smell as well as the visual senses are seen physically on the screen. Think particles moving and swirling affected by the wind.
- Animated life: Other butterflies, insects, birds drifting particles
- World: bounded, you cant fly beyond a certain area

CONTROLS
WASD move, mouse look (pointer lock), Q/E up/down, Shift to accelerate

VERIFICATION
- Visual critic: a separate subagent that sees ONLY the your renders, never your code or reasoning. Give it 6 fixed camera poses, rendered at 2560×1440 in GPU-accelerated Chrome, plus a short recording of the fly-through to catch shimmer, aliasing, popping and banding. It returns prioritized, concrete defects. Iterate until it reports nothing above "minor".
- Performance: GPU timestamp queries plus a frame-time log from the scripted fly-through. Report average, 99th percentile and max.

DONE WHEN: both verification gates pass. Deliver index.html, the bundle size, the perf report and the critic's final review.

---

## Follow-up requests, in order

1. "Lets wrap things up asap" (token budget): the work stopped before the verification gates passed. See the README for the status.
2. "push to GitHub - deploy as subpage so i can take a look at it from the office"
3. "park everything with clear instructions on how to continue later"
4. "Create a super nice landing page for it with a button to launch in browser". The scene moved to `meadow.html`, and `index.html` became the landing page.
5. "For mobile platforms can we add some mobile control support?"
6. "a stunning mobile friendly reel for this and also include the original prompt in the repo": `assets/reel.mp4` (1080×1920) and this file.
