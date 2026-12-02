# SSR test characters

Synthetic characters drawn for the SSR tests (no third-party images), each
with a hand-written hypothesis, to check that the scene model, the line
search and the rig are not tuned to one picture:

| | style |
| --- | --- |
| `cat` | flat colours with ink outlines, front view |
| `bird` | profile, soft gradients, no outlines |
| `frog` | bold flat shapes, eyes in sockets on top of the head |

The fitter reads PNG; render an SVG at 114 × 114 px first (the repository
does not keep PNGs), for example with Playwright:

```
node -e "const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:114,height:114}});await p.goto('file://'+require('path').resolve('storm/ssr/fixtures/cat.svg'));await p.screenshot({path:'/tmp/cat.png'});await b.close()})()"
npm run storm:scene -- /tmp/cat.png storm/ssr/fixtures/cat.scene /tmp/cat --name cat
```
