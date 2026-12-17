import React, { useEffect, useRef, useState } from 'react';
import { cn } from '@/src/lib/utils';

interface AuraTileMeta {
  id: string;
  name: string;
  vibe: string;
  fallbackBase: string;
  fallbackGradient: string;
}

const AURA_STORAGE_KEY = 'tg_selected_stride_aura_v1';

const AURA_TILES: AuraTileMeta[] = [
  {
    id: 'solar-crimson',
    name: 'Solar Tempo',
    vibe: 'High-cadence fiery drive',
    fallbackBase: '#180400',
    fallbackGradient: 'radial-gradient(circle at 50% 68%, #FF5E1A 0%, #FF2200 45%, #120300 90%)',
  },
  {
    id: 'lime-violet',
    name: 'Acid Surge',
    vibe: 'Electric interval spark',
    fallbackBase: '#1B2208',
    fallbackGradient: 'radial-gradient(circle at 28% 24%, #EAFF1F 0%, #65EB1C 40%, #6A2BFF 80%)',
  },
  {
    id: 'emerald-core',
    name: 'Emerald Flow',
    vibe: 'Steady aerobic endurance',
    fallbackBase: '#031209',
    fallbackGradient: 'radial-gradient(circle at 50% 56%, #56FFA0 0%, #16C858 45%, #031209 92%)',
  },
  {
    id: 'cyan-orchid',
    name: 'Aurora Split',
    vibe: 'Balanced dual-pace rhythm',
    fallbackBase: '#061015',
    fallbackGradient: 'linear-gradient(135deg, #5CE8FF 0%, #071016 50%, #E66BFF 100%)',
  },
  {
    id: 'amethyst-halo',
    name: 'Amethyst Calm',
    vibe: 'Deep evening recovery',
    fallbackBase: '#110417',
    fallbackGradient: 'radial-gradient(circle at 50% 50%, #120418 18%, #A938FF 62%, #F59DFF 95%)',
  },
  {
    id: 'cobalt-solar',
    name: 'Cobalt Sprint',
    vibe: 'Explosive split velocity',
    fallbackBase: '#081520',
    fallbackGradient: 'linear-gradient(135deg, #5AD4FF 0%, #FF3B00 48%, #FFBE55 54%, #1F9BFF 100%)',
  },
  {
    id: 'coral-dual',
    name: 'Sunset Interval',
    vibe: 'Alternating push & cruise',
    fallbackBase: '#081209',
    fallbackGradient: 'linear-gradient(180deg, #FF5BB5 0%, #FF6B2A 24%, #081209 50%, #FF6B2A 76%, #FF5BB5 100%)',
  },
  {
    id: 'neon-horizon',
    name: 'Kinetic Green',
    vibe: 'Fresh trail momentum',
    fallbackBase: '#040E04',
    fallbackGradient: 'linear-gradient(180deg, #050E05 0%, #4EFF00 50%, #050E05 100%)',
  },
  {
    id: 'magenta-dawn',
    name: 'Rose Horizon',
    vibe: 'Bright morning lift',
    fallbackBase: '#281236',
    fallbackGradient: 'linear-gradient(180deg, #FF0080 0%, #FFFFFF 54%, #6472FF 100%)',
  },
  {
    id: 'lavender-eclipse',
    name: 'Twilight Drift',
    vibe: 'Smooth night cruise',
    fallbackBase: '#06050A',
    fallbackGradient: 'linear-gradient(180deg, #DF9EFF 0%, #7F45FF 42%, #06050A 86%)',
  },
  {
    id: 'cobalt-core',
    name: 'Ice Focus',
    vibe: 'Locked-in marathon pace',
    fallbackBase: '#060A1D',
    fallbackGradient: 'radial-gradient(ellipse 84% 48% at 50% 50%, #9AF0FF 0%, #3E7EFF 48%, #060A1D 92%)',
  },
  {
    id: 'crimson-star',
    name: 'Crimson Peak',
    vibe: 'Race-day threshold effort',
    fallbackBase: '#150309',
    fallbackGradient: 'radial-gradient(circle at 50% 50%, #150309 16%, #FF2A6D 62%, #FF648C 95%)',
  },
];

