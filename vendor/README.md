# Vendored libraries

`view3d.js` imports these two files and nothing else. Both are stored here as published; nothing is fetched from a CDN at run time.

| File | Library | Version | Licence | Bytes | gzip -9 | brotli |
|---|---|---|---|---:|---:|---:|
| `three-0.170.0/three.module.min.js` | three.js (r170), WebGL module build | 0.170.0 | MIT | 691,648 | 169,403 | 139,259 |
| `rapier3d-compat-0.19.3/rapier.js` | Rapier 3D, "compat" build with the WASM embedded as base64 | 0.19.3 | Apache-2.0 | 2,238,719 | 823,669 | 608,783 |
| **Both** | | | | **2,930,367** | **993,072** | **748,042** |

The licence texts are next to the files: `three-0.170.0/LICENSE` (1,081 bytes) and `rapier3d-compat-0.19.3/LICENSE` (11,343 bytes).

A host that gzips JavaScript (GitHub Pages does) sends about 993 KB for the two libraries on first use, and about 748 KB if it serves brotli.
Sizes were measured on these exact bytes with zlib `gzipSync(level 9)` and `brotliCompressSync` (default quality); `bun tools/sizes.mjs` prints them again, together with `view3d.js`.

## Where they came from

| File | Source | npm integrity of the tarball | SHA-256 of the file |
|---|---|---|---|
| `three.module.min.js` | `package/build/three.module.min.js` in https://registry.npmjs.org/three/-/three-0.170.0.tgz (same bytes as https://unpkg.com/three@0.170.0/build/three.module.min.js) | `sha512-FQK+LEpYc0fBD+J8g6oSEyyNzjp+Q7Ks1C568WWaoMRLW+TkNNWmenWeGgJjV105Gd+p/2ql1ZcjYvNiPZBhuQ==` | `08fd7545d13d2c7fb65ab691530a802dafefd638596501854f267d0fb13c39e7` |
| `rapier.js` | `package/rapier.mjs` in https://registry.npmjs.org/@dimforge/rapier3d-compat/-/rapier3d-compat-0.19.3.tgz (same bytes as https://unpkg.com/@dimforge/rapier3d-compat@0.19.3/rapier.mjs) | `sha512-mMVdSj1PRTT108s9Swbu2GQOmHbn8kbJANRV5xfczL3s0T4vkgZAuoMRgvBzQcHanpKusbC0ZJj6z3mC3aj3vg==` | `bce2c762b440101ebf8cbff038a71fe1884488becd0a53b9a7c0a7e3daf13a2b` |
| three.js `LICENSE` | `package/LICENSE` in the same three tarball | | |
| Rapier `LICENSE` | https://raw.githubusercontent.com/dimforge/rapier.js/v0.19.3/LICENSE (the npm tarball ships no licence file) | | |

Both tarballs were checked against the integrity value the npm registry lists before anything was copied out of them.

Two things differ from the published packages, neither in the bytes:

- `rapier.mjs` is stored as `rapier.js`. Some static hosts do not serve `.mjs` with a JavaScript MIME type, and a module with the wrong MIME type does not load. The content is unchanged, so the SHA-256 above matches the published `rapier.mjs`.
- The source maps are not vendored. `rapier.js` ends with a `sourceMappingURL=rapier.mjs.map` comment, so browser developer tools will ask for that file and get a 404 when they are open. Pages themselves never request it.

## Why these versions

Measured on the published files while choosing:

| Candidate | Bytes | gzip -9 | Note |
|---|---:|---:|---|
| three 0.162.0 `three.module.min.js` | 678,491 | 166,876 | |
| three 0.170.0 `three.module.min.js` | 691,648 | 169,403 | chosen: the last release with one minified WebGL file |
| three 0.184.0 `three.core.min.js` + `three.module.min.js` | 749,220 | 185,601 | two files |
| three 0.188.0 `three.core.js` + `three.module.js` | 2,176,000 | 426,700 | current release; ships no minified build |
| rapier3d-compat 0.14.0 | 2,059,628 | 755,455 | |
| rapier3d-compat 0.17.3 | 2,407,199 | 883,645 | |
| rapier3d-compat 0.19.3 | 2,238,719 | 823,669 | chosen: newest release before the size jump |
| rapier3d-compat 0.20.0 | 2,857,590 | 1,069,444 | |
| rapier3d-compat 0.21.0 | 4,340,292 | not measured | current release |

## Licences

- three.js: MIT, Copyright 2010-2024 three.js authors.
- Rapier: Apache-2.0, Dimforge. The WASM inside is compiled from Rust crates (Rapier, Parry, nalgebra and their dependencies). Those are published under Apache-2.0 or MIT, but I did not audit the dependency tree crate by crate.

Both allow free use, including commercial use, as long as the licence texts stay with the files. No other third-party code, font, image or texture is used: every texture in the view is drawn at run time by `view3d.js`.

## Rapier works as a plain ES module

`import RAPIER from "./vendor/rapier3d-compat-0.19.3/rapier.js"` followed by `await RAPIER.init()` runs in a browser with no build step and no extra request (the page's network log shows six requests, all to its own host), so the cannon-es fallback was not needed.
Its loader calls the WASM glue with an old argument style and the glue prints one `console.warn` about it; `view3d.js` hides that one line while `init()` runs.
