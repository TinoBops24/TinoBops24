// Regenerate the header cards: cd assets && npm i --no-save d3-geo topojson-client world-atlas && node make-card.mjs .
// Generates header-dark.svg / header-light.svg: a dot-matrix globe centred on Africa,
// coloured as a heatmap (Africa hot, the rest cooling with distance), beside name + tagline.
// usage: node make-card.mjs <outDir>
import { geoOrthographic, geoPath, geoContains, geoDistance, geoGraticule10, geoInterpolate } from "d3-geo";
import { feature, merge } from "topojson-client";
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const world = require("world-atlas/countries-110m.json");
const outDir = process.argv[2] ?? ".";
const VARIANT = process.env.VARIANT ?? "arcs+stars";   // set VARIANT="" for the plain globe

// ISO 3166 numeric codes for African countries (+ Somaliland, which has no code in this dataset)
const AFRICA = new Set("012 024 204 072 854 108 120 132 140 148 174 178 180 384 262 818 226 232 748 231 266 270 288 324 624 404 426 430 434 450 454 466 478 480 504 508 516 562 566 646 678 686 694 706 710 728 729 834 768 788 800 732 894 716".split(" "));
const geoms = world.objects.countries.geometries;
const land = feature(world, world.objects.land);
const africa = merge(world, geoms.filter(g => AFRICA.has(g.id) || g.properties.name === "Somaliland"));

const W = 880, H = 240, R = 106, CX = W - 160, CY = H / 2;
const CENTER = [18, 3];                 // where the globe faces
const HOT = [24, -4];                   // peak of the heat field
const proj = geoOrthographic().rotate([-CENTER[0], -CENTER[1], 0]).scale(R).translate([CX, CY]).clipAngle(90);
const path = geoPath(proj);

// Deterministic jitter so the heatmap looks like data, not a smooth gradient.
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// Heat (0 cold .. 1 hot) quantised to 10 classes.
const STOPS = [[0, "#3b4cc0"], [0.22, "#2fa8e0"], [0.42, "#35c97a"], [0.58, "#f2d43c"], [0.78, "#f5892a"], [1, "#e23b2e"]];
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function color(t) {
  for (let i = 1; i < STOPS.length; i++) {
    const [t1, c1] = STOPS[i - 1], [t2, c2] = STOPS[i];
    if (t <= t2) {
      const k = (t - t1) / (t2 - t1), a = hex(c1), b = hex(c2);
      return "#" + a.map((v, j) => Math.round(v + (b[j] - v) * k).toString(16).padStart(2, "0")).join("");
    }
  }
  return STOPS.at(-1)[1];
}
const LEVELS = 10;
const classes = Array.from({ length: LEVELS }, (_, i) => `.h${i}{fill:${color(i / (LEVELS - 1))}}`).join("");

const dots = [];
const STEP = 1.9;
for (let lat = -84; lat <= 84; lat += STEP) {
  const lonStep = STEP / Math.max(Math.cos((lat * Math.PI) / 180), 0.15);
  for (let lon = -180; lon < 180; lon += lonStep) {
    const p = [lon, lat];
    const off = geoDistance(p, CENTER);            // radians from globe centre
    if (off > Math.PI / 2 - 0.05 || !geoContains(land, p)) continue;
    const d = geoDistance(p, HOT);
    const inAfrica = geoContains(africa, p);
    let h = inAfrica
      ? 0.6 + 0.4 * Math.max(0, 1 - d / 0.75) + (rand() - 0.5) * 0.14
      : 0.56 * Math.exp(-d / 1.0) + (rand() - 0.5) * 0.1;
    h = Math.min(1, Math.max(0, h));
    const [x, y] = proj(p);
    const r = 1.15 * (0.4 + 0.6 * Math.cos(off));  // shrink toward the limb for depth
    const lvl = Math.round(h * (LEVELS - 1));
    const tw = inAfrica ? ` t${Math.floor(rand() * 3)}` : "";
    dots.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" class="h${lvl}${tw}"/>`);
  }
}

const [hx, hy] = proj(HOT);
const grat = path(geoGraticule10());
const sphere = path({ type: "Sphere" });


