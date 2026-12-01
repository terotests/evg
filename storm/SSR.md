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
| `<name>.html` | animation page: sliders for the rig (eyes, gaze, smile, mouth, ears, brows, head tilt) |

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
5. **Export**: scene text, program JSON, SVG, animation page.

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

## Object types

| type | parameters | primitives |
| --- | --- | --- |
| `head` | cx cy rx ry top jaw tilt, sil (16 outward offsets) | closed Bézier: an ellipse whose top and jaw widths vary, then its own silhouette (cheeks, chin, asymmetry) |
| `ellipse` | cx cy rx ry tilt, sil (12 offsets) · material | ellipse (chest …) |
| `muzzle` | anchors x0 y0 (corner L) x1 y1 (corner R) upper (upper lip) lower (jaw); padH padOut notch, mouth and tongue params, cheek creases, chinDrop chinW · rig: smile, open | one structure: upper-lip pad, mouth opening, tongue, lip line, cheek creases and chin line hang on the four shared anchors; the pad's lower edge *is* the mouth's upper edge, so they are fitted and animated together. Shadow below the jaw belongs to the head's material, not to the muzzle |
| `ear` | pts (spine) wl wr (half width per spine point on each side) rootRound tipRound · rig: swing | structural stroke: a closed outline around a spine, asymmetric width, shaped ends; swing bends the spine progressively |
| `eye` | cx cy w h tilt iris pupil gazeX gazeY shine shineX shineY lid · rig: open | sclera, iris, pupil, shine (kept inside the sclera), upper lid stroke |
| `nose` | cx cy w h top jaw tilt | rounded closed shape and its shine |
| `mouth` | x0 y0 x1 y1 (corners) upper lower lip tongueX tongueY tongueW tongueH cheekLX cheekLY cheekRX cheekRY · rig: smile | opening, tongue (kept inside), lip line and two branches into the cheeks |
| `brow` | x0 y0 x1 y1 bend width · rig: lift | one stroke |
| `blob` | pts | free closed shape (clothes, a scarf …) |
| `stroke` | pts width root tip | free brush stroke (a line) |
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

## Not yet

- The hypothesis is written by hand (or by an AI reading the picture); there
  is no automatic object detection.
- One two-tone step per object; no highlights, outlines or brush texture.
- No levels of detail yet (a coarse program first, strokes added while they
  pay for themselves).
- Children are not stored relative to their parent, so fitting the head does
  not carry the eyes along (the rig's group transform does).
