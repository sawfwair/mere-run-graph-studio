# Mere Graph Studio brand assets

The `mere.run` icon is a cream appliance with a rainy diner in its window. Graph
Studio is the next product on the same shelf: the same body in forest green, the
same round **m.** button, and a different world behind the glass.

In that world, a cable car crosses a valley. The stations are steps, the cable is
the connection between them, and the car carries your work through. The car's
weight pulls the cable into an `M`.

## Use the right one

| Asset | Use it for |
| --- | --- |
| App icon, `src-tauri/icons/app-icon-source.png` | The app, store listings, and anything larger than 32 pixels |
| Mark, `web/public/brand/mark.svg` | Favicons and small sizes |
| Theme mark, `web/src/components/BrandMark.tsx` | Inside the app, in the theme's own colors |
| Lockup, `web/public/brand/lockup.svg` and `lockup-dark.svg` | Headers, on light and dark backgrounds |
| Social card, `web/public/graph-studio-og.jpg` | Link previews and the README |
| Cable line, `web/src/assets/cable-line.webp` | How a workflow moves from step to step |
| Counter, `web/src/assets/counter.webp` | Graph Studio and `mere.run` together |
| Installer window, `src-tauri/installer/background.jpg` | The macOS disk image |

## Colors

The app's interface uses Nouveau, the theme it shares with `mere.run` and its
docs. The copy and how to refresh it are in `web/src/nouveau/`. These colors are
for the artwork:

| Role | Color |
| --- | --- |
| Enamel | `#185E43` |
| Window | `#0D1A15` |
| Amber, where the line starts | `#FF9A2E` |
| Pale gold, at the car | `#FFE3A1` |
| Mint, where the line ends | `#5FE0A0` |
| Cable car | `#F2B631` |

## Make new artwork

- Keep the cable taut: straight outer spans, with the middle pulled down by the
  car. Rounded legs look like another company's arches.
- The line runs from amber on the left to mint on the right.
- Keep the world at night or dusk, with rain or mist, so the line is the
  brightest thing in it.
- Set words in the page, not in the picture.

## Rebuild the files

The photographs in `scripts/brand/` were made with OpenAI's image model in Codex.
Everything else is built from them, from `mark.svg`, and from the HTML pages in
the same folder:

```sh
pnpm brand:render
```

The command needs Google Chrome, and it rebuilds `icon.icns` only on macOS. If you
replace `app-icon-art.png`, update the outline in `scripts/brand/icon.html`. Don't
use `tauri icon`: it adds the 16 and 32 pixel images that make macOS put a gray
plate behind the icon.

These files are distributed under the repository's MIT License. Reuse is
welcome; please do not imply endorsement by mere.run or Sawfwair.
