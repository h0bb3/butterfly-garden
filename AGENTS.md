# Notes for agents

Butterfly Meadow is Tobias Olsson's own public project. `README.md` has the status, the build, the tools and the code map; read it first.

## Facts

- `index.html` is written by hand. `meadow.html` is built: change `src/` or the HTML template in `tools/build.py`, run the build and commit the result with the source.
- Use esbuild 0.25.0 (README, One-time setup). On Linux it gives the same bytes as on Windows; to be sure of your setup, build before you change anything and check that `git diff` is empty.
- The size of `meadow.html` is written in `index.html` (description, JSON-LD and the stat) and in `README.md`, in KB of 1024 bytes. Update them when it changes.
- `src/core/nogpu.js` stays the first import of `engine.js`. Without it a browser that lacks WebGPU stops at "waking the meadow…" with a ReferenceError and never shows the fallback.
- To test without WebGPU, open the page over plain http on a host name that is not localhost (Chrome: `--host-resolver-rules="MAP meadow.test 127.0.0.1"`). There `navigator.gpu` and the `GPU*` constants are really gone. Overriding `navigator.gpu` alone leaves the constants and hides the error above.
- The landing page asks for no animation frames while the hero is out of view or the tab is hidden. Keep it so.
- The links on the landing page that lead into the meadow or to the film have a `data-goatcounter-click` label starting with `landing: `. The meadow page sends events with `gcEvent`. Block `gc.zgo.at` and `goatcounter.com` in tests.
- To show that a change leaves the scene alone, open the old and the new page with `?capture` and compare the hashes of `BG.shot({pose: 0, night: 0})` and `night: 1`: they are identical from run to run. Without `?capture` the frames played before the shot make them differ.

## Publishing

- The one who does the work also publishes it, without asking for each step: build, test at 390×844 and 1440×900 with and without WebGPU, have the change reviewed, then push to `main`.
- GitHub Pages deploys `main` by itself. Afterwards check that https://h0bb3.github.io/butterfly-garden/ and `meadow.html` serve the new bytes and work.
- Deleting things, rewriting history and changing this section need Tobias's yes.
