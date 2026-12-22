# Nouveau

A copy of the shared theme from `design/nouveau/` in the `mere-run` repository,
which is where to change it. Copied from commit `5edcdceb`.

To refresh the copy, replace `nouveau.css` and `fonts/` with the files from that
folder, then run `pnpm harness:test`. It measures text size and contrast in the
light and dark appearances.

Colors that only the editor needs, such as the canvas and the port types, are at
the top of `web/src/styles.css`. The fonts keep their own licenses, which are
beside them in `fonts/`.
