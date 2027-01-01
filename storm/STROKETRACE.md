# StrokeTrace — a bitmap as brush strokes

`EvgBitmapTracer` answers *what does the picture look like* with filled
outlines. `EvgStrokeTracer` answers *how could it be painted*: an ordered list
of brush strokes — each a centreline and a width that follows a brush model —
as few as still reproduce the picture.

```
npm run storm:stroke -- in.png outdir --name dog \
    --sections "eyes:40,20,88,44;nose:55,36,78,52;mouth:44,44,86,72"
npm run storm:stroke -- in.png outdir --name eyes --sections "eyes:40,20,88,44" --focus eyes
```

Output (in `outdir`):

| file | |
| --- | --- |
| `<name>.json` | the strokes, in painting order (model below) |
| `<name>.svg` | animated drawing: ink first, then the colours, then highlights |
| `<name>.static.svg` | the finished picture |
| `<name>.png` | the strokes as StrokeTrace's own rasteriser draws them |
| `<name>.compare.png` | target · strokes · error · centrelines in time order (blue → red, green = start) |

## The brush model

A real brush cannot draw an arbitrary width profile, so a stroke's width is a
model with five numbers, not a free curve:

```
width(t) = maxWidth · start(t) · end(t)
start(t): startWidth → 1 over `attack`   (≈0.15 thin, pointed start; ≈0.7 round press)
end(t):   1 → endWidth over `release`    (long release = slow fade, short = abrupt lift)
```

Both ramps are smoothsteps. Ink strokes get the model fitted to the width
measured along the line (grid search over the five numbers); fill strokes are
pressed round and lifted a little thinner. The JSON carries both the sampled
`widthProfile` (`{t, width}`) and the model (`taper`), so a reader that only
understands the profile still draws the same thing.

```json
{"id": "stroke_001", "kind": "ink", "section": "eyes", "color": "#231a1c",
 "brush": "round", "layer": 13, "order": 0,
 "path": "M52.1 30.4 C53.0 29.1 ...",
 "widthProfile": [{"t": 0, "width": 0.4}, {"t": 0.1, "width": 1.1}, ...],
 "taper": {"start": "thin", "end": "abrupt", "maxWidth": 2.3, ...},
 "opacity": 1, "duration": 610}
```

`layer` is z-order (fills by colour, ink above, highlights above that);
`order` is time. Coordinates and widths are in source pixels.

## Pipeline

1. **Upscale** by `scale` (default 4) so a 1 px line has a width to measure.
2. **Posterize** with the bitmap tracer's own palette stage
   (`EvgBitmapTracer.posterize`): palette, a label per pixel, the page
   background (which is the paper and never painted).
3. **Ink**: darker than `inkDark`, or darker than `inkMax` and `inkContrast`
   below the mean around it. Gaps up to `2·holeGap` are closed; small light
   holes inside the ink (the shine on a nose) become *highlights*.
4. **Stroke graph** (medial axis): Zhang–Suen skeleton + Euclidean distance
   transform (the brush radius at each point). Nodes are ends and junctions;
   spurs no longer than the brush is wide are pruned. At each junction the
   edges that continue each other most straightly are paired (turn under
   `maxTurn`); paired edges are one stroke, a sharp turn lifts the brush.
   Chain ends facing each other across a small gap are joined.
5. **Brush fit**: centreline smoothed, simplified (Douglas–Peucker), written as
   Catmull–Rom cubic Béziers; brush model fitted to the measured width. Ink
   colours are clustered to `inkColors`.
6. **Fills**, one colour at a time, largest first, by greedy error reduction.
   A candidate is a straight hatch at one of `fillWidths` × `fillAngles`; its
   value is the error it removes from the picture painted so far
   (Σ |current − target| − |colour − target| over the pixels it covers; ink
   pixels count zero because the ink lies above). Painting under a later,
   darker colour is free now, so base colours run long under the details;
   painting over a colour that is already right costs. A stroke is taken while
   it removes more than `strokeCost`. Afterwards **repair layers** paint what
   is still more than `repairError` off, in the mean colour of each wrong patch.
7. **Render and compare**: every stroke is rasterised (union of antialiased
   discs, `EvgStrokeCanvas`); a stroke whose removal raises the error by less
   than `strokeCost` is removed (cheapest first), ink widths are nudged ±20 %
   where that lowers the error. `optimizeRounds` times.
8. **Order**: ink first in time, by section, nearest-next (a stroke is
   reversed when its far end is nearer the brush); then the colours largest
   first, by section, nearest-next; highlights last.

The JSON `stats` report the terms of the design's cost
`C = αN + βL + γU + δE + ζK`: strokes N, brush path L, pen-up travel U, mean
colour error E (0..441 per pixel), colour changes K. Overpaint R is bounded by
construction (the error term) instead of counted.

## Sections and focus

`--sections "name:x0,y0,x1,y1;..."` (source pixels) names parts of the
picture. A stroke belongs to the smallest section that holds most of it, the
rest is `muu`; strokes are ordered section by section and the JSON lists each
section's stroke ids. `--focus name` traces only that section, at twice the
scale and half the stroke cost, as its own result in the original coordinates.

## Knobs

`strokeCost` is the main one: it is the price of one stroke in error units,
so it trades stroke count against fidelity (on a 114 px avatar: 600 ≈ 100
strokes, 300 ≈ 120, 150 ≈ 190). The rest are fields of `EvgStrokeOptions`
(`EvgStrokeTypes.rgr`) and can be given as `--name value`.

## Not yet

Fills are straight hatches; curved fill strokes along a region's medial axis
or edge would need fewer strokes on round shapes. Ink colour is the darker
half of the line, so a brown iris inside a dark rim comes out as the rim's
colour. No opacity/glazing, no brush texture.
