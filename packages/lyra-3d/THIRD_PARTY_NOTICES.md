# Third-party notices

Lyra 3D is distributed under the MIT License in `LICENSE`. Its Three.js-backed engines render with
three.js, which this package declares as an optional peer dependency so applications using only
zero-Three entry points (`graph-gl2`, `graph-layout`, `xr`) avoid installing it, and applications
that also use three.js share one copy across minor releases. Lyra 3D's published modules contain no
three.js source. The three.js license is reproduced here for applications that bundle both.

## three >=0.188.0 <1

License: MIT

Source: [github.com/mrdoob/three.js](https://github.com/mrdoob/three.js)

```
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```
