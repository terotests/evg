# SSR — Semantic Stroke Reconstruction

StrokeTrace reconstructs pixels: regions and lines become strokes. SSR
reconstructs *objects*: the picture is a small drawing program of named
parts (head, ears, eyes, nose, mouth …), each a few parameters a person would
name, each drawn with a handful of primitives. The program is fitted to the
bitmap, and because the parameters mean something, it can be animated.

```
npm run storm:scene -- in.png hypothesis.scene outdir --name dog
```

| output | |
| --- | --- |
| `<name>.scene` | the fitted scene text (edit it, or feed it back in to refine) |
| `<name>.json` | the program: objects, parameters, rig, primitives with paths and colours |
| `<name>.svg` | the objects appear one by one in drawing order |
| `<name>.static.svg` | the finished drawing, one `<g>` per object, nested by parent |
| `<name>.png` | the fitted scene as the fitter's rasteriser draws it |
| `<name>.compare.png` | target · hypothesis · fitted · error |
| `<name>.lod.png` | the drawing at the end of each detail level |
| `<name>.html` | animation page: sliders for the rig (eyes, gaze, smile, mouth, ears, brows, head tilt) and the primitive budget |

Options: `--budget n` paints at most `n` primitives (the first `n` of the
progressive order; the line search stops at it), `--lines 0` turns the
structural line search off, `--rounds`, `--reach`, `--scale`.

## Pipeline

1. **Hypothesis** (the scene text): which objects, which primitive for each,
   in which order, roughly where. This is the recognition step: a person or
   an AI looking at the picture writes it. Order is the human one: base
   shapes, big parts, face, details.
2. **Build**: each object type turns its parameters into primitives
   (`EvgSceneModel.rgr`): closed Bézier shapes, ellipses, tapered brush
   strokes (the StrokeTrace brush model).
3. **Render and compare**: all primitives on an `EvgStrokeCanvas` over the
   paper (the mean colour of the picture's border).
4. **Fit** (`EvgSceneFitter.rgr`): object by object in drawing order, every
   parameter is nudged ±step and kept when the picture gets closer to the
   target around that object; the step halves every two rounds. A parameter
   may move at most `reach` steps from the hypothesis, so the fit refines the
   structure but cannot replace it. Detail parameters (the silhouette
   offsets) join from the third round, once the shape itself sits right, and
   every kink in a silhouette or width list costs (`smoothCost`), so the
   simplest outline that fits wins. The error is weighted: the face (eyes,
   nose, mouth, brows) ×3, the silhouette edge between paper and figure
   ×2.5, clothes ×0.6. Between rounds each part takes the mean
   target colour where it is the visible top layer (lines take the darker
   half, so a line a pixel off its edge stays a line).
5. **Structural lines** (round 2 and three rounds before the end): object
   by object, see below.
6. **Mouth, inverse tracing, simplification, order**: two fine passes over
   the mouth alone, the inverse tracing inside each object (below), the
   structural simplification (below), then every painted part is ranked
   into the progressive order.
7. **Export**: scene text, program JSON, SVG, animation page, and the
   animation tests (`EvgSceneRig.rgr`) run on the fitted rig.

## Material

Geometry describes structure, material describes appearance, the rig
describes behaviour. The main part of a head, ellipse or ear has a
two-tone material: a lit colour and a shadow colour, blended by a soft step
in the part's *own* coordinates, never in picture pixels:

- closed shapes: `u, v` of the shape's ellipse frame (-1..1);
- structural strokes: `u` along the spine (root 0 → tip 1) and `v` across it
  (-1 at the left edge, 1 at the right, through the side widths).

`shadeA` (direction in that frame, degrees), `shadeO` (where the step
sits), `shadeS` (softness) and `shadow=#…` are the parameters. Because the
coordinates belong to the geometry, a bent ear carries its shading with it
and the rig needs nothing extra. The shadow is the lit colour times a
factor (0.45..1.25): the same material in less light, not a colour of its
own. Colours are fitted by least squares over the part's visible pixels;
the material parameters join the fit from round 3, after the geometry.

In SVG the shadow side is that half-plane of `(u, v)` mapped through the
geometry, clipped to the outline and blurred (`shadeSoftStyle`, soft) or
left hard-edged (drawn style); `shadeStrength` scales it.

## StructuralLine

`sline` is an open brush stroke of variable width (`width`, pressed
`root`, lifted `tip`) whose control points `pts=u,v;…` live in its owner's
own frame, so it is rebuilt from the owner and follows every deformation,
in the fit as in the rig:

| owner | frame |
| --- | --- |
| `head`, `ellipse` | `u, v` in -1..1 of the tilted ellipse; the head's top/jaw widths apply |
| `eye`, `nose` | `u, v` in -1..1 of the opening; `|v| <= 1` closes with the lids, beyond (a crease) keeps its distance |
| `muzzle`, `mouth` | `u` 0..1 corner L → corner R along the edges, `v` 0 upper edge, 1 jaw; beyond in units of the pad height |
| ear-like (`ear tail wing limb leaf beak`) | `u` 0..1 root → tip along the spine, `v` -1..1 across the side widths |
| `blob` | `u, v` in 0..1 of its box |

The lip line, cheek creases, chin line and lids that the mouth and eye
objects draw themselves are built-in structural lines of the same kind. The
contour is the closed form: `ink=` on a head, ellipse, blob or ear-like
object draws an ink stroke along its whole outline (cartoon outlines).

**Line search** (`EvgSceneFitter.searchLines`). Lines are never taken from
the residual of the whole picture. For each object in turn:

1. In the object's own `(u, v)` frame (a node every ~0.6 px) the darkness
   still missing is measured, only on pixels whose visible top layer is the
   object, a line it owns, or (for an eye or a mouth) the face under it.
2. The strongest ridge is traced both ways, and must be a calm curve:
   at least 4 px long, 75 % of its nodes clearly dark, 3–4 points along its
   length with no turn sharper than 70° and under 150° in all.
3. It is added as a `sline` of the object, named by its role in that frame
   (`eye_r_crease`, `eye_r_lowerlid`, `muzzle_corner`, `head_jaw`,
   `jacket_r_seam` …), refined, and kept only if the object's
   neighbourhood improves by more than `primCost` (250 × scale²).
4. At most 2 per eye, head, mouth or blob, 1 per ellipse or ear-like
   object, and none once the primitive budget is reached.

The contour is tried the same way early (round 2): when the target is
darker than the shape *and* than both sides of the edge along at least 40 %
of its visible outline, `ink` is switched on, the shape gets a short sweep
around it, and it stays only if it earns its cost.

## Structural-only parts

A part can be geometry without paint (`hide=pad`): it is built, the
anchors, the rig and the lines on it use it, but it is not drawn (SVG
`data-role="structural"`, JSON `"visible": false`, dashed in the structure
view). The mouth's upper-lip pad and chin line are optional fills: in
round 5 each one that does not earn `primCost` becomes structural only.

## Structural simplification

After the fit, before the parts are ranked, up to three passes of:

1. **Merge doubled edges.** Two painted open strokes describe the same
   edge when at least half of the shorter one runs within half their
   widths plus a pixel of the other, in the same direction (|cos| > 0.85):
   `EvgScene.strokeOverlap`, `overlapPairs`. Overlaps are also counted in
   the rig's poses (rest, mouth open and smiling with the eyes shut, spines
   swung ±20°: `overlapsInPoses`). For each pair, in order:
   - the shorter stroke (a searched line before a built-in one) goes and
     the other is refitted, then the same the other way round;
   - else a **join**: the searched line of the pair is rebuilt along both
     strokes (centre line = mean of the two strokes' samples over their
     common axis, width of the wider, both ends tapered, colour weighted by
     ink) and refitted: one stroke of varying width. A built-in partner
     stays as structure only, and the joined line moves into its frame if
     that frame holds the points (a mouth's frame folds at the corners; then
     the line keeps its own owner).