// --- preview variants ---
const ORIGIN = [28.05, -26.2]; // Johannesburg: both pinned projects target South Africa
const DESTS = [[-0.13, 51.5], [55.3, 25.2], [72.8, 19.1], [3.4, 6.5], [-46.6, -23.5]]; // London, Dubai, Mumbai, Lagos, Sao Paulo
let arcs = "";
if (VARIANT.includes("arcs")) {
  const lift = ([x, y], a) => [CX + (x - CX) * (1 + a), CY + (y - CY) * (1 + a)];
  DESTS.forEach((b, i) => {
    const ip = geoInterpolate(ORIGIN, b), dist = geoDistance(ORIGIN, b);
    const pts = Array.from({ length: 41 }, (_, k) => lift(proj(ip(k / 40)), Math.sin(Math.PI * k / 40) * 0.2 * dist));
    const d = "M" + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L");
    const [bx, by] = proj(b);
    arcs += `<path d="${d}" pathLength="1" class="arc" style="animation-delay:${(-i * 1.1).toFixed(1)}s"/><circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="2.2" fill="#f2d43c"/>`;
  });
  const [ox, oy] = proj(ORIGIN);
  arcs += `<circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="3" fill="#fff" stroke="#e23b2e" stroke-width="1.5"/>`;
}
let starsFor = () => "";
if (VARIANT.includes("stars")) {
  let s2 = 42; const r2 = () => ((s2 = (s2 * 16807) % 2147483647) / 2147483647);
  const pts = [];
  while (pts.length < 34) { const q = [300 + r2() * 300, 14 + r2() * 212]; if (q[0] > 330 || q[1] < 40 || q[1] > 205) pts.push(q); } // keep clear of the text block
  const lines = [];
  pts.forEach((a, i) => pts.slice(i + 1).forEach(b => { if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 72) lines.push([a, b]); }));
  starsFor = (c) => `<g stroke="${c}" stroke-opacity=".14" stroke-width=".8">${lines.map(([a, b]) => `<line x1="${a[0].toFixed(0)}" y1="${a[1].toFixed(0)}" x2="${b[0].toFixed(0)}" y2="${b[1].toFixed(0)}"/>`).join("")}</g>`
    + `<g fill="${c}">${pts.map((p, i) => `<circle cx="${p[0].toFixed(0)}" cy="${p[1].toFixed(0)}" r="${(1 + r2() * 1.1).toFixed(1)}" opacity=".45" class="t${i % 3}"/>`).join("")}</g>`;
}

const THEMES = {
  dark:  { bg: "#0d1117", border: "#30363d", ink: "#f0f6fc", muted: "#9198a1", ocean1: "#13213a", ocean2: "#070b13", grat: "#ffffff", gratO: 0.06, rim: "#2f81f7" },
  light: { bg: "#ffffff", border: "#d1d9e0", ink: "#1f2328", muted: "#59636e", ocean1: "#eef3f9", ocean2: "#d4deea", grat: "#0b1a33", gratO: 0.07, rim: "#2f81f7" },
};

for (const [name, t] of Object.entries(THEMES)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t d">
<title id="t">Hi, I'm Tino. Builder of things.</title>
<desc id="d">A dotted globe centred on Africa, coloured as a heatmap with Africa glowing hottest.</desc>
<defs>
<radialGradient id="ocean" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="${t.ocean1}"/><stop offset="1" stop-color="${t.ocean2}"/></radialGradient>
<linearGradient id="heat" x1="0" x2="1"><stop offset="0" stop-color="#f5892a"/><stop offset=".55" stop-color="#e23b2e"/><stop offset="1" stop-color="#f2a33c"/></linearGradient>
<filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="16"/></filter>
<clipPath id="globe"><path d="${sphere}"/></clipPath>
</defs>
<style>
${classes}
.t0,.t1,.t2{animation:tw 3.6s ease-in-out infinite}.t1{animation-delay:-1.2s}.t2{animation-delay:-2.4s}
@keyframes tw{50%{opacity:.5}}
.glow{animation:gl 5s ease-in-out infinite;transform-origin:${hx.toFixed(0)}px ${hy.toFixed(0)}px}
@keyframes gl{50%{opacity:.55;transform:scale(1.12)}}
.arc{fill:none;stroke:#f5892a;stroke-width:1.4;stroke-linecap:round;stroke-dasharray:1 1;animation:arc 5.5s ease-in-out infinite}
@keyframes arc{0%{stroke-dashoffset:1}40%,60%{stroke-dashoffset:0}100%{stroke-dashoffset:-1}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
.sans{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif}
.mono{font-family:ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,"Liberation Mono",monospace}
</style>
<rect width="${W}" height="${H}" rx="14" fill="${t.bg}"/>
<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="13.5" fill="none" stroke="${t.border}"/>
${starsFor(t.muted)}
<g class="sans">
<text x="38" y="96" font-size="46" fill="${t.ink}" letter-spacing="-.8"><tspan font-weight="400">Hi, I'm </tspan><tspan font-weight="700">Tino</tspan></text>
<text x="40" y="138" font-size="28" font-weight="600" fill="url(#heat)">Builder of things.</text>
<rect x="40" y="164" width="28" height="28" rx="5" fill="#0a66c2"/>
<text x="54" y="186" text-anchor="middle" font-size="19" font-weight="700" fill="#fff">in</text>
<text x="78" y="183" class="mono" font-size="13" fill="${t.muted}">Connect on LinkedIn</text>
</g>
<path d="${sphere}" fill="url(#ocean)"/>
<g clip-path="url(#globe)">
<ellipse class="glow" cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" rx="52" ry="60" fill="#f5892a" opacity=".35" filter="url(#blur)"/>
<path d="${grat}" fill="none" stroke="${t.grat}" stroke-opacity="${t.gratO}" stroke-width=".6"/>
${dots.join("")}
</g>
<path d="${sphere}" fill="none" stroke="${t.rim}" stroke-opacity=".35" stroke-width="1"/>
${arcs}
</svg>
`;
  writeFileSync(`${outDir}/header${process.env.VARIANT !== undefined && VARIANT ? "-" + VARIANT : ""}-${name}.svg`, svg);
  console.log(`header-${name}.svg ${(svg.length / 1024).toFixed(0)} KB, ${dots.length} dots`);
}
