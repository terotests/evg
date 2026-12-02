# SSR test characters

Synthetic characters drawn for the SSR tests (no third-party images), each
with a hand-written hypothesis, to check that the scene model, the line
search and the rig are not tuned to one picture:

| | style |
| --- | --- |
| `cat` | flat colours with ink outlines, front view |
| `bird` | profile, soft gradients, no outlines |
| `frog` | bold flat shapes, eyes in sockets on top of the head |

The PNGs are the SVGs rendered at 114 × 114 px. Run one:

```
npm run storm:scene -- storm/ssr/fixtures/cat.png storm/ssr/fixtures/cat.scene /tmp/cat --name cat
```