2. **Drop.** Optional fills first, then open lines (brows and eyes' lids
   carry expressions and stay). What is left of the object is refitted
   before judging (a hidden pad lets the opening rise to the lip line).
3. **Smooth.** One Laplacian step (½ self, ¼ each neighbour) on every
   silhouette offset list, width profile and line polygon; spine types must
   stay fold-free across the rig.

A step stays when the animation tests still pass, the pose overlaps do not
grow, and the weighted error grows by at most:

| step | allowance |
| --- | --- |
| drop | one primitive (`primCost`) |
| merge, join | `structureAllow` (12) + overlap share primitives |
| drop a compromise fill | `structureAllow` primitives |
| smooth | a quarter primitive (with the kink cost) |

A **compromise fill** is an optional fill that is not clearly right on its
own area: on at least a third of the pixels where it is the top layer, the
picture is as good or better without it. It is a band of in-between colour
over an edge (the dog's pad between the fur and the dark mouth: a
moustache), not a region. It becomes structure only (`hide=`): its geometry
stays in the rig, the mouth's anchors still use it.

The mouth itself: the lip runs corner to corner with its curl clamped to
±0.8, the pad's top is one arc (heights 0.72, 0.93, 1, 0.93, 0.72 of
`padH`) with the dip under the nose at most a quarter of `padH`.

The JSON `simplify` holds strokes, control points, error and overlaps
(rest and poses) as `[before, after]` and the steps taken; `--simplify 0`
turns it off.

## Detail levels and the primitive budget

Every part has a level: 0 big shapes (head, ellipse, blob, ear-like), 1
features (sclera, iris, pupil, nose, mouth opening, tongue, pad), 2
built-in linework and small marks (lids, lip, creases, brows, tufts,
shines, contours), 3 searched structural lines. After the fit the parts are
ranked by level, and within a level by how much the picture loses without
them (`rank=` in the scene text, `level`/`rank` in JSON, `data-level` /
`data-rank` in SVG). A budget `n` paints the first `n`. The JSON
`lod.sweep` lists the error at every level's end and every 4 primitives.

## Animation tests

`EvgSceneRig.run(scene)` drives the rig to its extremes and checks what
must stay true; the CLI prints the result and writes it to the JSON
(`animation`):

| test | checks |
| --- | --- |
| blink | each eye closes to a slit (< 10 % of its height), paints only its lid when shut (no sclera, iris, pupil, shine or line inside the opening) and opens back to the same drawing |
| gaze | iris and pupil inside the opening at every gaze extreme, open and half shut |
| mouth | for open 0.05–1.5 and smile -2–4: the opening's corners are the anchors, the tongue stays in the opening, the cheek lines start at the corners, the pad's lower edge is the mouth's upper edge |
| ears | every ear-like object swung ±25°: the root stays, every `(u, v)` point of the flap maps back to itself (the material moves with it) |
| lines | every `sline` moves exactly with its owner (translation) and never further than the owner itself under the owner's rig, and returns |
| surface | every `surface` swayed ±0.15 and flared ±0.06 of its height: its attachment (top edge) stays, no cell of its grid turns over that did not at rest, and its folds, trims and the traced details in its frame stay on it |
| walk | `EvgScene.walkPose` over 16 phases, an ordinary and an exaggerated (×1.6) step: no surface cell turns over, none stretches by more than 60 % (worst = the largest stretch) |
| reset | every rig parameter to an extreme and back: the same drawing |

The fit keeps ear-like objects fold-free at rest and swung ±25° (a move
that folds the flap over itself is refused), so the ears test holds for
every fitted scene.

## Object types

