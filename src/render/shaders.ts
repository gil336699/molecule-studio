// GLSL for the three passes. All are RawShaderMaterial GLSL 3, so three.js adds no colour conversion: the numbers
// written are the sRGB values of the recipe, as in Illustrate's own output.
//
// 1. Atoms: each atom is a camera-facing square; the fragment shader cuts the sphere out of it, writes its true depth,
//    and stores view z (Å), atom index + 1, and the sphere's normal (x, y) in one RGBA32F target.
// 2. Shadow: Illustrate's conical shadow, sampled on its own 316-point grid, scaled from pixels to ångströms.
// 3. Compose: flat colour x shadow, fog, then the ink. Two line models: Illustrate's graded contour, subunit and
//    residue outlines, or the drawing lines of gil336699.github.io's 3D viewer (depth steps and folds).

/**
 * The atoms' vertex shader. With `cut`, a cutaway takes away lipids: aCut holds each sphere's lipid middle and 1 (0
 * for spheres it never cuts), and a lipid whose middle is nearer the viewer than uCutCenter (the protein's middle)
 * is moved off the picture, from every pass at once. cutAway in lib/marks makes the same test for the marks.
 */
export const atomVertex = (cut: boolean) => /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform float uRadiusScale;
in vec3 position;
in vec3 aCenter;
in float aRadius;
in float aIndex;
out vec2 vUv;
out vec3 vCenter;
out float vRadius;
flat out float vIndex;
${cut ? 'in vec4 aCut;\nuniform vec3 uCutCenter;' : ''}
void main() {${
  cut
    ? `
  if (aCut.w > 0.5 && (modelViewMatrix * vec4(aCut.xyz, 1.0)).z > (modelViewMatrix * vec4(uCutCenter, 1.0)).z) {
    vUv = vec2(0.0);
    vCenter = vec3(0.0);
    vRadius = 0.0;
    vIndex = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }`
    : ''
}
  vec4 c = modelViewMatrix * vec4(aCenter, 1.0);
  float r = aRadius * uRadiusScale;
  vUv = position.xy;
  vCenter = c.xyz;
  vRadius = r;
  vIndex = aIndex;
  // The square sits at the front of the sphere, so its depth is never behind the surface it carries.
  gl_Position = projectionMatrix * vec4(c.xy + position.xy * r, c.z + r, 1.0);
}`

export const ATOM_VERTEX = atomVertex(false)

export const ATOM_FRAGMENT = /* glsl */ `
precision highp float;
uniform mat4 projectionMatrix;
in vec2 vUv;
in vec3 vCenter;
in float vRadius;
flat in float vIndex;
layout(location = 0) out vec4 outData;
void main() {
  float d2 = dot(vUv, vUv);
  if (d2 > 1.0) discard;
  float nz = sqrt(1.0 - d2);
  float z = vCenter.z + nz * vRadius;
  vec4 clip = projectionMatrix * vec4(vCenter.xy + vUv * vRadius, z, 1.0);
  gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;
  outData = vec4(z, vIndex, vUv.x, vUv.y);
}`

/**
 * Meshes (cartoons, tubes, bonds, surfaces) write the same data as the atoms: view z, the sphere each vertex stands
 * for + 1 (flat, from the triangle's last vertex), and the normal's x and y, so every later pass treats them alike.
 */
export const MESH_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat3 normalMatrix;
in vec3 position;
in vec3 normal;
in float aGroup;
out vec3 vView;
out vec3 vNormal;
flat out float vIndex;
void main() {
  vec4 v = modelViewMatrix * vec4(position, 1.0);
  vView = v.xyz;
  vNormal = normalMatrix * normal;
  vIndex = aGroup;
  gl_Position = projectionMatrix * v;
}`

export const MESH_FRAGMENT = /* glsl */ `
precision highp float;
in vec3 vView;
in vec3 vNormal;
flat in float vIndex;
layout(location = 0) out vec4 outData;
void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  outData = vec4(vView.z, vIndex, n.x, n.y);
}`

