# Design notes

**Idea.** Architecture choice is a question of territory, so the page is a map: flat tinted areas, thin dark borders and names set inside the areas, like a geological survey sheet. The recommendation panel wears the colour of the area the marker stands in, so a take-over is seen before it is read.

**One loud thing.** The map moves. Everything else is quiet: one typeface (Archivo, using its width axis for headings), navy ink, no shadows on panels, no decoration.

**Colour.** One hue per architecture everywhere: map, panel, chart, table. Order: long, batch, cached, cheap first, retrieval, agent.

| | long | batch | cached | cheap first | retrieval | agent |
| --- | --- | --- | --- | --- | --- | --- |
| Light | `#6d32b2` | `#e6a21e` | `#4a99ff` | `#9d1c05` | `#019259` | `#eb5daf` |
| Dark | `#ab70f0` | `#8a5607` | `#1a62b7` | `#f4554e` | `#0ba28a` | `#aa197c` |

Any two areas can touch, so all pairs were checked: the smallest distance under simulated protanopia and deuteranopia is 12.7 (light) and 10.6 (dark) in OKLab x 100, where 8 is the target. Some hues have less than 3:1 contrast against the background, so names, a legend and the table always carry the same information.

**Motion.** Borders follow the slider directly. They glide when a scenario changes and once on arrival. Play growth is started by the reader. With reduced motion everything appears in its final state.

**Drawing the map.** Each row of the canvas is one document size. Borders along a row are found by sampling and then narrowing, and joined to the next row when the same areas continue. The marker's position does not affect the borders, so moving it only repaints.