| type | parameters | primitives |
| --- | --- | --- |
| `head` | cx cy rx ry top jaw tilt, sil (16 outward offsets) | closed Bézier: an ellipse whose top and jaw widths vary, then its own silhouette (cheeks, chin, asymmetry) |
| `ellipse` | cx cy rx ry tilt, sil (12 offsets) · material | ellipse (chest …) |
| `muzzle` | anchors x0 y0 (corner L) x1 y1 (corner R) upper (upper lip) lower (jaw); padH padOut notch, mouth and tongue params, cheek creases, chinDrop chinW · rig: smile, open | one structure: upper-lip pad, mouth opening, tongue, lip line, cheek creases and chin line hang on the four shared anchors; the pad's lower edge *is* the mouth's upper edge, so they are fitted and animated together. Shadow below the jaw belongs to the head's material, not to the muzzle |
| `ear` (also `tail wing limb leaf beak`) | pts (spine) wl wr (half width per spine point on each side) rootRound tipRound · rig: swing | structural stroke: a closed outline around a spine, asymmetric width, shaped ends; swing bends the spine progressively |
| `eye` | cx cy w h tilt iris pupil gazeX gazeY shine shineX shineY lid · rig: open | sclera, iris, pupil, shine (kept inside the sclera), upper lid stroke |
| `nose` | cx cy w h top jaw tilt | rounded closed shape and its shine |
| `mouth` | x0 y0 x1 y1 (corners) upper lower lip tongueX tongueY tongueW tongueH cheekLX cheekLY cheekRX cheekRY · rig: smile, open | opening, tongue (kept inside), lip line and two branches into the cheeks |
| mouth shape (`mouth`, `muzzle`) | skewU skewL (the middle of each edge slid along the corner line, a turned head), curl (corners curled up), tongueA tongueTip (tongue angle and roundness) | the error inside the mouth weighs the target's edges ×6, the tongue ×4.5 and the corners ×7 |
| `brow` | x0 y0 x1 y1 bend width · rig: lift | one stroke |
| `blob` | pts | free closed shape (clothes, a scarf …) |
| `surface` | pts (left side top→bottom, right side top→bottom, hem points) ns (points a side) bow · nf f0–f3 fa fw (folds) · trimW tl tb tr (trims) · material · rig: sway, flare | SurfacePatch: a Coons patch between the attachment, the two sides and the hem; cloth, up to 4 folds and 3 trim bands, one drawing operation. See SurfacePatch |
| `stroke` | pts width root tip | free brush stroke (a line) |
| `sline` | pts (u, v in the owner's frame) width root tip | StructuralLine, see above |
| `region` | pts (u, v in the owner's frame) cn (1 = sharp corner) role (1 = the owner's silhouette) | traced fill: one closed curve, smooth except at its corners; lit in the owner's material frame. See inverse tracing |
| `brush` | pts (spine, u, v in the owner's frame) wl wr (half widths each side, source px) cn | traced brush stroke: variable and asymmetric width, a wedge where a width goes to 0, angular where cn=1 |
| `ribbon` | pts (spine, u, v in the owner's frame) wl wr cn · edgeW shadeW shineAt shineW (cross profile) · rep ru rv (parallel copy) | RibbonStroke: one traced motion with a profile across it: rim, base, shade band, shine band; one drawing operation, up to 8 paths. See RibbonStroke |
| any traced type with `twin=` | twin (the template's name) mirror du dv ws | an instance of another object's drawing in its own owner's frame; written without points. See mirrored instances |
| `tuft` | pts width root tip | a tuft of fur: pressed root, pointed tip, its parent's colour; the fit keeps its root inside the parent, its tip outside the parent's outline, at least 2.5 px long and 1.5 px wide |

Every object also has the rig parameters `dx dy rot`, which move it and
its children as a group in the SVG.

## Scene text

```
# type   name     parent  parameters and part colours
ellipse  chest    -       cx=58 cy=86 rx=26 ry=18 color=#d9a86a
blob     scarf    chest   pts=30,76;45,82;60,86;74,80;72,92;62,104;46,105;38,94
head     head     -       cx=60 cy=38 rx=25 ry=32 top=0.95 jaw=0.75 tilt=6
ear      ear_l    head    pts=36,15;31,25;24,38;22,50;26,60 wl=3,8,12,9,3 wr=3,6,10,10,4
eye      eye_l    head    cx=51 cy=30.5 w=5 h=4 iris=3.6 pupil=2.2 gazeX=-0.45
nose     nose     head    cx=68 cy=43 w=7 h=5.5 jaw=0.55
mouth    mouth    head    x0=50 y0=55 x1=69 y1=57 lower=8.5 tongueW=6 tongueH=4
```

Source pixels, degrees. `color=` sets the first part; other parts by name
(`iris=#503020`). Lists: `pts=x,y;x,y…`, `wl=`/`wr=`/`sil=` comma
separated. Parameters left out take the type's defaults. `wl` is the side to
the viewer's left when the spine runs downward.

## Result on the 114 px dog avatar

| | baseline | material | muzzle + mouth as one |
| --- | --- | --- | --- |
| semantic objects | 18 | 18 | 17 |
| geometric primitives | 31 | 31 | 32 |
| mean colour error | 20 | 19.2 | 18.7 |
| fitted parameters | 241 | 263 | 241 |
| time | 12 s | 23 s | 16 s |

The separate muzzle ellipse of the second column drifted onto the dark
jaw beside the right mouth corner (removing it made the picture better, and
it showed without shading too, so it was geometry, not material). That
shadow is now the head's material and the muzzle is bound to the mouth.

StrokeTrace on the same picture: 116 strokes, error 15. SSR gives up pixel
accuracy for structure: every primitive is a named part that can be moved.

### Structural lines, detail levels, budget (2026-12-02)

| | 17/32 baseline | no line search | budget 32 | full |
| --- | --- | --- | --- | --- |
| painted primitives | 32 | 32 | 32 | 44 |
| structural lines | 0 | 0 | 0 | 11 (1 contour) |
| mean colour error | 18.7 | 19.4 | 19.1 | 18.4 |
| error in the mouth box | 41.1 | 42.0 | 41.3 | 38.4 |
| mouth opening overlap (IoU) | 0.69 | 0.69 | – | 0.75 |
| tongue overlap (IoU) | 0.68 | 0.72 | – | 0.72 |
| geometric parameters | 241 | 241 | 241 | 354 |
| control points | – | 294 | 298 | 347 |
| animation tests | ears fail (left ear folds at -25°) | 6/6 | 6/6 | 6/6 |

Without lines the error is a little higher than the baseline: the left ear
of the baseline folded over itself when swung, and the fit now refuses
that shape. The full run's progressive order (level ends 7, 17, 33, 44):
7 → 23.4, 17 → 20.3, 33 → 19.1, 44 → 18.4.

### Other characters

The same algorithm, unchanged, on three synthetic characters
(`storm/ssr/fixtures/`, drawn for this test, with hand-written hypotheses):

| | objects | painted | lines | error hyp → fitted | animation |
| --- | --- | --- | --- | --- | --- |
| cat (ink outlines, flat) | 17 | 36 | 6 + 6 contours | 29.5 → 18.0 | 6/6 |
| bird (profile, gradients) | 11 | 16 | 1 + 1 contour | 11.6 → 5.4 | 6/6 |
| frog (bold flat shapes) | 12 | 24 | 0 | 12.3 → 5.5 | 6/6 |

The cat showed what the dog could not: an outline style needs the contour
as a structural line (without it the cat stopped at 21.9). The frog gets
none, because a soft edge between two colours is not ink.

### Structural simplification (2026-12-02)

Counted with the same model on the 7a8cdde result and the new one (lines =
painted open strokes; overlaps at rest / in the rig's poses):

| | painted primitives | line strokes | control points | overlaps | mean error | animation |
| --- | --- | --- | --- | --- | --- | --- |
| dog before | 44 | 23 | 347 | 6 / 25 | 18.41 | 6/6 |
| dog after | 33 | 13 | 301 | 0 / 0 | 18.80 | 6/6 |
| cat before | 36 | 11 | 457 | 0 / 0 | 18.01 | 6/6 |
| cat after | 34 | 9 | 451 | 0 / 2 | 18.11 | 6/6 |
| bird before | 16 | 2 | 237 | 0 / 0 | 5.40 | 6/6 |
| bird after | 16 | 2 | 237 | 0 / 0 | 5.37 | 6/6 |
| frog before | 24 | 5 | 273 | 0 / 0 | 5.54 | 6/6 |
| frog after | 22 | 3 | 267 | 0 / 0 | 5.52 | 6/6 |

The dog's left mouth corner had four lines (the cheek line, two head folds
and a corner stub); it is one tapered stroke now. Its pad is a compromise
fill and is structure only; the lip line survives and the mouth no longer
reads as a moustache. The frog's mouth lip absorbed both cheek lines; the
cat's lip absorbed one and the other went. A searched line may no longer
lie inside an eye's opening (the iris moves with the gaze, the line would
not), and iris, pupil and shine stay inside the opening's 12-gon, so the
closing lid covers them.

## Inverse tracing inside objects

The fitted generic shapes say *what* is in the picture; the inverse tracing
reconstructs *how this artist drew it*, object by object, as the simplest
drawing program it can find (`traceObjects` in `EvgSceneFitter.rgr`). The
semantic object bounds where and what is searched; tracing output is an
observation that a stroke must explain better than it costs.

1. **Silhouette.** Near the generic shape (up to 12 source px out) a pixel
   belongs to the object when its colour is closer to the object's own
   colours (a 4-colour palette of its interior) than to what lies behind the
   object there (the topmost other stroke below it, or the paper). Pixels
   hidden by objects in front, and pixels where object and background look
   alike, keep the generic shape's answer; dark outline pixels at the edge go
   with the object. The mask's crack contour is smoothed over one source px,
   corners are found where the direction turns by more than 50° over three
   source px (the sharpest point of its neighbourhood: ear tips, fur tufts,
   collar points), and a Douglas–Peucker pass keeps every corner. The result
   is a `region` with `role=1` and corner flags `cn`: a corner-preserving
   Catmull-Rom curve, smooth everywhere else. It replaces the generic fill
   (which stays as structure: frame, material, rig) when it explains the
   pixels where the two shapes disagree better and the neighbourhood as a
   whole is not worse by more than a primitive and 3 %. Its colour is the
   mean of the picture where it is on top, base and shadow moving together.
   The generic contour line goes with the generic fill; a contour along the
   traced edge is kept only when it lowers the error.
2. **Inner structure.** Inside the object's (traced) area, where it is the
   top layer, the picture's colours are clustered (6 colours); the largest
   cluster is the object's base. Each connected patch of another cluster is
   a candidate drawing operation, ranked by area × colour distance: a thin
   patch (half width ≤ 1.3 source px) becomes a `brush` along its longest
   path, with left and right half widths measured along the normal at each
   sample (asymmetric, tapering, wedge-like), other patches become a
   `region` (collars, trims, emblems, cheek fur, markings).
3. **Add and remove by benefit.** A candidate stays only if the local error
   drops by more than a primitive (`primCost`); at most 40 are tried per
   object. The whole-image residual is never used to invent strokes: every
   candidate comes from inside one semantic object.
4. **Binding.** Every traced point is stored as (u, v) in the parent's frame
   (inverted with Newton and checked to map back within half a pixel); a
   patch that does not map is dropped. So a cheek tuft moves, stretches and
   swings with its head or ear. The rig's `lines` check covers regions and
   brushes like StructuralLines (a traced edge reaching past a swinging tip
   may move as far as its reach from the base allows).
5. **Budget.** Traced strokes join the progressive order like every other
   primitive, so a budget of 20 keeps the silhouettes and the biggest
   structures, and 40, 80, 160 add clothing structure, markings and fur.
   The CLI writes `<name>.budgets.png` (20, 40, 80, 160 strokes) and prints
   the mean error at each.

`--trace 0` turns it off.

### Result (2026-12-04)

Mean error before (no tracing) → after, and at budgets of 20 / 40 / 80 / 160
painted strokes; animation tests after:

| | before | after | 20 | 40 | 80 | 160 | animation |
| --- | --- | --- | --- | --- | --- | --- | --- |
| dog avatar | 18.8 | 13.4 | 18.2 | 15.7 | 14.3 | 13.4 | 6/6 |
| cat fixture | 18.1 | 8.8 | 10.6 | 9.3 | 8.8 | 8.8 | 6/6 |
| bird fixture | 5.4 | 4.0 | 4.2 | 4.0 | 4.0 | 4.0 | 6/6 |
| frog fixture | 5.5 | 4.8 | 5.3 | 4.9 | 4.8 | 4.8 | 6/6 |

Six further characters in clothes (private test pictures, not in the
repository; 114 px):

| | before | after | 20 | 40 | 80 | 160 | animation |
| --- | --- | --- | --- | --- | --- | --- | --- |
| cat | 34.5 | 18.4 | 32.0 | 22.6 | 19.9 | 18.4 | 6/6 |
| dog | 37.7 | 20.8 | 30.9 | 24.6 | 21.7 | 20.8 | 6/6 |
| wolf | 30.2 | 18.0 | 28.4 | 22.2 | 19.1 | 18.0 | 6/6 |
| elephant | 49.1 | 21.1 | 33.6 | 26.1 | 22.5 | 21.1 | 6/6 |
| dolphin | 31.7 | 16.0 | 20.7 | 18.4 | 17.1 | 16.0 | 6/6 |
| orca | 33.9 | 19.2 | 25.8 | 22.2 | 20.4 | 19.2 | 6/6 |

The quality grows with the budget instead of adding random shapes: at 20
the wolf already has its own angular head and ears and the coat's outline,
at 40 the collar and lapels, at 80 the fur lines and shoulder trims. Known
limits: an object whose hypothesis sits on the wrong part of the picture
(the wolf's right collar) gets no silhouette, flat traced regions lose the
spine shading of an ear, the elephant's tusks are still blocks, and patches
of one colour are not yet merged across objects.

## RibbonStroke: one expressive stroke for many patches

The budget comparison showed that 80 → 160 strokes adds little: much of
the budget went to many small traced patches along one trim or seam. The
ribbon makes a single drawing operation say more (all general, nothing per
species; `--ribbon 0` gives the previous method):

1. **Chaining.** Inside one object, long thin patches (mean width ≤ 3
   source px, length ≥ 2.5) of similar colour (within 45) are joined end to
   end when the next piece starts within 5 source px ahead of the chain's
   end and runs on in its direction. The chain is tried as one ribbon
   before its pieces: one spine through all of them, widths measured on
   both sides, carried across the gaps. The ribbon's mask also takes the
   object's other non-base pixels beside the pieces (rims, shine).
2. **RibbonStroke** (`ribbon`): spine and asymmetric widths as a brush,
   corner flags for angular borders, and a cross profile: `edge` rims on
   both sides, `fill` between them, a `shade` band on the wr side and a
   `shine` band anywhere across. Bands a profile does not use are absent
   (not painted, not written as hidden).
3. **Cross profile from the picture.** The picture across the ribbon is
   read in 8 bins along its whole length: rims when both outer bins are
   clearly darker than the base, a shade band when one side is darker (the
   ribbon is turned so that it is the wr side), a shine when an inner bin
   is clearly lighter. The profile stays only if it beats the plain ribbon,
   and after the colour refit a band that turned into a halo (a rim or
   shade not darker, a shine not lighter than the base) is dropped.
4. **Soft edges are not strokes.** A thin patch whose colour is a blend of
   the colours on its two sides is the anti-aliased edge between two
   areas, not something the artist drew; it is not traced.
5. **Repeats.** Two ribbons of one object with about the same length,
   width and colour whose spines keep one offset (spread under 0.8 source
   px) become one ribbon drawn twice (`rep=1`, offset `ru rv` in the
   owner's frame), when the picture is not worse by more than the
   operation saved.
6. **Operations, not paths.** The budget, the progressive order and the
   cost of a candidate count drawing operations: a ribbon is ranked and
   cut as one unit whatever number of paths it renders. The CLI prints
   both numbers, and runs the animation tests also at 40 and 80
   operations.

### Result (2026-12-05)

Mean error at 80 drawing operations, previous method → ribbons, and the
ribbon version's totals (private test pictures, not in the repository):

| | 80 ops before | 80 ops ribbons | 40 ops ribbons | operations / paths | chained ribbons (patches) | animation at 40 / 80 / all |
| --- | --- | --- | --- | --- | --- | --- |
| cat | 19.9 | 18.7 | 22.3 | 118 / 151 | 15 (35) | 6/6 · 6/6 · 6/6 |
| dog | 21.7 | 19.1 | 22.8 | 110 / 142 | 18 (44) | 6/6 · 6/6 · 6/6 |
| wolf | 19.1 | 18.0 | 21.7 | 115 / 134 | 7 (16) | 6/6 · 6/6 · 6/6 |
| elephant | 22.5 | 23.4 | 27.4 | 122 / 143 | 15 (38) | 6/6 · 6/6 · 6/6 |
| dolphin | 17.1 | 16.2 | 17.7 | 87 / 105 | 11 (26) | 6/6 · 6/6 · 6/6 |
| orca | 20.4 | 18.4 | 20.6 | 78 / 102 | 11 (26) | 6/6 · 6/6 · 6/6 |
| cat, full body (160×240) | 17.2 | 16.8 | 22.5 | 243 / 344 | 26 (64) | 6/6 · 6/6 · 6/6 |

At the same operation budget the ribbons win on six of seven characters;
with 40 ribbon operations the dolphin and the orca already match the
previous method's 80. The elephant loses (its straps and tusks were better
as regions). No parallel pair was merged on these pictures (the unit test
shows the mechanism on two stripes); mirrored pairs (left and right lapel)
are not recognised as repeats yet.

## SurfacePatch, hypothesis validation, instances (2026-12-05)

The next limit after the ribbons was not the number of strokes but the
geometry under them: a cape drawn as a flat polygon wider than the cape, a
skirt panel whose trims did not follow it. Five general mechanisms, none
per species or per garment:

1. **SurfacePatch** (`surface`). A deformable surface with its own frame:
   the left and right sides and the hem are curves, the top edge (left
   top – right top) is the attachment, and a point (u, v) of the surface is
   the Coons patch of the four edges. Everything on it lives in that frame:
   the cloth's light (the material frame is the surface's own), up to four
   folds (lines along v at u = f0…f3), trims along the left side, the hem
   and the right side (`trimW` wide, `tl tb tr` on or off), and any traced
   region, brush or ribbon whose owner it is. The rig's `sway` moves the hem
   sideways (∝ v²) and `flare` widens it; the attachment never moves. Fill,
   folds and trims are one drawing operation.
2. **From a polygon to a surface, by competition.** After two rounds every
   hypothesis polygon of some size is also tried as a surface: its most
   horizontal top edge is the attachment, its lowest stretch (bottom 15 %
   of its height, from the first such point to the last, a notch included)
   is the hem, the two chains between are the sides (corners kept). The
   surface is fitted for two sweeps and kept when the picture is not worse
   by more than a drawing operation; it must stay usable when swayed and
   flared to the rig's extremes (a deep notch that turns cells over under
   sway keeps the polygon). On a surface the tracer reads folds (narrow
   ridges or valleys of the column brightness along v) and trims (a band
   of one colour along the inside of a side or the hem, unlike the cloth)
   before the inner patches, so a trim the surface explains is not traced
   again as ribbons.
3. **ShapeHypothesisValidation.** Where an object is the top layer but the
   picture shows what lies behind it (a ghost: the colour behind is within
   22 of the target and closer than the object's own), the hypothesis is
   too wide. With more than 15 % ghost the object competes with variants
   of itself: narrowed (each corner pulled toward the middle as far as it
   pays; radii or stroke widths scaled down), drawn one layer further back
   (behind the nearest earlier object it overlaps, never behind its
   owner), or structure only (its geometry stays for the rig, unpainted).
   It is painted in the colour of what it does explain during the trial.
   The silhouette tracer no longer learns its palette from ghost pixels,
   so it clips what remains. A head is left to its own silhouette offsets.
4. **Mirrored and repeated instances.** Mirror pairs are found from the
   structure: two objects of one type and size, owned alike, whose
   geometry lies on itself when one is mirrored across the vertical line
   between them (12 % of their size). A traced detail of one, carried
   into the other's frame and mirrored across that frame's middle (−u for
   centred frames, 1 − u for 0..1 frames, −v across a spine), that lies on
   a detail of the other replaces it as an instance (`twin=`): one
   template, two instances, each with its own offset (du, dv) and width
   (ws) in its own owner's frame, so each follows its own owner. It is
   kept when the picture loses at most a drawing operation. A detail with
   no counterpart is offered to the other side as a new instance. An
   instance is written without points, ranked and budgeted with its
   template, and counted apart (unique templates + instances).
5. **Competition between representations.** A long thin patch is tried
   both as a ribbon and as a region; the region is kept when it explains
   10 % more (the elephant's straps). Any traced detail of a swinging
   stroke or a surface is accepted only if it follows its owner to the
   rig's extremes (the rig's own tests, run before acceptance). A last
   check before saving drops any framed detail of a surface or a swinging
   stroke that still slides off at the extremes (with its instances), and
   switches off a surface's trim or fold that leaves the surface.

Also: `EvgScene.walkPose(phase, amount)` reads a front-view walk cycle
from the structure (legs: strokes attached to the body hanging down from
its lower half; arms: attached higher; tails swing; surfaces sway a
quarter step behind; the body sways over the standing leg and bobs). The
demo page has a walk button and phase / step sliders. Anatomical landmark
weights (`--landmarks g`: the face's silhouette edge, joints, the tips of
stroke chains and what hangs on them, a hand) are implemented and
measured, but off by default: on the test pictures they lowered the
landmark-area error only on the full-body figure and raised the total
error everywhere (see the table).

Results (same pictures and hypotheses; mean error per pixel, operation
budget unchanged; "ribbon" is the previous section's result):

| picture | ribbon @80 | now @80 | now @40 | operations | templates + instances | SVG paths | scene B | rig |
|---|---|---|---|---|---|---|---|---|
| cat | 18.7 | 18.6 | 21.6 | 110 | 110 + 0 | 143 | 31847 | 8/8 |
| dog | 19.1 | 20.1 | 23.7 | 108 | 108 + 0 | 138 | 32570 | 8/8 |
| wolf | 18.0 | 17.0 | 20.8 | 114 | 114 + 0 | 141 | 30812 | 8/8 |
| elephant | 23.4 | 22.0 | 26.2 | 115 | 115 + 0 | 134 | 32778 | 8/8 |
| dolphin | 16.2 | 16.6 | 18.7 | 77 | 77 + 0 | 99 | 25609 | 8/8 |
| orca | 18.4 | 16.5 | 18.4 | 77 | 77 + 0 | 103 | 24814 | 8/8 |
| full-body cat | 16.8 | 15.1 | 19.2 | 234 | 230 + 4 | 341 | 75561 | 8/8 |

Rig 8/8 holds at full detail, at 40 and at 80 operations (walk included).
The dog is worse because its scarf became a surface: locally the surface
wins, but the later tracing lands worse (without surfaces 19.4). Landmark
weight 1.0 on the full-body cat: landmark-area error 28.5 → 26.5, total at
80 operations 15.1 → 15.8; weight 0.5 on the head cat raised both.

## Semantic local budget (2026-12-05)

One global order spent a budget of 80 operations where the picture loses
most pixel error, so the full-body figure's face got 14 of them and the
cape and torso the rest. Now the budget is shared between groups read from
the structure (`--local 0|1`, on by default):

| group | objects |
|---|---|
| face | the head and everything it owns (eyes, nose, mouth, brows, their details) |
| ears | ear strokes and what they own |
| hands/feet | the end object of a limb chain (owned by a spine stroke, owning none) |
| garments | surfaces and what they own |
| body | the rest |

A group's share is importance (face 3, ears 1.5, hands/feet 1.5, body 1,
garments 0.7) × visual complexity (the target's mean gradient on the
group's visible pixels against the figure's, 0.5–2) × animation
sensitivity (face 1.5 when it has eyes or a mouth, swinging groups 1.2,
surfaces 1.1) × √(the group's share of the visible area). Base shapes and
features (levels 0 and 1) stay first for every group; the details after
them are dealt out so that at every budget each group has had about its
share, and a group that runs out leaves the rest to the others. Within a
group the order is by gain, a detail of an eye, the mouth, a brow or the
nose counting double. Because it is still one rank order, every budget
(20, 40, 80, 160, …) gets its own share and the scene format and player
are unchanged.

Two new measures: the face error (mean colour distance on the pixels where
the face group is the top layer) and the face animation error (in five
poses: rest, eyes shut, gaze left, gaze right, mouth open, the drawing at
the budget against the full drawing in the same pose, over the face's
box). The run prints both orders side by side.

Results (error = mean over the picture; face = mean over the face's
pixels; face animation = the five-pose measure, 0 when the budget paints
the whole face):

| picture | budget | error global → local | face global → local | face animation global → local | face operations global → local |
|---|---|---|---|---|---|
| full-body cat | 80 | 15.06 → 16.74 | 43.5 → 31.1 | 17.2 → 8.1 | 14 → 32 |
| full-body cat | 160 | 12.81 → 13.64 | 32.0 → 28.9 | 5.6 → 1.9 | 28 → 45 |
| cat | 80 | 18.61 → 19.18 | 34.0 → 27.3 | 6.8 → 1.6 | 27 → 43 |
| dog | 80 | 20.14 → 21.84 | 27.5 → 25.3 | 3.1 → 0.7 | 33 → 51 |
| wolf | 80 | 17.04 → 19.93 | 31.3 → 30.7 | 2.6 → 1.3 | 34 → 52 |
| elephant | 80 | 22.02 → 24.27 | 27.0 → 25.1 | 6.3 → 5.6 | 29 → 47 |
| dolphin, orca | 80 | no change (77 operations in all) | | | |

At 160 the head pictures paint everything either way. The local budget
does what it is for: at 80 operations the full-body cat's face is as good
as with 160 in the global order (31.1 against 32.0) and animates with
half the error, and the head cat's face at 80 equals its full detail. The
price is total error (+0.6 to +2.9 at 80), because the cape and the torso
lose details that cover many pixels. Operations and SVG paths stay within
the budget (paths 113 against 114 at 80 for the full-body cat).

## The face's geometry and the quality ceiling (2026-12-05)

More operations for the face brought more fur detail but not a better
face: the base shapes under the details stayed as round as the
hypothesis. Three changes, all general:

1. **A geometry round for the face** (`--faceround 0|1`, on). After the
   main rounds and before validation and tracing, the face group's base
   objects (head, eyes, nose, brows, mouth, the face patch) are fitted
   again for seven sweeps with steps from twice to a quarter of the usual
   and three times the usual reach from the hypothesis. The head's outline
   doubles from 16 to 32 offsets first (each new point starts on the chord
   between its neighbours, so nothing moves until fitted): cheeks, jaw and
   chin can take their own shape. Eyes have two new shape parameters,
   fitted only here: `almond` (0 an ellipse, up to 0.9 pointed corners;
   iris, pupil, shine and lid follow the pointed opening, and the rig's
   gaze and blink tests use it) and `slit` (a pupil up to a vertical slit,
   never past the iris). No operation is added: the same primitives get
   better shapes, so every budget gains.
2. **Order by benefit** (`--order benefit|share`, benefit by default).
   After base shapes and features, each detail's priority is
   P = gain × the group's semantic weight (importance × animation
   sensitivity) / the operation's cost (a ribbon or a surface pays a
   quarter more for every band past the first). The next operation goes
   where P is highest; a simple eye no longer takes a fixed share. The
   fixed shares of the previous section stay available as `share`.
3. **Four resolutions, reported apart** for each group: geometry (fitted
   shape parameters and control points), appearance (painted parts,
   colour and light parameters), rig (animation parameters and offsets)
   and strokes (drawing operations). Tracing can weigh the face and head
   k times (`--faceweight k`, 1 by default).

New measures: face geometry error (mean difference of the luminance
gradient, clipped at 60, between target and drawing over the face's box:
where the edges are, not their colours), silhouette error (share of the
figure's pixels that are paper in one of target and drawing), and the
face is measured on a fixed box taken from the hypothesis as given, so
runs with and without the geometry round are compared on the same pixels.

The quality ceiling: separate budgets for face+head (face and ears) and
for the rest. "ops" is what the face and head actually paint; the tracing
does not find more.

| picture | test | error | face | face geometry | silhouette % | face animation | ops face+head + rest |
|---|---|---|---|---|---|---|---|
| full-body cat, round | A 40+40 | 16.60 | 29.5 | 14.9 | 4.02 | 2.2 | 40 + 40 |
| | B 80+40 | 16.54 | 29.3 | 14.9 | 4.01 | 0 | 60 + 40 |
| | D 320+80 | 13.95 | 29.3 | 14.9 | 3.91 | 0 | 60 + 80 |
| full-body cat, no round | A 40+40 | 16.57 | 27.8 | 14.6 | 4.04 | 4.6 | 40 + 40 |
| | B 80+40 | 16.43 | 26.2 | 14.1 | 4.01 | 0 | 68 + 40 |
| | D 320+80 | 13.85 | 26.2 | 14.1 | 3.91 | 0 | 68 + 80 |
| full-body cat, round, face ×4 in tracing | B 80+40 | 16.43 | 26.2 | 13.8 | 4.04 | 1.5 | 80 + 40 |
| | C 160+40 | 16.41 | 26.3 | 13.9 | 4.02 | 0 | 88 + 40 |
| cat, round | A 40+40 | 18.12 | 33.2 | 12.5 | 11.37 | 5.7 | 40 + 40 |
| | B 80+40 | 17.53 | 30.8 | 12.3 | 11.12 | 0.9 | 60 + 40 |
| cat, no round | A 40+40 | 18.71 | 35.2 | 12.6 | 11.85 | 6.8 | 40 + 40 |
| | B 80+40 | 17.73 | 31.3 | 12.1 | 11.68 | 0.9 | 58 + 40 |
| dog, round | A 40+40 | 19.27 | 21.1 | 8.4 | 4.48 | 2.5 | 40 + 40 |
| | B 80+40 | 18.97 | 20.0 | 8.3 | 4.42 | 0 | 55 + 40 |
| dog, no round | A 40+40 | 20.22 | 25.0 | 9.2 | 5.09 | 2.6 | 40 + 40 |
| | B 80+40 | 19.79 | 23.5 | 9.1 | 5.07 | 0 | 59 + 40 |

C (160+40) equals B wherever the face saturates. With the benefit order
and the round, the global 80 errors are: full-body cat 15.72 (was 15.06
global, 16.74 shares), cat 18.18 (18.61 / 19.18), dog 19.36 (20.14 /
21.84). Rig 8/8 at full detail, 40 and 80 everywhere.

What it says: the budget is not the limit. Every face saturates at 55–90
operations; giving it 160 or 320 adds nothing, because the tracer does not
find more patches worth an operation. The geometry round helps where the
hypothesis was off (dog: face 25.0 → 21.1, edges 9.2 → 8.4, silhouette
5.1 → 4.5 %; head cat face 35.2 → 33.2) and on the full-body cat it
narrows the jaw and gives the cheeks an angle, but its face pixel error
is worse (26.2 → 29.3) because the tracing that follows explains less.
The eyes did not take pointed corners on these pictures (almond ≤ 0.2).
The limit is the representation of the face: a head loop with offsets,
an elliptical face patch and fur as flat patches; what the target has
(spiky cheek fur, a pointed chin, a muzzle that is a shape of its own)
needs face primitives of their own, not more operations.

## The structural eye: a model that replaces a model (2026-12-06)

The face budget test showed that more operations no longer improve the
face: the shapes under them are the limit, the eyes first (a dominant
upper lid over an ellipse, a flattened iris, a weak pupil). The fix is not
another primitive on top but a second hypothesis for the whole eye that
the optimiser may choose instead of the first:

- **Model 1, the structural eye** (`model=1` on an `eye`). Two corners are
  landmarks (`cornerL`, `cornerR`: heights in units of h). The upper and
  the lower lid are curves of their own between them: height (`upA`,
  `loA`), skew of the peak toward a corner (`upB`, `loB`) and roundness
  (`upP`, `loP`, from round to flat and pointed). The opening between the
  lids is the eye's fill and the mask: iris, pupil (round to slit) and
  shine are their own shapes clipped into it. The upper lid line follows
  the upper lid and continues past either corner as a wing (`wing0`,
  `wing1` in w, angle `wingA`); a lower lid line (`lower`, width `lowW`)
  follows the lower lid. Opening and shutting moves both lids toward a
  line a fifth of the way up from the lower one, so a shut eye is a line
  and nothing of iris or pupil shows; the rig's blink and gaze tests use
  the lids as the opening. The upper lid line is now a feature (level 1),
  ranked with sclera, iris and pupil.
- **A contour reference** (tracing used as a geometric observation, not
  as the drawing). In the eye's box the opening's pixels are those closer
  to the eye's own iris colour (and its sclera colour, when that is unlike
  the skin) than to the owner's skin colour; dark pixels are lines. Their
  extent gives the corners, the opening's columns give the two lid
  profiles (upper quartile for the height), dark pixels above the opening
  give the lid line's thickness and those past the corners the wings.
- **Competition of models.** In the face's geometry round each eye is
  fitted three ways: as the ellipse it is, as the structural eye started
  from the ellipse, and as the structural eye started from the contour
  reference. The lowest error in the eye's box, plus a drawing operation
  for the lower lid line when it is painted, wins; the whole model is
  replaced, not only its parameters (`--eyemodel 0|1`).
- **The eye test** (`--focus <object> --budgets 4,8,16`): one object and
  what it owns on its own operation budget, everything else painted in
  full; error and edge error in its box; a picture with the target, the
  budgets and the poses (half shut, shut, gaze left, right, up) at full
  detail and at the second budget.

Results:

| eye | model | eye box error at 4 / 8 / full | edges | ops used |
|---|---|---|---|---|
| close-up (240×160 crop, scale 2) | structural, from the contour reference | 27.7 / 27.0 / 27.0 | 6.8 | 6 |
| | ellipse (`--eyemodel 0`) | 24.8 / 23.7 / 23.7 | 6.2 | 5 |
| full-body cat's eye (100×70 crop) | ellipse kept (both structural candidates lost) | 26.3 / 24.9 / 24.9 | 6.5 | 5 |

In the close-up the structural eye from the contour reference won the
competition clearly (box error before tracing 3.47 M → 2.75 M, the
ellipse refit 3.31 M), and it has the target's shape: pointed corners, the
iris filling the opening, the slit pupil, the lid line with its wing. The
final pixel error is still higher than the ellipse's, because with the
ellipse the tracer adds patches under the eye that the structural eye no
longer needs to mask. In the whole characters the structural eye replaced
the ellipse for eye_r of the full-body cat, the cat and the dog (the cat's
from the contour reference, box error −15 %) and the ellipse stayed for
eye_l; totals at 80 operations did not move (15.7, 18.3, 19.3) and the rig
passes 8/8. Every eye uses all its operations by 4–8: the budget is not
what limits it.

## A shared vocabulary: the aperture (2026-12-07)

**Architecture rule.** No algorithm, special case, fix or default value
is written for one species, character type or picture (no `fitCatEye`,
`fitDogMuzzle`). Species and sex may have their own feature sets: which
parts a character has and how they combine is semantic and may differ.
What recognises, reconstructs and animates those parts is a small set of
shared mechanisms, the geometric vocabulary, and the semantics choose and
combine them:

| mechanism | used for |
|---|---|
| opening (aperture) | eye, mouth, muzzle; a shell |
| bending stroke | ear, tail, trunk, branch, tentacle |
| articulated chain | arm, leg, wing, robot arm |
| deforming surface | cheek, garment, fin, leaf |
| hybrid silhouette | head, fur, hair, rock |
| masked moving inner object | pupil, tongue, a mechanical part |
| RibbonStroke | lid, lip, seam, collar |

Learning models and heavy optimisation may choose and combine the
mechanisms later; the result stays a light, explicit vector program.

**The aperture** is the first mechanism made shared. Two edge curves
between two shared corners (landmarks), each with height, skew and
roundness; a meeting line where they close (`meet`: a fifth up from the
lower edge for an eye, near the upper edge for a mouth, where the jaw
comes up); the opening as the fill and as the mask of whatever is inside
it; a line along the upper edge. Only the frame differs: a centred frame
(`cx cy w h tilt`, the eye) or a corner frame (`x0 y0 → x1 y1`, mouth and
muzzle; across in half the corner distance). The structural eye of
2026-12-06 is now this mechanism (`apEdges`, `apClamp`, `apQ`,
`apOutline`, `apEdgeLine`), and `model=1` on a mouth or a muzzle builds
the same five parts as before (inside, tongue, lip, cheek lines) from it.
A quadratic mouth edge is the aperture's edge at roundness 1, so the
conversion is exact. The rig's checks (corners at the anchors, the tongue
in the opening, blink) read the opening through the same functions.

The fitter's model competition, contour reference and box are shared too
(`tryApertureModel`, `apertureReference`, `apBox`): the inner colours are
the object's first two parts (sclera and iris, inside and tongue), the
line colour is its upper-edge line, and a dark pixel nearer the inner
colour than the line's counts as opening (a mouth's inside is dark). A
replacement now has to beat the old model by 3 % in its box; within that
the difference is the fit's noise (the dog's muzzle won by 0.1 % and
made the face worse).

