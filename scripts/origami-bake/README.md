# Origami Ultra offline geometry research

The runtime must play verified geometric paths without network access or per-card simulation. Do not treat a generic folding vignette or a final raster crossfade as a physically verified species model.

## Crane

Pinned source: [FoldLab resolved crane](https://github.com/FoldLab/fold-spec/tree/e8d256cf094389298d292e34a2de3e65e97dd52e/examples/crane), MIT. Use the full resolved document, not the text-only counterpart. The source includes 40 operations and approximately 0.1485% maximum relative edge interpolation error, but explicitly does not certify finite-thickness contact or self-collision. The converter preserves sampled paths and evaluates analytic folds, validates continuous edge lengths after quantization, and outputs an offline playback asset.

```sh
python3 scripts/origami-bake/packFoldSpec.py crane.fold.json src/themes/origami/ultra/craneBakedData.ts --expected-sha256 a929fd12bac4d89bd050f643d66408cb8421d94842cf13dbc1e4bdde215c9995
```

## Other species

Origami Odyssey ([MIT source, pinned 8c396e3](https://github.com/robbwdoering/origamiodyssey/tree/8c396e3332cfd5dc62b4c2fd861eeda7fe6b8150/client/src/anim/folds)) offers 24 crane and 28 butterfly teaching steps. Endpoint reconstruction is promising; direct angle interpolation fails substantially at coupled collapses. A prototype distance projection repairs sampled edge lengths but may switch branches and produce discontinuous motion. Do not ship those paths as verified continuous folding. Research references do not confer rights to redistribute source diagrams or videos.

| Species | Reference | Status |
|---|---|---|
| Crane | FoldLab | Resolved geometry, packed and integrated for visual acceptance |
| Butterfly | Origami Odyssey | Crease/step data, continuous solver required |
| Whale | https://jonakashima.com.br/2017/10/28/origami-whale/ | Guide; geometry and rights not established |
| Wolf | https://jonakashima.com.br/2017/01/22/origami-wolf/ | Guide; geometry and rights not established |
| Rabbit | https://www.youtube.com/watch?v=UEaW0AzrxHk | Guide; geometry and rights not established |
| Fox | https://www.haradaeigo.com/origami/en/m/fox-challenge/ | Guide; geometry and rights not established |
| Elephant | https://origami.me/elephant/ | Guide; geometry and rights not established |
| Turtle | https://www.youtube.com/watch?v=DXmwu2_B8ro | Guide; geometry and rights not established |
| Koi | https://origami.me/koi/ | Guide; check initial paper aspect ratio |
| Owl | https://www.youtube.com/watch?v=Hn8N21VczTU | Guide; geometry and rights not established |

The initial crane bake contains 2,834 poses, 40 operations, up to 208 triangles, and maximum continuous relative edge error 0.0014790077466081408. Source SHA-256: a929fd12bac4d89bd050f643d66408cb8421d94842cf13dbc1e4bdde215c9995. The runtime decodes at most three operations at a time and projects the source geometry into the original animal staging box. The final pose crossfades to QuestUI's approved original artwork; the painter-style depth approximation is not a collision/contact certification. Unresolved species retain their approved resting artwork and articulated gestures. The disconnected generic vignette is disabled in the runtime until resolved models exist.

The dedicated bake workflow now verifies byte-for-byte reproduction of the committed TypeScript asset, without dumping the geometry into logs. It downloads only the pinned public input document and does not execute upstream code. Normal Discord builds require neither Python nor network access.

Release decision: folding reveal is disabled for every species. The baked crane and converter remain offline research assets; no dashboard runtime imports the playback module. Re-enable only after visual and physical validation.