export const FULLSCREEN_VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`

export const SHADOW_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2D;
uniform sampler2D tData;
uniform float uStep;     // grid step in pixels (Illustrate: 5)
uniform float uPxPerA;   // pixels per ångström
uniform float uCone;
uniform float uRise;     // Å
uniform float uStrength; // per sample
uniform float uFloor;
uniform int uStride;     // 1 = all 316 samples, 2 = a quarter of them, weighted x4 (while turning)
out vec4 outShade;
void main() {
  ivec2 size = textureSize(tData, 0);
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 d = texelFetch(tData, p, 0);
  if (d.y < 0.5) { outShade = vec4(1.0); return; }
  float count = 0.0;
  for (int i = -10; i <= 10; i++) {
    for (int j = -10; j <= 10; j++) {
      if (i * i + j * j > 100 || (i == 0 && j == 0)) continue;
      if (uStride == 2 && (((i + 10) & 1) != 0 || ((j + 10) & 1) != 0)) continue;
      ivec2 q = p + ivec2(floor(vec2(float(i), float(j)) * uStep + 0.5));
      if (q.x < 0 || q.y < 0 || q.x >= size.x || q.y >= size.y) continue;
      vec4 n = texelFetch(tData, q, 0);
      if (n.y < 0.5) continue;
      float dz = n.x - d.x;
      float r = length(vec2(float(i), float(j))) * uStep / uPxPerA;
      if (dz > uRise && r * uCone < dz + uRise) count += 1.0;
    }
  }
  float w = uStride == 2 ? 4.0 : 1.0;
  outShade = vec4(max(1.0 - count * w * uStrength, uFloor));
}`

export const COMPOSE_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2D;
precision highp int;
uniform sampler2D tData;
uniform sampler2D tShade;
uniform sampler2D tColor;  // per atom rgba8
uniform sampler2D tInfo;   // per atom: subunit, residue
uniform int uInfoWidth;
uniform bool uShadowOn;
uniform int uLineModel;    // 0 = Illustrate, 1 = drawing
uniform float uStep;       // kernel spacing in pixels (line weight)
uniform vec3 uInk;
uniform bool uWhite;       // fill white (ink on thin parts), but for highlighted residues (tInfo z = 1)
// Illustrate outlines
uniform bool uContourOn;
uniform vec4 uContour;     // low, high, depthMin (Å), depthMax (Å)
uniform bool uSubunitOn;
uniform vec2 uSubunit;
uniform bool uResidueOn;
uniform vec3 uResidue;     // low, high, gap
// drawing lines
uniform vec2 uDraw;        // depth step threshold (Å), fold threshold (1 - cos)
// line weights (Kulkarni 2017, "Use of variable line weights"): a heavier outside outline, medium chain lines
uniform sampler2D tNearest;  // nearest drawn pixel, from the jump flood
uniform float uOutline;      // width of the outside outline beyond the molecule's edge, px (0 = none)
uniform float uChain;        // half width of the lines between chains, px (0 = none)
uniform float uInside;       // opacity of the inside lines: below 1 where the parts drawn are too thin to hold them
// colour
uniform vec3 uFogColor;
uniform vec2 uFog;         // front, back
uniform vec2 uZRange;      // zMax, spread
uniform vec3 uBackground;
uniform float uBackgroundAlpha;
// 0 the picture; for designers' layers, which stack back into the picture with plain (normal) blending:
// 1 flat colour, 2 shadow (black, alpha = how much it darkens), 3 depth fade (fog colour), 4 lines (ink).
uniform int uPass;
out vec4 outColor;

const float FAR = -1.0e7;

vec4 data(ivec2 q) {
  ivec2 size = textureSize(tData, 0);
  return texelFetch(tData, clamp(q, ivec2(0), size - 1), 0);
}
float zOf(vec4 d) { return d.y < 0.5 ? FAR : d.x; }
int indexOf(vec4 d) { return int(d.y + 0.5) - 1; }
ivec2 cell(int i) { return ivec2(i % uInfoWidth, i / uInfoWidth); }
// Illustrate gives the background subunit and residue 9999.
bool spotOf(vec4 d) {
  int i = indexOf(d);
  return i >= 0 && texelFetch(tInfo, cell(i), 0).z > 0.5;
}
vec2 infoOf(vec4 d) {
  int i = indexOf(d);
  if (i < 0) return vec2(-1.0, 9999.0);
  return texelFetch(tInfo, cell(i), 0).xy;
}
vec3 normalOf(vec4 d) {
  if (d.y < 0.5) return vec3(0.0, 0.0, 1.0);
  return vec3(d.z, d.w, sqrt(max(0.0, 1.0 - d.z * d.z - d.w * d.w)));
}