**The opening is a cavity.** A mouth's inside takes the darker half of
what it covers, as a line does, and the white of an eye the lighter
half. Before this the fitter used the dog's mouth opening as a light
patch for the jaw's shading, and no mouth was seen at all.

Results at 80 operations (benefit order), before → after:

| | total | face | face animation | rig |
|---|---|---|---|---|
| dog | 19.36 → 18.90 | 20.82 → 19.78 | 1.97 → 0.69 | 8/8 |
| wolf | 17.75 → 17.84 | 25.49 → 26.25 | 2.42 → 1.85 | 8/8 |
| cat | 18.31 → 18.98 | 33.18 → 35.10 | 4.94 → 3.50 | 8/8 |
| full-body cat | 15.69 → 15.70 | 30.05 → 30.40 | 5.3 → 5.4 | 8/8 |

The dog's mouth now reads as a dark opening that smiles and opens. Of
the mouths only the full-body cat's took the aperture model (from the
contour reference, box error −8 %); the others are already apertures at
roundness 1 in effect, and on the dog and the wolf the contour reference
found the muzzle's mouth twice too wide (it follows the muzzle's dark
lines). The cat's mouth is wrong in both versions: in the face round it
slides onto the jaw's contour line, a dark edge next to it. That is a
correspondence error; the fix is the vocabulary's attachment points (the
mouth held under the nose), not a cat rule.

