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
   structure but cannot replace it. Between rounds each part takes the mean
   target colour where it is the visible top layer (lines take the darker
   half, so a line a pixel off its edge stays a line).
5. **Export**: scene text, program JSON, SVG, animation page.

## Object types

| type | parameters | primitives |
| --- | --- | --- |
| `head` | cx cy rx ry top jaw tilt | closed Bézier: an ellipse whose top and jaw widths vary |
| `ellipse` | cx cy rx ry tilt | ellipse (muzzle, chest …) |
| `ear` | x0 y0 (root) x1 y1 (tip) bend width root tip · rig: swing | one bending, tapering brush stroke |
| `eye` | cx cy w h tilt iris pupil gazeX gazeY shine lid · rig: open | sclera, iris, pupil, shine (kept inside the sclera), upper lid stroke |
| `nose` | cx cy w h top jaw tilt | rounded closed shape and its shine |
| `mouth` | x0 y0 x1 y1 (corners) upper lower lip tongueX tongueY tongueW tongueH cheekLX cheekLY cheekRX cheekRY · rig: smile | opening, tongue (kept inside), lip line and two branches into the cheeks |
| `brow` | x0 y0 x1 y1 bend width · rig: lift | one stroke |
| `blob` | pts | free closed shape (clothes, a scarf …) |
| `stroke` | pts width root tip | free brush stroke |

Every object also has the rig parameters `dx dy rot`, which move it and
its children as a group in the SVG.

## Scene text

```
# type   name     parent  parameters and part colours
ellipse  chest    -       cx=58 cy=86 rx=26 ry=18 color=#d9a86a
blob     scarf    chest   pts=30,76;45,82;60,86;74,80;72,92;62,104;46,105;38,94
head     head     -       cx=60 cy=38 rx=25 ry=32 top=0.95 jaw=0.75 tilt=6
ear      ear_l    head    x0=33 y0=17 x1=25 y1=60 bend=-5 width=20
eye      eye_l    head    cx=51 cy=30.5 w=5 h=4 iris=3.6 pupil=2.2 gazeX=-0.45
nose     nose     head    cx=68 cy=43 w=7 h=5.5 jaw=0.55
mouth    mouth    head    x0=50 y0=55 x1=69 y1=57 lower=8.5 tongueW=6 tongueH=4
```

Source pixels, degrees. `color=` sets the first part; other parts by name
(`iris=#503020`). Parameters left out take the type's defaults.

## Result on the 114 px dog avatar

14 objects, 27 primitives, 133 fitted parameters; mean colour error 38
(hypothesis) → 21 after fitting, about 4 s. StrokeTrace on the same picture:
116 strokes, error 15. SSR gives up pixel accuracy for structure: every
primitive is a named part that can be moved.

## Not yet

- The hypothesis is written by hand (or by an AI reading the picture); there
  is no automatic object detection.
- No fur strokes, outlines or shading inside an object: each part is one
  flat colour.
- Children are not stored relative to their parent, so fitting the head does
  not carry the eyes along (the rig's group transform does).