float illustrateLines(ivec2 p, vec4 d0) {
  float z0 = zOf(d0);
  vec2 info0 = infoOf(d0);
  float L = 0.0, r = 0.0, g = 0.0;
  for (int i = -2; i <= 2; i++) {
    for (int j = -2; j <= 2; j++) {
      if (abs(i * j) == 4) continue;
      vec4 dn = data(p + ivec2(floor(vec2(float(i), float(j)) * uStep + 0.5)));
      float rd = abs(z0 - zOf(dn));
      if (rd > uContour.z) L += min((rd - uContour.z) / (uContour.w - uContour.z), 1.0);
      vec2 infoN = infoOf(dn);
      if (infoN.x != info0.x) r += 1.0;
      if (abs(info0.y - infoN.y) > uResidue.z) g += 1.0;
    }
  }
  float op = 0.0;
  if (uContourOn) {
    float l = clamp((L - uContour.x) / (uContour.y - uContour.x), 0.0, 1.0);
    // Illustrate averages the same value over a 3 x 3 window and divides by 6: x 1.5.
    op = min(1.5 * l, 1.0);
  }
  if (uSubunitOn) op = max(op, clamp((r - uSubunit.x) / (uSubunit.y - uSubunit.x), 0.0, 1.0));
  if (uResidueOn) op = max(op, clamp((g - uResidue.x) / (uResidue.y - uResidue.x), 0.0, 1.0));
  return op;
}

// Which neighbours belong to the same group at this level of detail: 0 atoms, 1 residues, 2 chains.
uniform int uDetail;
uniform float uDeep;       // Å: inside a group, only depth steps larger than this are inked
bool sameGroup(vec4 d0, vec4 dn) {
  if (d0.y < 0.5 || dn.y < 0.5) return d0.y < 0.5 && dn.y < 0.5;
  if (indexOf(d0) == indexOf(dn)) return true;
  if (uDetail == 0) return false;
  vec2 a = infoOf(d0);
  vec2 b = infoOf(dn);
  if (a.x != b.x) return false;
  return uDetail == 2 || a.y == b.y;
}