const VERTEX_SHADER_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Ultra-HD high-flow domain-warped FBM liquid shader rendering all 12 frameless squircles
// in a single GPU pass at native Retina DPR (up to 3x) with zero outer coverings or borders.
const FRAGMENT_SHADER_SRC = `
precision highp float;

varying vec2 v_uv;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_gapRatio;
uniform float u_selectedIndex;
uniform float u_pulseTime;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = m * p * 2.04 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

// High-flow triple domain-warped liquid advection
vec3 computeLiquidField(vec2 p, float t, float seed) {
  vec2 sp = p * 2.15 + vec2(seed * 3.7, seed * 2.3);
  vec2 q = vec2(
    fbm(sp + vec2(t * 0.58, -t * 0.42)),
    fbm(sp + vec2(-t * 0.46, t * 0.54) + vec2(5.2, 1.3))
  );
  vec2 r = vec2(
    fbm(sp + 3.4 * q + vec2(1.7 + t * 0.64, 9.2 - t * 0.48)),
    fbm(sp + 3.4 * q + vec2(8.3 - t * 0.52, 2.8 + t * 0.61))
  );
  float f = fbm(sp + 3.6 * r + vec2(t * 0.35, -t * 0.28));
  return vec3(f, length(q), length(r));
}

vec3 renderTileColor(int id, vec2 uv, float t) {
  // Centered coordinates [-1, 1]
  vec2 p = uv * 2.0 - 1.0;
  float seed = float(id) * 1.618;

  // High-flow liquid field
  vec3 lf = computeLiquidField(p, t, seed);
  float f = lf.x;
  float qLen = lf.y;
  float rLen = lf.z;

  // Swirling liquid coordinate warp for vivid color currents
  vec2 flowP = p + vec2(
    sin(p.y * 2.6 + t * 1.15 + seed) * 0.24,
    cos(p.x * 2.6 - t * 1.05 + seed) * 0.24
  ) + (vec2(f, qLen) - 0.5) * 0.68;

  float dist = length(flowP);
  float swirl = smoothstep(0.18, 0.88, f);
  float ribbon = smoothstep(0.32, 0.78, sin(f * 6.2831 + rLen * 3.2 - t * 0.9) * 0.5 + 0.5);

  if (id == 0) {
    // 1. Solar Crimson-Orange + Obsidian upper core
    vec3 obsidian = vec3(0.04, 0.008, 0.004);
    vec3 crimson = vec3(0.95, 0.12, 0.02);
    vec3 orange = vec3(1.0, 0.44, 0.08);
    vec3 amber = vec3(1.0, 0.72, 0.26);
    float coreMask = smoothstep(-0.35, 0.75, flowP.y + (f - 0.5) * 0.9);
    vec3 c = mix(crimson, orange, swirl);
    c = mix(c, amber, ribbon * 0.55);
    c = mix(c, obsidian, smoothstep(0.45, 0.98, coreMask) * 0.92);
    return c;
  } else if (id == 1) {
    // 2. Acid Lime & Electric Violet plasma
    vec3 lime = vec3(0.88, 1.0, 0.12);
    vec3 neonGreen = vec3(0.46, 0.96, 0.14);
    vec3 violet = vec3(0.48, 0.16, 1.0);
    vec3 deepIndigo = vec3(0.11, 0.08, 0.28);
    float diag = smoothstep(-0.65, 0.65, flowP.x * 0.55 - flowP.y * 0.65 + (f - 0.5) * 1.25);
    vec3 warm = mix(neonGreen, lime, ribbon);
    vec3 cool = mix(deepIndigo, violet, swirl);
    return mix(warm, cool, diag);
  } else if (id == 2) {
    // 3. Emerald Core liquid glow
    vec3 forest = vec3(0.015, 0.09, 0.045);
    vec3 jade = vec3(0.08, 0.74, 0.34);
    vec3 mint = vec3(0.38, 1.0, 0.64);
    float glow = exp(-dot(flowP - vec2(0.0, -0.1), flowP - vec2(0.0, -0.1)) * 1.45);
    vec3 c = mix(forest, jade, smoothstep(0.12, 0.78, glow + (f - 0.45) * 0.75));
    c = mix(c, mint, smoothstep(0.48, 0.95, glow * 0.8 + ribbon * 0.45));
    return c;
  } else if (id == 3) {
    // 4. Cyan & Neon Orchid diagonal wave
    vec3 voidDark = vec3(0.03, 0.06, 0.09);
    vec3 cyan = vec3(0.35, 0.91, 1.0);
    vec3 orchid = vec3(0.92, 0.40, 1.0);
    float wave = abs(flowP.x + flowP.y + (f - 0.5) * 1.1);
    float split = smoothstep(-0.5, 0.5, flowP.x - flowP.y + (rLen - 0.5) * 1.1);
    vec3 bright = mix(cyan, orchid, split);
    bright = mix(bright, mix(orchid, cyan, split), ribbon * 0.4);
    return mix(voidDark, bright, smoothstep(0.16, 0.85, wave));
  } else if (id == 4) {
    // 5. Amethyst Halo around plum void
    vec3 plum = vec3(0.05, 0.015, 0.08);
    vec3 purple = vec3(0.68, 0.22, 1.0);
    vec3 lilac = vec3(0.97, 0.58, 1.0);
    float ring = smoothstep(0.25, 0.96, dist + (f - 0.5) * 0.68);
    vec3 c = mix(plum, purple, ring);
    c = mix(c, lilac, smoothstep(0.58, 1.0, ring + ribbon * 0.28));
    return c;
  } else if (id == 5) {
    // 6. Cobalt Blue & Molten Solar Diagonal Ribbon
    vec3 sky = vec3(0.26, 0.78, 1.0);
    vec3 cobalt = vec3(0.08, 0.36, 0.92);
    vec3 molten = vec3(1.0, 0.22, 0.02);
    vec3 gold = vec3(1.0, 0.74, 0.28);
    float band = exp(-pow((flowP.x + flowP.y) * 1.65 + (f - 0.5) * 1.15, 2.0));
    vec3 bg = mix(cobalt, sky, swirl);
    vec3 fire = mix(molten, gold, smoothstep(0.35, 0.92, band + ribbon * 0.3));
    return mix(bg, fire, smoothstep(0.22, 0.78, band));
  } else if (id == 6) {
    // 7. Coral-Magenta Dual Horizon Waves
    vec3 darkPine = vec3(0.03, 0.08, 0.05);
    vec3 coral = vec3(1.0, 0.42, 0.18);
    vec3 magenta = vec3(1.0, 0.28, 0.72);
    float horizon = abs(flowP.y + (f - 0.5) * 0.72);
    vec3 waveCol = mix(coral, magenta, swirl);
    vec3 c = mix(darkPine, waveCol, smoothstep(0.18, 0.78, horizon));
    c = mix(c, vec3(1.0, 0.62, 0.85), ribbon * smoothstep(0.45, 0.95, horizon) * 0.45);
    return c;
  } else if (id == 7) {
    // 8. Neon Electric Green Horizon
    vec3 charcoal = vec3(0.02, 0.06, 0.02);
    vec3 emerald = vec3(0.10, 0.78, 0.04);
    vec3 neon = vec3(0.36, 1.0, 0.04);
    float band = exp(-pow(flowP.y * 1.85 + (f - 0.5) * 0.88, 2.0));
    vec3 c = mix(charcoal, emerald, smoothstep(0.12, 0.74, band));
    c = mix(c, neon, smoothstep(0.42, 0.95, band + ribbon * 0.35));
    return c;
  } else if (id == 8) {
    // 9. Hot Rose-Magenta + Pearl White + Periwinkle Blue
    vec3 hotPink = vec3(1.0, 0.02, 0.52);
    vec3 pearl = vec3(0.98, 0.95, 1.0);
    vec3 periwinkle = vec3(0.38, 0.46, 1.0);
    float grad = clamp(flowP.y * 0.55 + 0.5 + (f - 0.5) * 0.78, 0.0, 1.0);
    vec3 lower = mix(periwinkle, pearl, smoothstep(0.05, 0.52, grad));
    vec3 upper = mix(pearl, hotPink, smoothstep(0.48, 0.92, grad));
    vec3 c = mix(lower, upper, smoothstep(0.36, 0.68, grad));
    return mix(c, pearl, ribbon * 0.22);
  } else if (id == 9) {
    // 10. Lavender Eclipse dissolving into Midnight
    vec3 midnight = vec3(0.03, 0.025, 0.055);
    vec3 violet = vec3(0.49, 0.24, 1.0);
    vec3 lavender = vec3(0.86, 0.62, 1.0);
    float crest = smoothstep(-0.52, 0.76, flowP.y + (f - 0.5) * 0.85);
    vec3 c = mix(midnight, violet, crest);
    c = mix(c, lavender, smoothstep(0.48, 0.96, crest + ribbon * 0.25));
    return c;
  } else if (id == 10) {
    // 11. Electric Ice-Cobalt Horizontal Core
    vec3 navy = vec3(0.025, 0.04, 0.14);
    vec3 royal = vec3(0.20, 0.36, 0.98);
    vec3 ice = vec3(0.58, 0.94, 1.0);
    float core = exp(-(flowP.x * flowP.x * 0.75 + flowP.y * flowP.y * 2.4));
    vec3 c = mix(navy, royal, smoothstep(0.10, 0.78, core + (f - 0.45) * 0.65));
    c = mix(c, ice, smoothstep(0.45, 0.95, core + ribbon * 0.35));
    return c;
  } else {
    // 12. Crimson Peak — pure frameless flowing ruby-rose liquid (zero outer covering)
    vec3 velvet = vec3(0.07, 0.01, 0.03);
    vec3 ruby = vec3(0.96, 0.08, 0.36);
    vec3 rose = vec3(1.0, 0.38, 0.56);
    vec3 coralSpark = vec3(1.0, 0.62, 0.44);
    vec2 rp = rot(t * 0.28) * flowP;
    float petals = 0.5 + 0.5 * cos(atan(rp.y, rp.x) * 4.0 + f * 3.8);
    float radial = smoothstep(0.16, 0.92, dist + (f - 0.5) * 0.62);
    vec3 c = mix(velvet, ruby, smoothstep(0.14, 0.84, radial * (0.65 + 0.55 * petals)));
    c = mix(c, rose, swirl * 0.55);
    c = mix(c, coralSpark, ribbon * 0.32);
    return c;
  }
}

void main() {
  // 4 columns x 3 rows grid
  const float COLS = 4.0;
  const float ROWS = 3.0;

  vec2 gridPos = vec2(v_uv.x * COLS, (1.0 - v_uv.y) * ROWS);
  vec2 cell = floor(gridPos);
  if (cell.x < 0.0 || cell.x >= COLS || cell.y < 0.0 || cell.y >= ROWS) {
    discard;
  }

  vec2 localUv = fract(gridPos);
  int tileIndex = int(cell.y * COLS + cell.x);

  // Clean frameless rounded-square SDF mask (zero outer border or covering)
  float halfGap = u_gapRatio * 0.5;
  vec2 boxHalf = vec2(0.5 - halfGap);
  float cornerR = boxHalf.x * 0.44;
  vec2 centered = localUv - 0.5;

  float d = sdRoundedBox(centered, boxHalf, cornerR);
  // Crisp sub-pixel anti-aliasing using actual pixel footprint
  float px = COLS / max(u_resolution.x, 1.0);
  float alpha = 1.0 - smoothstep(-px * 0.85, px * 0.85, d);

  if (alpha <= 0.002) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // Normalized UV strictly inside the tile liquid body [0, 1]
  vec2 innerUv = (centered / boxHalf) * 0.5 + 0.5;

  // High flow speed + subtle interactive boost on selected tile
  float isSel = 1.0 - step(0.5, abs(float(tileIndex) - u_selectedIndex));
  float flowSpeed = 1.38 + isSel * 0.32;
  float t = u_time * flowSpeed;

  vec3 col = renderTileColor(tileIndex, innerUv, t);

  // Subtle soft luminous boost on newly tapped tile (no hard outer ring/covering)
  float tapBoost = isSel * exp(-u_pulseTime * 2.2) * 0.16;
  col += vec3(tapBoost);

  // Gentle filmic saturation & crisp contrast curve for ultra-vivid liquid glow
  col = pow(clamp(col, 0.0, 1.0), vec3(0.95));

  gl_FragColor = vec4(col * alpha, alpha);
}
`;

function createShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function KineticAuraGrid() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglReady, setWebglReady] = useState(true);
  const [selectedId, setSelectedId] = useState<string>(() => {
    try {
      return localStorage.getItem(AURA_STORAGE_KEY) || AURA_TILES[11].id;
    } catch {
      return AURA_TILES[11].id;
    }
  });

  const selectedIndexRef = useRef<number>(
    Math.max(0, AURA_TILES.findIndex((t) => t.id === selectedId))
  );
  const pulseStartRef = useRef<number>(0);

  useEffect(() => {
    const idx = AURA_TILES.findIndex((t) => t.id === selectedId);
    selectedIndexRef.current = idx >= 0 ? idx : 0;
  }, [selectedId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });

    if (!gl) {
      setWebglReady(false);
      return;
    }

    const vs = createShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = createShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) {
      setWebglReady(false);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      setWebglReady(false);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      setWebglReady(false);
      return;
    }

    const posBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPos = gl.getAttribLocation(program, 'a_pos');
    const uResolution = gl.getUniformLocation(program, 'u_resolution');
    const uTime = gl.getUniformLocation(program, 'u_time');
    const uGapRatio = gl.getUniformLocation(program, 'u_gapRatio');
    const uSelectedIndex = gl.getUniformLocation(program, 'u_selectedIndex');
    const uPulseTime = gl.getUniformLocation(program, 'u_pulseTime');

    let rafId = 0;
    let widthPx = 1;
    let heightPx = 1;
    let isVisible = true;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const syncCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      // Ultra-HD resolution scaling up to 3x native device pixel ratio
      const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 2), 3);
      const nextW = Math.round(rect.width * dpr);
      const nextH = Math.round(rect.height * dpr);
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      widthPx = nextW;
      heightPx = nextH;
      gl.viewport(0, 0, widthPx, heightPx);
    };

    syncCanvasSize();

    const resizeObserver = new ResizeObserver(syncCanvasSize);
    resizeObserver.observe(container);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.01 }
    );
    intersectionObserver.observe(container);

    const startTime = performance.now();

    const renderFrame = (now: number) => {
      rafId = window.requestAnimationFrame(renderFrame);
      if (!isVisible || document.visibilityState === 'hidden') return;

      const elapsed = reducedMotion ? 1.8 : (now - startTime) * 0.001;
      const pulseElapsed =
        pulseStartRef.current > 0 ? Math.min(10, (now - pulseStartRef.current) * 0.001) : 10;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);

      gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      gl.uniform2f(uResolution, widthPx, heightPx);
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uGapRatio, 0.085);
      gl.uniform1f(uSelectedIndex, selectedIndexRef.current);
      gl.uniform1f(uPulseTime, pulseElapsed);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      gl.deleteBuffer(posBuffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  const handleSelect = (tile: AuraTileMeta) => {
    setSelectedId(tile.id);
    pulseStartRef.current = performance.now();
    try {
      localStorage.setItem(AURA_STORAGE_KEY, tile.id);
    } catch {
      // ignore storage errors
    }
  };

  return (
    <section aria-label="Flowing Liquid Aura Grid" className="w-full select-none">
      {/* Frameless 4x3 Ultra-HD Liquid Flow Container (Zero outer box, zero outer covering) */}
      <div ref={containerRef} className="relative w-full aspect-[4/3]">
        {webglReady && (
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="absolute inset-0 w-full h-full block pointer-events-none"
          />
        )}

        {/* Interactive accessible 4x3 hit grid aligned with the frameless liquid tiles */}
        <div className="relative z-10 grid grid-cols-4 grid-rows-3 w-full h-full">
          {AURA_TILES.map((tile) => {
            const isSelected = tile.id === selectedId;
            return (
              <div key={tile.id} className="p-[4.25%] w-full h-full">
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={() => handleSelect(tile)}
                  aria-label={`${tile.name} — ${tile.vibe}`}
                  aria-pressed={isSelected}
                  title={`${tile.name} · ${tile.vibe}`}
                  className={cn(
                    'w-full h-full rounded-[22%] overflow-hidden cursor-pointer transition-transform duration-200 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80',
                    !webglReady && 'rt-aura-breathe'
                  )}
                  style={
                    webglReady
                      ? undefined
                      : {
                          backgroundColor: tile.fallbackBase,
                          backgroundImage: tile.fallbackGradient,
                        }
                  }
                />
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