## Not yet

- The aperture's contour reference reads colours; on a small eye (the
  full-body cat's) and on a mouth it is not exact enough to win. An edge
  has no cusp yet, so a mouth shaped like ω or an M-shaped upper lip is
  out of reach. The head's silhouette is not a shared mechanism yet.
- Objects are not held to each other by attachment points: a mouth can
  slide onto a nearby contour in the face round.
- Generality is tested on animals only; humans, fantasy creatures,
  robots, plants and objects need test pictures and hypotheses.

- A face saturates at 55–90 operations: the tracer finds no more patches
  worth one. Cheek fur, a pointed chin and the muzzle need face primitives
  of their own.

- The local budget's shares are static: a close-up, speech or a walk does
  not yet move operations to the face, the mouth or the legs.
- The face is measured by pixels on its own area and by the five-pose
  animation error; there is no separate landmark, expression or style term.
- The hypothesis is written by hand (or by an AI reading the picture); there
  is no automatic object detection.
- One two-tone step per object; no highlights or brush texture.
- Line roles come from where a line lies in its owner's frame, not from
  recognising what it is.
- Children are not stored relative to their parent, so fitting the head does
  not carry the eyes along (the rig's group transform does).
- The walk cycle is a front view only, and the rig moves whole objects:
  a knee does not bend.
- A surface is one Coons patch; a cape whose hem is cut deep (between the
  legs) stays a polygon, since its cells turn over when it sways.