float drawingLines(ivec2 p, vec4 d0) {
  float z0 = zOf(d0);
  vec3 n0 = normalOf(d0);
  ivec2 s = ivec2(max(1, int(floor(uStep + 0.5))), 0);
  vec4 nb[4];
  nb[0] = data(p + s.xy);
  nb[1] = data(p - s.xy);
  nb[2] = data(p + s.yx);
  nb[3] = data(p - s.yx);
  float lap = -4.0 * z0;
  float fold = 0.0;
  float deep = 0.0;
  for (int k = 0; k < 4; k++) {
    float zn = zOf(nb[k]);
    if (sameGroup(d0, nb[k])) {
      // Inside a group, a neighbour counts only where it lies well in front of or behind this pixel.
      deep = max(deep, abs(zn - z0));
      lap += z0;
    } else {
      lap += zn;
      fold = max(fold, 1.0 - dot(n0, normalOf(nb[k])));
    }
  }
  // A step in depth (the Laplacian of depth) or a fold (a sudden change of facing), as on the site.
  float ink = max(smoothstep(uDraw.x, uDraw.x * 1.6, abs(lap)), smoothstep(uDraw.y, uDraw.y * 1.8, fold));
  if (uDetail > 0) ink = max(ink, smoothstep(uDeep, uDeep * 1.6, deep));
  return ink;
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 d0 = data(p);
  bool covered = d0.y >= 0.5;
  float op = (uLineModel == 0 ? illustrateLines(p, d0) : drawingLines(p, d0)) * uInside;
  if (!covered && uOutline > 0.0) {
    // Outside outline: the background within uOutline of the molecule's edge, with round corners.
    vec4 s = texelFetch(tNearest, p, 0);
    if (s.x > -1.0e5) {
      float dist = length(vec2(p) - s.xy) - 0.5;
      op = max(op, clamp(uOutline - dist + 0.5, 0.0, 1.0));
    }
  }
  if (covered && uChain > 0.0) {
    // Chain lines: centred on the boundary between two chains, wider than the folds.
    float sub0 = infoOf(d0).x;
    float best = 1.0e9;
    for (int i = -4; i <= 4; i++) {
      for (int j = -4; j <= 4; j++) {
        vec2 o = vec2(float(i), float(j));
        float r = length(o);
        if (r > uChain + 1.0) continue;
        vec4 dn = data(p + ivec2(i, j));
        if (dn.y >= 0.5 && infoOf(dn).x != sub0) best = min(best, r);
      }
    }
    // The boundary lies half way to the other chain's nearest pixel.
    op = max(op, clamp(uChain - (best - 0.5) + 0.5, 0.0, 1.0));
  }
  if (uPass == 4) {
    outColor = vec4(uInk * op, op);
  } else if (covered) {
    // On a white fill, parts too thin to hold their lines (uInside < 1) take the ink instead, as a pen draws a
    // stick far off as one line.
    vec3 base = uWhite && !spotOf(d0) ? mix(uInk, vec3(1.0), uInside) : texelFetch(tColor, cell(indexOf(d0)), 0).rgb;
    float shade = uShadowOn ? texelFetch(tShade, p, 0).r : 1.0;
    float pfh = clamp(uFog.x - (uZRange.x - d0.x) / max(uZRange.y, 1e-3) * (uFog.x - uFog.y), 0.0, 1.0);
    vec3 c = pfh * shade * base + (1.0 - pfh) * uFogColor;
    // Premultiplied. Colour, then black at 1 - shade, then fog at 1 - pfh, then ink at op gives c, then the picture.
    if (uPass == 1) outColor = vec4(base, 1.0);
    else if (uPass == 2) outColor = vec4(0.0, 0.0, 0.0, 1.0 - shade);
    else if (uPass == 3) outColor = vec4(uFogColor * (1.0 - pfh), 1.0 - pfh);
    else outColor = vec4(mix(c, uInk, op), 1.0);
  } else if (uPass > 0) {
    outColor = vec4(0.0);
  } else {
    // Premultiplied: ink with alpha op over a background of alpha uBackgroundAlpha.
    float a = op + (1.0 - op) * uBackgroundAlpha;
    outColor = vec4(uInk * op + uBackground * uBackgroundAlpha * (1.0 - op), a);
  }
}`

/** Averages the supersampled image down to the screen or the export, by area, for any factor of 1 or more. */
export const DOWNSAMPLE_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2D;
uniform sampler2D tSource;
uniform float uFactor;
uniform ivec2 uOffset;   // source pixels skipped at the start (tile margins)
out vec4 outColor;
void main() {
  vec2 p = floor(gl_FragCoord.xy);
  vec2 lo = p * uFactor + vec2(uOffset);
  vec2 hi = lo + uFactor;
  ivec2 size = textureSize(tSource, 0);
  vec4 sum = vec4(0.0);
  float wsum = 0.0;
  for (int i = 0; i < 4; i++) {
    for (int j = 0; j < 4; j++) {
      vec2 t = floor(lo) + vec2(float(i), float(j));
      vec2 w2 = max(min(t + 1.0, hi) - max(t, lo), 0.0);
      float w = w2.x * w2.y;
      if (w <= 0.0) continue;
      sum += w * texelFetch(tSource, clamp(ivec2(t), ivec2(0), size - 1), 0);
      wsum += w;
    }
  }
  outColor = sum / max(wsum, 1e-6);
}`

/** Jump flood seed: every drawn pixel is its own nearest drawn pixel. */
export const SEED_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2D;
uniform sampler2D tData;
out vec4 outSeed;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 d = texelFetch(tData, p, 0);
  outSeed = d.y >= 0.5 ? vec4(vec2(p), 0.0, 1.0) : vec4(-1.0e6, -1.0e6, 0.0, 0.0);
}`

/** One jump flood step: keep the nearest seed seen at this pixel or at the 8 pixels uJump away. */
export const JUMP_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2D;
uniform sampler2D tSeed;
uniform int uJump;
out vec4 outSeed;
void main() {
  ivec2 size = textureSize(tSeed, 0);
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 best = texelFetch(tSeed, p, 0);
  float bestD = best.x > -1.0e5 ? distance(vec2(p), best.xy) : 1.0e9;
  for (int i = -1; i <= 1; i++) {
    for (int j = -1; j <= 1; j++) {
      ivec2 q = p + ivec2(i, j) * uJump;
      if (q.x < 0 || q.y < 0 || q.x >= size.x || q.y >= size.y) continue;
      vec4 s = texelFetch(tSeed, q, 0);
      if (s.x < -1.0e5) continue;
      float d = distance(vec2(p), s.xy);
      if (d < bestD) { bestD = d; best = s; }
    }
  }
  outSeed = best;
}`
