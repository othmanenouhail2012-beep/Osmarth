/* ==========================================================================
   OSMART — Bouton « goutte d'eau » (effet WebGL)
   --------------------------------------------------------------------------
   Portage en JavaScript simple (sans React ni TypeScript) du composant
   « Water Ripple Button » (licence MIT). Le moteur physique et le shader
   d'origine sont conservés à l'identique ; seuls l'enveloppe React et les
   types ont été retirés pour respecter le choix « sans framework » du site.

   Ce que fait le bouton :
   - un appui crée des ondes concentriques qui se propagent puis s'éteignent ;
   - le texte est réfracté sous la surface de l'eau qui bouge ;
   - éclairage venant d'en haut à gauche (crêtes brillantes, creux sombres) ;
   - le bouton s'écrase comme un ballon d'eau puis rebondit ;
   - le survol laisse un léger sillage.

   Utilisation dans le HTML (le script crée lui-même les calques internes) :
     <a class="ui-water-btn" data-water data-size="lg" href="contact.html">Commander</a>

   Sans WebGL : anneaux CSS simplifiés. Avec « réduire les animations » :
   simple halo lumineux. Rien n'est dessiné tant que le bouton est au repos.
   Les couleurs se règlent avec les variables --ui-water-* dans style.css.
   ========================================================================== */
(function () {
  "use strict";

  /* Réglages par défaut (ceux du composant d'origine) */
  var WATER_DEFAULTS = {
    speed: 0.95,      // vitesse des ondes
    strength: 1,      // hauteur des ondes
    rings: 3,         // nombre d'anneaux qui suivent l'onde principale
    refraction: 0.95, // déformation du texte
    bounce: 0.7,      // rebond « ballon d'eau »
    softness: 0.95,   // 0 = ballon nerveux, 1 = gelée lente
    edge: 1,          // liseré lumineux qui suit la lumière
    tone: "dark",     // éclairage pensé pour un bouton foncé (bleu Osmart)
  };

  /* ---------------- Paramètres physiques ---------------- */
  var MAX_RIPPLES = 40;     // nombre maximal de groupes d'ondes simultanés
  var LIFE = 1.2;           // durée de vie d'un groupe d'ondes (s)
  var WAVE_SPEED = 230;     // vitesse du front d'onde (px/s)
  var WAVELENGTH = 15;      // distance entre deux anneaux (px)
  var RING_DECAY = 0.56;    // amplitude restante d'un anneau au suivant
  var AMPLITUDE = 0.9;      // hauteur de vague (px)
  var REFRACT_DEPTH = 9;    // décalage du contenu pour une pente de 1
  var DIMPLE_DEPTH = 1.4;   // creux sous le doigt (px)
  var PRESS_SCALE = 0.97;   // réduction à l'appui
  var SQUASH = 0.08;        // écrasement (aire conservée)
  var TILT_DEPTH = 6;       // enfoncement du côté appuyé (px)
  var CONTENT_DRIFT = 3;    // dérive du texte vers le doigt (px)
  var SLOSH_FREQ = 2.8;     // ballottement de l'eau (oscillations/s)
  var SLOSH_DAMPING = 0.16;
  var SLOSH_GAIN = 0.08;
  var DOME_GAIN = 1.2;
  var DRAG_REACH_X = 22;    // étirement maximal horizontal (px)
  var DRAG_REACH_Y = 14;    // étirement maximal vertical (px)
  var DRAG_STRETCH = 0.009;
  var DRAG_BREAK = 48;      // au-delà, l'élastique « lâche » (pas de clic)
  var DRAG_SLOSH = 0.003;
  var WAKE_SPACING = 12;    // une petite onde de sillage tous les 12 px
  var WAKE_MIN_SPEED = 90;
  var WAKE_FULL_SPEED = 600;
  var WAKE_AMP = 0.14;
  var WAKE_TIME = 1.3;
  var WAKE_SPREAD = 0.25;
  var WAKE_LIGHT_GAIN = 1.7;
  var BLEED = 44;           // marge du canvas autour du bouton (ombre, bombement) : assez large pour que l'ombre s'estompe avant le bord
  var PRESS_BULGE = 5;
  var DRAG_BULGE = 0.25;
  var MODE3_GAIN = 2.2;     // ondulation du contour à 3 lobes
  var MODE4_GAIN = 2.6;     // ondulation du contour à 4 lobes
  var RIM_WAVE = 0.9;
  /*                liseré éclairé  liseré à l'ombre  éclat des ondes */
  var EDGE_LIGHT = { dark: [0.6, 0.08, 0.75], light: [0.9, 0.16, 0.9] };
  var FLASH_GAIN = 1.6;

  /* Élastique de plus en plus raide quand on tire */
  function rubber(d, reach) {
    return Math.sign(d) * reach * (1 - 1 / ((Math.abs(d) * 0.55) / reach + 1));
  }

  /* Éclairage : reflet, ombrage, lueur ambiante, focalisation */
  var LIGHTING = {
    dark: [0.95, 0.42, 0.34, 0.36],
    light: [0.55, 0.5, 0.0, 0.32],
  };
  var GLARE = { dark: 0.075, light: 0.22 };

  /* ======================================================================
     1. Shaders : hauteur, pente, réfraction et éclairage calculés par le GPU
     ====================================================================== */
  var VERTEX_SHADER =
    "attribute vec2 aPos;\n" +
    "void main() { gl_Position = vec4(aPos, 0.0, 1.0); }\n";

  var FRAGMENT_SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

#define MAX_RIPPLES ${MAX_RIPPLES}

uniform vec2 uRes;
uniform vec2 uSize;
uniform vec4 uRip[MAX_RIPPLES];   // x, y, âge (s), amplitude (négative = sillage)
uniform int uCount;
uniform vec4 uWave;               // vitesse, longueur d'onde, anneaux, atténuation
uniform float uAmp;
uniform vec3 uDimple;             // creux sous le doigt : x, y, profondeur
uniform float uRefract;
uniform vec4 uContent;            // contenu sous l'eau légèrement en retard
uniform vec3 uSlosh;              // ballottement global
uniform sampler2D uTex;           // texte et icônes « sous l'eau »
uniform vec3 uHi;
uniform vec3 uLo;
uniform vec3 uGlow;
uniform vec4 uLight;
uniform float uGlare;
uniform float uWakeGain;
uniform float uDpr;
uniform float uBleed;
uniform float uBody;              // 1 = la forme est dessinée ici
uniform float uRadius;
uniform vec4 uBulge;
uniform vec3 uModes;
uniform float uRimWave;
uniform vec3 uFillA;
uniform vec3 uFillB;
uniform vec3 uGrad;
uniform vec4 uHoverCol;
uniform float uHover;
uniform vec4 uEdge;
uniform vec4 uRim;
uniform vec4 uSh1;
uniform vec4 uSh1Geo;
uniform vec4 uSh2;
uniform vec4 uSh2Geo;
uniform float uEdgeMix;
uniform vec3 uEdgeLit;
uniform vec3 uEdgeUnlit;

const float LIFE = ${LIFE.toFixed(3)};
const float TAU = 6.2831853;

// Rectangle arrondi : distance signée au bord (négative à l'intérieur)
float sdRound(vec2 c, vec2 b, float r) {
  vec2 q = abs(c) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// Forme du ballon : rectangle arrondi + bombement sous le doigt + ondulations du contour
float shapeSD(vec2 c) {
  float d = sdRound(c, 0.5 * uSize, uRadius);
  vec2 db = c - uBulge.xy;
  d -= uBulge.z * exp(-dot(db, db) / uBulge.w);
  if (uModes.x != 0.0 || uModes.y != 0.0) {
    float th = atan(c.y / uSize.y, c.x / uSize.x);
    d -= uModes.x * cos(3.0 * (th - uModes.z)) + uModes.y * cos(4.0 * (th - uModes.z));
  }
  return d;
}

// Fonction d'erreur approchée (ombres douces)
float erfish(float x) {
  float t = clamp(2.405 * x, -16.0, 16.0);
  float e = exp(t);
  return (e - 1.0) / (e + 1.0);
}

// Ombre douce qui suit la forme déformée (comme box-shadow)
float shadowAt(vec2 c, vec4 geo) {
  float ds = shapeSD(c - geo.xy) - geo.w;
  float sig = max(geo.z * 0.5, 0.35);
  return 0.5 - 0.5 * erfish(ds / (sig * 1.41421));
}

// Composition « over » en alpha prémultiplié
vec4 over(vec4 top, vec4 bottom) {
  return top + bottom * (1.0 - top.a);
}

// Hauteur d'un groupe d'ondes à la distance r de son centre
float profile(float r, float t, float rings, float k) {
  float life = t / LIFE;
  float front = uWave.x * k * t * (1.0 - 0.28 * life);
  float lam = uWave.y * mix(0.75, 1.0, k) * (1.0 + 0.35 * life);
  float s = front - r;
  float ahead = max(-s, 0.0) / (0.24 * lam);
  return cos(TAU * s / lam)
    * exp(-ahead * ahead)
    * pow(uWave.w, max(s, 0.0) / lam)
    * (1.0 - smoothstep((rings + 0.25) * lam, (rings + 0.75) * lam, s))
    * (1.0 - smoothstep(0.0, 1.0, life))
    * smoothstep(0.0, 0.05, t)
    * inversesqrt(1.0 + r / 60.0);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr - uBleed;
  vec2 c = p - 0.5 * uSize;
  float px = 1.0 / uDpr;
  float dBase = uBody > 0.5 ? shapeSD(c) : -1.0;

  bool nearEdge = uBody > 0.5 && uEdgeMix > 0.0 && dBase > -4.0 && dBase < 2.0;
  vec2 nEdge = vec2(0.0);
  if (nearEdge) {
    vec2 e = vec2(0.5, 0.0);
    nEdge = normalize(vec2(shapeSD(c + e.xy) - shapeSD(c - e.xy), shapeSD(c + e.yx) - shapeSD(c - e.yx)) + vec2(1e-5));
  }

  vec2 G = vec2(0.0);   // pente de la surface
  float lap = 0.0;      // courbure (négative sur les crêtes)
  float H = 0.0;        // hauteur de la surface
  const float E = 0.75;
  vec4 col = vec4(0.0);

  if (dBase < 4.0) {

  for (int i = 0; i < MAX_RIPPLES; i++) {
    if (i >= uCount) break;
    vec4 rp = uRip[i];
    float t = rp.z;
    float wake = step(rp.w, 0.0);
    float k = mix(1.0, ${WAKE_SPREAD.toFixed(3)}, wake);
    float life = t / LIFE;
    float front = uWave.x * k * t * (1.0 - 0.28 * life);
    float lam = uWave.y * mix(0.75, 1.0, k) * (1.0 + 0.35 * life);
    vec2 d = p - rp.xy;
    float d2 = dot(d, d);
    float re = sqrt(d2 + 4.0);
    if (re > front + 1.4 * lam) continue;
    float rings = mix(uWave.z, 0.5, wake);
    float a = abs(rp.w) * uAmp * mix(1.0, exp(-re / 36.0) * uWakeGain, wake);
    float h0 = profile(re, t, rings, k);
    float hp = profile(re + E, t, rings, k);
    float hm = profile(max(re - E, 0.0), t, rings, k);
    float f1 = a * (hp - hm) / (2.0 * E);
    float f2 = a * (hp - 2.0 * h0 + hm) / (E * E);
    float q = d2 / (re * re);
    G += f1 * d / re;
    lap += f2 * q + f1 * (2.0 - q) / re;
    H += a * h0;
  }

  // Creux sous le doigt
  if (uDimple.z != 0.0) {
    vec2 d = p - uDimple.xy;
    float d2 = dot(d, d);
    const float S2 = 110.0;
    float g = uDimple.z * exp(-d2 / S2);
    G += g * (-2.0 * d / S2);
    lap += g * (4.0 * d2 / (S2 * S2) - 4.0 / S2);
  }

  // Ballottement de toute la surface
  if (uSlosh != vec3(0.0)) {
    vec2 k = 3.1415927 / uSize;
    vec2 u = (p - 0.5 * uSize) * k;
    vec2 cu = cos(u);
    vec2 su = sin(u);
    G += uSlosh.xy * cu;
    lap -= uSlosh.x * k.x * su.x + uSlosh.y * k.y * su.y;
    float dome = uSlosh.z * cu.x * cu.y;
    G -= uSlosh.z * k * vec2(su.x * cu.y, cu.x * su.y);
    lap -= dome * dot(k, k);
  }

  float gl = length(G);
  G /= sqrt(1.0 + gl * gl * 1.6);
  lap /= sqrt(1.0 + lap * lap * 12.0);

  // Réfraction : le contenu est échantillonné en suivant la pente
  vec2 off = G * uRefract;
  float lim = 0.42 * uRefract + 0.001;
  off /= sqrt(1.0 + dot(off, off) / (lim * lim));
  vec2 mid = 0.5 * uSize;
  vec2 q = mid + (p - mid) * uContent.xy - uContent.zw;
  vec2 uv = (q - off) / uSize;
  col = texture2D(uTex, uv);

  // Éclairage venant d'en haut à gauche
  vec3 N = normalize(vec3(-G * 2.4, 1.0));
  vec3 L = normalize(vec3(-0.4545, -0.4545, 0.766));
  vec3 Hv = normalize(L + vec3(0.0, 0.0, 1.0));
  float facing = dot(N, L) - L.z;
  float nh = max(dot(N, Hv), 0.0);
  float crest = -lap * 4.0;
  float spec = max(pow(nh, 160.0) - pow(Hv.z, 160.0), 0.0) * clamp(0.3 + crest * 2.5, 0.0, 1.0);
  float sheen = max(pow(nh, 16.0) - pow(Hv.z, 16.0), 0.0);

  float aSpec = spec * uLight.x;
  float aGlow = sheen * uLight.z;
  vec2 rq = (p - G * 130.0) / uSize;
  vec2 rd = (rq - vec2(0.3, -0.08)) / vec2(0.55, 0.62);
  float glare = (1.0 - smoothstep(0.3, 1.0, length(rd))) * uGlare;
  float aLit = max(crest, 0.0) * uLight.w + max(facing, 0.0) * uLight.y * 0.4 + glare;
  float aShade = clamp(max(-facing, 0.0) * uLight.y + max(-crest, 0.0) * uLight.w, 0.0, 0.6);

  col = vec4(uLo * aShade, aShade) + col * (1.0 - aShade);
  float aL = aSpec + aGlow + aLit;
  float aLc = min(aL, 0.9);
  vec3 lc = (uHi * (aSpec + aLit) + uGlow * aGlow) / max(aL, 1e-4);
  col = vec4(lc * aLc, aLc) + col * (1.0 - aLc);

  }

  if (uBody < 0.5) {
    gl_FragColor = col;
    return;
  }

  // Corps du ballon : dégradé, survol, surface, liserés, puis découpe à la forme
  float d = dBase - H * uRimWave;
  float cover = clamp(0.5 - d / px, 0.0, 1.0);
  float gt = clamp(dot(c, uGrad.xy) / uGrad.z + 0.5, 0.0, 1.0);
  vec4 body = vec4(mix(uFillA, uFillB, gt), 1.0);
  float hv = uHoverCol.a * uHover;
  body = over(vec4(uHoverCol.rgb * hv, hv), body);
  body = over(col, body);
  float edgeBand = cover - clamp(0.5 - (d + 1.0) / px, 0.0, 1.0);
  float dDown = shapeSD(c - vec2(0.0, 1.0)) - H * uRimWave;
  float rimBand = max(cover - clamp(0.5 - dDown / px, 0.0, 1.0), 0.0);
  float keep = 1.0 - clamp(uEdgeMix, 0.0, 1.0);
  body = over(vec4(uRim.rgb * uRim.a * rimBand * keep, uRim.a * rimBand * keep), body);
  body = over(vec4(uEdge.rgb * uEdge.a * edgeBand * keep, uEdge.a * edgeBand * keep), body);
  if (nearEdge) {
    float s = -d;
    float k = clamp(uEdgeMix, 0.0, 1.5);
    float lit = smoothstep(-0.35, 0.85, dot(nEdge, vec2(-0.7071)));
    float glowIn = cover * (1.0 - smoothstep(0.0, 3.0, s));
    float litA = clamp((edgeBand + 0.35 * glowIn) * lit * lit * uEdgeLit.x * k, 0.0, 1.0);
    body = over(vec4(uHi * litA, litA), body);
    float unA = edgeBand * (1.0 - lit) * uEdgeLit.y * min(k, 1.0);
    body = over(vec4(uEdgeUnlit * unA, unA), body);
    float fl = clamp(H * ${FLASH_GAIN.toFixed(3)}, -1.0, 1.0) * uEdgeLit.z * k;
    float fb = cover * (1.0 - smoothstep(0.0, 2.5, s));
    float dn = clamp(max(-fl, 0.0) * fb * 0.5, 0.0, 1.0);
    body = over(vec4(uLo * dn, dn), body);
    float up = clamp(max(fl, 0.0) * fb, 0.0, 1.0);
    body = over(vec4(mix(uHi, uGlow, 0.35) * up, up), body);
  }
  body *= cover;

  // Ombres qui suivent la forme déformée
  float s1 = uSh1.a * shadowAt(c, uSh1Geo);
  float s2 = uSh2.a * shadowAt(c, uSh2Geo);
  vec4 shadow = over(vec4(uSh1.rgb * s1, s1), vec4(uSh2.rgb * s2, s2));

  gl_FragColor = over(body, shadow);
}
`;

  var UNIFORMS = [
    "uRes", "uSize", "uRip", "uCount", "uWave", "uAmp", "uDimple",
    "uRefract", "uContent", "uSlosh", "uTex", "uHi", "uLo", "uGlow", "uLight", "uGlare", "uWakeGain",
    "uDpr", "uBleed", "uBody", "uRadius", "uBulge", "uModes", "uRimWave", "uFillA", "uFillB", "uGrad",
    "uHoverCol", "uHover", "uEdge", "uRim", "uSh1", "uSh1Geo", "uSh2", "uSh2Geo",
    "uEdgeMix", "uEdgeLit", "uEdgeUnlit",
  ];

  /* Crée le contexte WebGL et compile les shaders (null si impossible) */
  function createGL(canvas) {
    var gl = null;
    try {
      gl = canvas.getContext("webgl", {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: false,
        stencil: false,
      });
    } catch (e) {
      gl = null;
    }
    if (!gl || gl.isContextLost()) return null;
    var compile = function (type, src) {
      var s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    var vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
    var fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    var program = gl.createProgram();
    if (!vs || !fs || !program) return null;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);

    // Un grand triangle qui couvre tout le canvas
    var buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    // Texture du contenu « sous l'eau » (1 pixel transparent au départ)
    var texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));

    var u = {};
    UNIFORMS.forEach(function (name) {
      u[name] = gl.getUniformLocation(program, name);
    });
    gl.uniform1i(u.uTex, 0);
    return { gl: gl, program: program, buffer: buffer, texture: texture, u: u };
  }

  /* ======================================================================
     2. « Photographier » le texte et les icônes du bouton dans une texture
     ====================================================================== */
  var svgCache = new Map();

  function loadSvg(markup) {
    var p = svgCache.get(markup);
    if (!p) {
      p = new Promise(function (resolve) {
        var img = new Image();
        img.onload = function () { resolve(img); };
        img.onerror = function () { resolve(null); };
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(markup);
      });
      svgCache.set(markup, p);
      if (svgCache.size > 64) svgCache.delete(svgCache.keys().next().value);
    }
    return p;
  }

  function opacityWithin(el, label) {
    var a = 1;
    for (var n = el; n && n !== label; n = n.parentElement) {
      a *= parseFloat(getComputedStyle(n).opacity) || 0;
    }
    return a;
  }

  function isTransparent(color) {
    return color === "transparent" || /rgba?\([^)]*[,/]\s*0\s*\)$/.test(color);
  }

  /* L'élément peint-il son propre fond / bordure / ombre ? (non dessinable) */
  function hasOwnPaint(cs) {
    if (!isTransparent(cs.backgroundColor) || cs.backgroundImage !== "none") return true;
    if (cs.boxShadow !== "none") return true;
    var sides = ["top", "right", "bottom", "left"];
    for (var i = 0; i < sides.length; i++) {
      var style = cs.getPropertyValue("border-" + sides[i] + "-style");
      var width = parseFloat(cs.getPropertyValue("border-" + sides[i] + "-width"));
      if (style !== "none" && style !== "hidden" && width > 0) return true;
    }
    return false;
  }

  function applyTextTransform(text, transform) {
    if (transform === "uppercase") return text.toUpperCase();
    if (transform === "lowercase") return text.toLowerCase();
    if (transform === "capitalize") {
      return text.replace(/(^|\s)(\S)/g, function (_m, a, b) { return a + b.toUpperCase(); });
    }
    return text;
  }

  /**
   * Mesure chaque morceau de texte et chaque icône du label et les dessine
   * dans ctx. Renvoie false si quelque chose n'est pas dessinable (texte sur
   * plusieurs lignes, élément avec fond…) : on garde alors le texte normal.
   */
  function paintLabel(parts, ctx, isStale) {
    var surface = parts.surface;
    var label = parts.label;
    var base = surface.getBoundingClientRect();
    var k = base.width / (surface.offsetWidth || 1) || 1;
    var toLocal = function (r) {
      return { x: (r.left - base.left) / k, y: (r.top - base.top) / k, w: r.width / k, h: r.height / k };
    };
    var dpr = ctx.getTransform().a || 1;
    var ops = [];
    var waits = [];

    var walker = document.createTreeWalker(label, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        return n.parentNode instanceof SVGElement ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      },
    });

    for (var node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (!node.data.trim()) continue;
        var tel = node.parentElement;
        if (!tel) continue;
        var tcs = getComputedStyle(tel);
        if (tcs.visibility !== "visible") continue;
        var range = document.createRange();
        range.selectNodeContents(node);
        var rects = range.getClientRects();
        if (!rects.length) continue;
        for (var i = 1; i < rects.length; i++) {
          if (Math.abs(rects[i].top - rects[0].top) > 2) return Promise.resolve(false); // texte sur 2 lignes
        }
        (function (box, alpha, font, color, spacing, text) {
          ops.push(function (c) {
            c.font = font;
            c.fillStyle = color;
            c.globalAlpha = alpha;
            c.textAlign = "left";
            c.textBaseline = "alphabetic";
            if ("letterSpacing" in c) c.letterSpacing = spacing === "normal" ? "0px" : spacing;
            // Choisit la variante (espaces au début / à la fin) la plus proche de la largeur mesurée
            var best = text;
            var bestErr = Infinity;
            [text, text.trimStart(), text.trimEnd(), text.trim()].forEach(function (cand) {
              var err = Math.abs(c.measureText(cand).width - box.w);
              if (err < bestErr) {
                bestErr = err;
                best = cand;
              }
            });
            var m = c.measureText(best);
            var asc = m.fontBoundingBoxAscent != null ? m.fontBoundingBoxAscent : m.actualBoundingBoxAscent;
            var desc = m.fontBoundingBoxDescent != null ? m.fontBoundingBoxDescent : m.actualBoundingBoxDescent;
            c.fillText(best, box.x, box.y + (box.h - (asc + desc)) / 2 + asc);
          });
        })(
          toLocal(range.getBoundingClientRect()),
          opacityWithin(tel, label),
          tcs.fontStyle + " " + tcs.fontWeight + " " + tcs.fontSize + " " + tcs.fontFamily,
          tcs.color,
          tcs.letterSpacing,
          applyTextTransform(node.data.replace(/\s+/g, " "), tcs.textTransform)
        );
        continue;
      }

      var el = node;
      var cs = getComputedStyle(el);
      if (cs.display === "none") continue;

      if (el instanceof SVGSVGElement) {
        var sbox = toLocal(el.getBoundingClientRect());
        if (sbox.w < 0.5 || sbox.h < 0.5 || cs.visibility !== "visible") continue;
        var clone = el.cloneNode(true);
        clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        if (!clone.hasAttribute("viewBox")) clone.setAttribute("viewBox", "0 0 " + sbox.w + " " + sbox.h);
        clone.setAttribute("width", String(Math.max(1, Math.round(sbox.w * dpr))));
        clone.setAttribute("height", String(Math.max(1, Math.round(sbox.h * dpr))));
        clone.removeAttribute("class");
        clone.setAttribute(
          "style",
          [
            "color:" + cs.color,
            "fill:" + cs.fill,
            "stroke:" + cs.stroke,
            "stroke-width:" + cs.strokeWidth,
            "stroke-linecap:" + cs.strokeLinecap,
            "stroke-linejoin:" + cs.strokeLinejoin,
          ].join(";")
        );
        var markup = new XMLSerializer().serializeToString(clone);
        (function (box, alpha, slot) {
          waits.push(
            loadSvg(markup).then(function (img) {
              if (!img) return false;
              ops[slot] = function (c) {
                c.globalAlpha = alpha;
                c.drawImage(img, box.x, box.y, box.w, box.h);
              };
              return true;
            })
          );
        })(sbox, opacityWithin(el, label), ops.push(null) - 1);
        continue;
      }

      if (el instanceof HTMLImageElement) {
        if (!el.complete || !el.naturalWidth) return Promise.resolve(false);
        (function (img, box, alpha) {
          ops.push(function (c) {
            c.globalAlpha = alpha;
            c.drawImage(img, box.x, box.y, box.w, box.h);
          });
        })(el, toLocal(el.getBoundingClientRect()), opacityWithin(el, label));
        continue;
      }

      if (el !== label && hasOwnPaint(cs)) return Promise.resolve(false);
    }

    return Promise.all(waits).then(function (loaded) {
      if (isStale() || loaded.indexOf(false) !== -1) return false;
      ops.forEach(function (op) { if (op) op(ctx); });
      ctx.globalAlpha = 1;
      return true;
    });
  }

  /* ======================================================================
     3. Utilitaires (couleurs, ombres, ressorts)
     ====================================================================== */
  var colorProbe = null;

  /* Convertit n'importe quelle couleur CSS en RGB (0 à 1) */
  function cssColorToRGB(color, fallback) {
    if (!color) return fallback;
    try {
      colorProbe = colorProbe || document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      if (!colorProbe) return fallback;
      colorProbe.clearRect(0, 0, 1, 1);
      colorProbe.fillStyle = "#000";
      colorProbe.fillStyle = color;
      colorProbe.fillRect(0, 0, 1, 1);
      var d = colorProbe.getImageData(0, 0, 1, 1).data;
      return [d[0] / 255, d[1] / 255, d[2] / 255];
    } catch (e) {
      return fallback;
    }
  }

  function parseRGBA(s, fallback) {
    var m = s.match(/rgba?\(([^)]+)\)/);
    if (m) {
      var n = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
      if (n.length >= 3 && !n.some(Number.isNaN)) {
        return [n[0] / 255, n[1] / 255, n[2] / 255, n.length > 3 ? n[3] : 1];
      }
    }
    if (!s) return fallback;
    var rgb = cssColorToRGB(s, [fallback[0], fallback[1], fallback[2]]);
    return [rgb[0], rgb[1], rgb[2], 1];
  }

  /* Lit au plus deux ombres extérieures d'un box-shadow calculé */
  function parseShadows(s) {
    if (!s || s === "none") return [];
    var out = [];
    s.split(/,(?![^(]*\))/).forEach(function (layer) {
      if (/\binset\b/.test(layer)) return;
      var colorMatch = layer.match(/rgba?\([^)]*\)/);
      var colorStr = colorMatch ? colorMatch[0] : "";
      var nums = (layer.replace(colorStr, "").match(/-?[\d.]+px/g) || []).map(parseFloat);
      out.push({
        color: parseRGBA(colorStr, [0, 0, 0, 0.3]),
        geo: [nums[0] || 0, nums[1] || 0, nums[2] || 0, nums[3] || 0],
      });
    });
    return out.slice(0, 2);
  }

  function clamp(v, lo, hi) {
    return Math.min(Math.max(v, lo), hi);
  }

  function mix(a, b, t) {
    return a + (b - a) * t;
  }

  /* Un ressort : x = position, v = vitesse */
  function newSpring() {
    return { x: 0, v: 0 };
  }

  /* Fait avancer le ressort vers la cible pendant h secondes */
  function pull(sp, target, freq, zeta, h) {
    var w = 2 * Math.PI * freq;
    sp.v += (w * w * (target - sp.x) - 2 * zeta * w * sp.v) * h;
    sp.x += sp.v * h;
  }

  function settled(sp, target) {
    return Math.abs(sp.x - target) < 1e-3 && Math.abs(sp.v) < 1e-2;
  }

  /* ======================================================================
     4. Moteur
     ====================================================================== */
  function WaterRippleEngine(parts, settings) {
    var self = this;
    this.parts = parts;
    this.settings = Object.assign({}, WATER_DEFAULTS, settings || {});
    this.gl = null;
    this.ripples = [];
    this.rippleBuffer = new Float32Array(MAX_RIPPLES * 4);
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    // Ressorts de l'appui et du rebond
    this.depth = newSpring();
    this.squash = newSpring();
    this.tiltX = newSpring();
    this.tiltY = newSpring();
    this.lag = newSpring();
    this.driftX = newSpring();
    this.driftY = newSpring();
    this.sloshX = newSpring();
    this.sloshY = newSpring();
    this.dome = newSpring();
    this.dragX = newSpring();
    this.dragY = newSpring();
    this.dragLagX = newSpring();
    this.dragLagY = newSpring();
    this.mode3 = newSpring();
    this.mode4 = newSpring();
    this.hover = newSpring();
    this.pressX = 0;
    this.pressY = 0;
    this.dragTX = 0;
    this.dragTY = 0;
    this.tracking = false;
    this.wakeLast = null;
    this.hovering = false;
    this.fillA = [0.12, 0.24, 0.32, 1];
    this.fillB = [0.05, 0.13, 0.18, 1];
    this.edge = [0.59, 0.82, 1, 0.16];
    this.rim = [1, 1, 1, 0.12];
    this.hoverCol = [0.63, 0.84, 1, 0.06];
    this.shadows = [];
    this.radiusRaw = "999px";
    this.probe = null;
    this.pressed = false;
    this.pointerId = -1;
    this.dimpleX = 0;
    this.dimpleY = 0;
    this.originX = 0;
    this.originY = 0;
    this.dark = true;
    this.hi = [0.95, 0.98, 1];
    this.lo = [0, 0.03, 0.05];
    this.glow = [0.5, 0.79, 1];
    this.reduce = false;
    this.raf = 0;
    this.last = 0;
    this.rasterToken = 0;
    this.rasterQueued = false;
    this.scratch = null;
    this.destroyed = false;
    this.disposers = [];

    this.tick = this.tick.bind(this);
    this.onSkim = this.onSkim.bind(this);
    this.onDragMove = this.onDragMove.bind(this);
    this.onDragEnd = this.onDragEnd.bind(this);

    var root = parts.root;
    var canvas = parts.canvas;
    var label = parts.label;
    var on = function (target, type, fn) {
      target.addEventListener(type, fn);
      self.disposers.push(function () { target.removeEventListener(type, fn); });
    };

    // ---- Clic / toucher / clavier ----
    on(root, "pointerdown", function (e) {
      if (e.button !== 0 || self.isDisabled()) return;
      var p = self.toLocal(e.clientX, e.clientY);
      self.pointerId = e.pointerId;
      self.splash(p.x, p.y);
      self.press(true, p.x, p.y);
      self.track(true);
    });
    var release = function (e) {
      if (self.pressed && e.pointerId === self.pointerId) self.press(false);
    };
    on(root, "pointerup", release);
    on(root, "pointercancel", release);
    on(root, "pointermove", this.onSkim);
    on(root, "pointerleave", function () {
      self.wakeLast = null;
      self.hovering = false;
      self.start();
    });
    on(root, "pointerenter", function (e) {
      if (e.pointerType === "touch") return;
      self.hovering = !self.isDisabled();
      self.start();
    });

    // Sonde cachée : permet au navigateur de résoudre les variables --ui-water-*
    this.probe = document.createElement("span");
    this.probe.style.display = "none";
    parts.surface.appendChild(this.probe);
    on(root, "keydown", function (e) {
      if (e.repeat || self.isDisabled() || (e.key !== "Enter" && e.key !== " ")) return;
      self.pointerId = -1;
      self.splash(self.w / 2, self.h / 2);
      self.press(true, self.w / 2, self.h / 2);
    });
    on(root, "keyup", function (e) {
      if (e.key === "Enter" || e.key === " ") self.press(false);
    });
    on(root, "blur", function () { self.press(false); });

    // ---- « Réduire les animations » ----
    var motion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    this.reduce = !!(motion && motion.matches);
    var onMotion = function () {
      self.reduce = !!(motion && motion.matches);
      if (self.reduce) {
        self.ripples.length = 0;
        self.resetBody();
      }
      self.render();
    };
    if (motion && motion.addEventListener) {
      motion.addEventListener("change", onMotion);
      this.disposers.push(function () { motion.removeEventListener("change", onMotion); });
    }

    // ---- WebGL (repli CSS si indisponible ou si le GPU échoue) ----
    this.gl = createGL(canvas);
    root.dataset.gl = this.gl ? "pending" : "off";
    var onLost = function (e) {
      e.preventDefault();
      self.gl = null;
      root.dataset.gl = "off";
    };
    var onRestored = function () {
      self.gl = createGL(canvas);
      root.dataset.gl = self.gl ? "pending" : "off";
      self.scheduleRaster();
    };
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    this.disposers.push(function () {
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
    });

    // ---- Changement de contenu, de taille, chargement des polices ----
    var contentObserver = new MutationObserver(function () { self.scheduleRaster(); });
    contentObserver.observe(label, { subtree: true, childList: true, characterData: true, attributes: true });
    var ro = new ResizeObserver(function () { self.measure(); });
    ro.observe(root);
    var onResize = function () { self.measure(); };
    window.addEventListener("resize", onResize);
    var fonts = document.fonts;
    var onFonts = function () { self.scheduleRaster(); };
    if (fonts) {
      if (fonts.addEventListener) fonts.addEventListener("loadingdone", onFonts);
      fonts.ready.then(onFonts, function () {});
    }
    this.disposers.push(function () {
      contentObserver.disconnect();
      ro.disconnect();
      window.removeEventListener("resize", onResize);
      if (fonts && fonts.removeEventListener) fonts.removeEventListener("loadingdone", onFonts);
    });

    this.readTheme();
    this.measure();
  }

  var proto = WaterRippleEngine.prototype;

  /* Crée un groupe d'ondes en (x, y) — coordonnées CSS dans le bouton */
  proto.splash = function (x, y) {
    if (this.destroyed) return;
    if (this.reduce) {
      this.fadeAt(x, y);
      return;
    }
    if (!this.gl) {
      this.cssRings(x, y);
      return;
    }
    this.addRipple({ x: x, y: y, age: 0, amp: 0.9 + Math.random() * 0.2, wake: false });
    this.wakeLast = { x: x, y: y, t: performance.now() };
    this.start();
  };

  /* Ajoute un groupe d'ondes ; si c'est plein, retire d'abord un vieux sillage */
  proto.addRipple = function (r) {
    if (this.ripples.length >= MAX_RIPPLES) {
      var i = this.ripples.findIndex(function (x) { return x.wake; });
      this.ripples.splice(i >= 0 ? i : 0, 1);
    }
    this.ripples.push(r);
  };

  /* Survol de la surface : petites ondes de sillage, plus visibles si on va vite */
  proto.onSkim = function (e) {
    if (this.reduce || !this.gl || this.destroyed || this.isDisabled()) return;
    if (e.pointerType === "touch" && !this.pressed) return;
    var p = this.toLocal(e.clientX, e.clientY);
    if (p.x < 0 || p.y < 0 || p.x > this.w || p.y > this.h) {
      this.wakeLast = null;
      return;
    }
    var now = performance.now();
    var last = this.wakeLast;
    if (!last) {
      this.wakeLast = { x: p.x, y: p.y, t: now };
      return;
    }
    var dist = Math.hypot(p.x - last.x, p.y - last.y);
    if (dist < WAKE_SPACING) return;
    var speed = dist / Math.max((now - last.t) / 1000, 1 / 240);
    this.wakeLast = { x: p.x, y: p.y, t: now };
    if (speed < WAKE_MIN_SPEED) return;
    var k = clamp((speed - WAKE_MIN_SPEED) / (WAKE_FULL_SPEED - WAKE_MIN_SPEED), 0.3, 1);
    this.addRipple({ x: p.x, y: p.y, age: 0, amp: WAKE_AMP * k, wake: true });
    this.start();
  };

  proto.isDisabled = function () {
    var r = this.parts.root;
    return !!r.disabled || r.getAttribute("aria-disabled") === "true";
  };

  /* Coordonnées écran → coordonnées dans le bouton */
  proto.toLocal = function (clientX, clientY) {
    var root = this.parts.root;
    var r = root.getBoundingClientRect();
    var k = r.width / (root.offsetWidth || 1) || 1;
    return { x: (clientX - r.left) / k, y: (clientY - r.top) / k };
  };

  proto.press = function (down, x, y) {
    if (down) {
      this.pressed = true;
      this.dragTX = 0;
      this.dragTY = 0;
      if (x !== undefined && y !== undefined) {
        this.pressX = x;
        this.pressY = y;
        this.aimAt(x, y);
      }
    } else {
      this.track(false);
      if (!this.pressed) return;
      this.pressed = false;
      this.dragTX = 0;
      this.dragTY = 0;
    }
    if (!this.reduce) this.start();
  };

  proto.aimAt = function (x, y) {
    this.dimpleX = x;
    this.dimpleY = y;
    this.originX = clamp((x - this.w / 2) / Math.max(this.w / 2, 1), -1, 1);
    this.originY = clamp((y - this.h / 2) / Math.max(this.h / 2, 1), -1, 1);
  };

  proto.track = function (on) {
    if (on === this.tracking) return;
    this.tracking = on;
    var method = on ? "addEventListener" : "removeEventListener";
    window[method]("pointermove", this.onDragMove);
    window[method]("pointerup", this.onDragEnd);
    window[method]("pointercancel", this.onDragEnd);
  };

  proto.onDragMove = function (e) {
    if (!this.pressed || e.pointerId !== this.pointerId) return;
    var p = this.toLocal(e.clientX, e.clientY);
    var outX = Math.max(0, -p.x, p.x - this.w);
    var outY = Math.max(0, -p.y, p.y - this.h);
    if (Math.hypot(outX, outY) > DRAG_BREAK) {
      this.press(false);
      return;
    }
    this.aimAt(clamp(p.x, 0, this.w), clamp(p.y, 0, this.h));
    var b = this.bounceAmount();
    this.dragTX = rubber(p.x - this.pressX, DRAG_REACH_X) * b;
    this.dragTY = rubber(p.y - this.pressY, DRAG_REACH_Y) * b;
    if (!this.reduce) this.start();
  };

  proto.onDragEnd = function (e) {
    if (e.pointerId === this.pointerId) this.press(false);
  };

  proto.start = function () {
    if (this.raf || this.destroyed) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  };

  proto.tick = function (now) {
    var dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    var speed = clamp(this.settings.speed, 0.05, 10);
    var n = 0;
    for (var i = 0; i < this.ripples.length; i++) {
      var r = this.ripples[i];
      r.age += dt * speed * (r.wake ? WAKE_TIME : 1);
      if (r.age < LIFE) this.ripples[n++] = r;
    }
    this.ripples.length = n;
    var bodyBusy = this.stepBody(dt);
    var hoverBusy = this.stepHover(dt);
    this.applyTransform();
    this.render();
    this.raf = this.ripples.length || bodyBusy || hoverBusy ? requestAnimationFrame(this.tick) : 0;
  };

  /* Éclaircissement au survol : fondu d'environ 0,25 s */
  proto.stepHover = function (dt) {
    var target = this.hovering ? 1 : 0;
    if (this.reduce) {
      this.hover.x = target;
      this.hover.v = 0;
      return false;
    }
    var left = dt;
    while (left > 1e-6) {
      var h = Math.min(left, 1 / 240);
      pull(this.hover, target, 3.2, 1, h);
      left -= h;
    }
    if (settled(this.hover, target)) {
      this.hover.x = target;
      this.hover.v = 0;
      return false;
    }
    return true;
  };

  /* Fait avancer le « ballon d'eau » de dt secondes ; renvoie true s'il bouge encore */
  proto.stepBody = function (dt) {
    if (this.reduce) {
      this.resetBody();
      return false;
    }
    var soft = clamp(this.settings.softness, 0, 1);
    var wobble = mix(4.8, 2.3, soft);
    var ring = mix(0.2, 0.15, soft);
    var down = this.pressed;
    var pressT = down ? 1 : 0;
    var tx = down ? this.originX : 0;
    var ty = down ? this.originY : 0;
    var gx = down ? this.dragTX : 0;
    var gy = down ? this.dragTY : 0;
    var b = this.bounceAmount();
    var w2 = function (f) { return Math.pow(2 * Math.PI * f, 2); };
    var left = dt;
    while (left > 1e-6) {
      var h = Math.min(left, 1 / 240);
      var vDepth = this.depth.v;
      var vSquash = this.squash.v;
      var vTiltX = this.tiltX.v;
      var vTiltY = this.tiltY.v;
      var vDragX = this.dragX.v;
      var vDragY = this.dragY.v;
      pull(this.dragX, gx, down ? 7 : wobble * 0.9, down ? 0.75 : ring * 1.3, h);
      pull(this.dragY, gy, down ? 7 : wobble * 0.9, down ? 0.75 : ring * 1.3, h);
      pull(this.dragLagX, this.dragX.x, wobble * 0.55, 0.35, h);
      pull(this.dragLagY, this.dragY.x, wobble * 0.55, 0.35, h);
      pull(this.depth, pressT, down ? 5.5 : 3.6, down ? 0.85 : 0.42, h);
      pull(this.squash, pressT, down ? wobble * 1.15 : wobble, down ? 0.38 : ring, h);
      pull(this.tiltX, tx, down ? 4 : wobble * 0.85, down ? 0.55 : ring * 1.6, h);
      pull(this.tiltY, ty, down ? 4 : wobble * 0.85, down ? 0.55 : ring * 1.6, h);
      pull(this.lag, this.squash.x, wobble * 0.6, 0.32, h);
      pull(this.driftX, tx, wobble * 0.5, 0.5, h);
      pull(this.driftY, ty, wobble * 0.5, 0.5, h);
      // Inertie de l'eau : elle est poussée à l'opposé de l'accélération de la coque
      var pushX = SLOSH_GAIN * b * (this.tiltX.v - vTiltX) + DRAG_SLOSH * (this.dragX.v - vDragX);
      var pushY = SLOSH_GAIN * b * (this.tiltY.v - vTiltY) + DRAG_SLOSH * (this.dragY.v - vDragY);
      pull(this.sloshX, -pushX / h / w2(SLOSH_FREQ), SLOSH_FREQ, SLOSH_DAMPING, h);
      pull(this.sloshY, -pushY / h / w2(SLOSH_FREQ), SLOSH_FREQ, SLOSH_DAMPING, h);
      pull(
        this.dome,
        (-DOME_GAIN * b * (this.squash.v - vSquash + this.depth.v - vDepth)) / h / w2(SLOSH_FREQ),
        SLOSH_FREQ,
        SLOSH_DAMPING,
        h
      );
      // Le contour ondule comme une goutte
      var kick =
        (this.squash.v - vSquash + this.depth.v - vDepth) / h +
        (0.05 * Math.hypot(this.dragX.v - vDragX, this.dragY.v - vDragY)) / h;
      var f3 = wobble * 1.9;
      var f4 = wobble * 2.9;
      pull(this.mode3, (-MODE3_GAIN * b * kick) / w2(f3), f3, 0.14, h);
      pull(this.mode4, (-MODE4_GAIN * b * kick) / w2(f4), f4, 0.14, h);
      left -= h;
    }
    var busy = !(
      settled(this.depth, pressT) &&
      settled(this.squash, pressT) &&
      settled(this.tiltX, tx) &&
      settled(this.tiltY, ty) &&
      settled(this.lag, this.squash.x) &&
      settled(this.driftX, tx) &&
      settled(this.driftY, ty) &&
      settled(this.sloshX, 0) &&
      settled(this.sloshY, 0) &&
      settled(this.dome, 0) &&
      settled(this.dragX, gx) &&
      settled(this.dragY, gy) &&
      settled(this.dragLagX, this.dragX.x) &&
      settled(this.dragLagY, this.dragY.x) &&
      settled(this.mode3, 0) &&
      settled(this.mode4, 0)
    );
    if (!busy && !down) this.resetBody();
    return busy;
  };

  proto.resetBody = function () {
    [
      this.depth, this.squash, this.tiltX, this.tiltY, this.lag,
      this.driftX, this.driftY, this.sloshX, this.sloshY, this.dome,
      this.dragX, this.dragY, this.dragLagX, this.dragLagY, this.mode3, this.mode4,
    ].forEach(function (sp) {
      sp.x = 0;
      sp.v = 0;
    });
    this.applyTransform();
  };

  proto.bounceAmount = function () {
    return this.reduce ? 0 : clamp(this.settings.bounce, 0, 3);
  };

  /* Traduit l'état des ressorts en déformation CSS de la coque */
  proto.applyTransform = function () {
    var body = this.parts.body;
    var label = this.parts.label;
    var atRest =
      this.depth.x === 0 && this.squash.x === 0 && this.tiltX.x === 0 && this.tiltY.x === 0 &&
      this.dragX.x === 0 && this.dragY.x === 0;
    if (atRest || this.reduce) {
      body.style.transform = "";
      label.style.transform = "";
      return;
    }
    var b = this.bounceAmount();
    var base = 1 - (1 - PRESS_SCALE) * this.depth.x;
    var q = 1 + SQUASH * b * this.squash.x;
    var w = Math.max(this.w, 1);
    var h = Math.max(this.h, 1);
    var depth = TILT_DEPTH * b;
    var ry = (Math.asin(clamp(depth / (w / 2), -1, 1)) * 180) / Math.PI;
    var rx = (Math.asin(clamp(depth / (h / 2), -1, 1)) * 180) / Math.PI;
    var perspective = clamp(4 * Math.min(w, h) + 120, 300, 900);
    var dx = this.dragX.x;
    var dy = this.dragY.x;
    var reach = Math.hypot(dx, dy);
    var stretch = "";
    if (reach > 0.01) {
      var st = 1 + DRAG_STRETCH * reach;
      var ang = (Math.atan2(dy, dx) * 180) / Math.PI;
      stretch =
        "rotate(" + ang.toFixed(2) + "deg) scale(" + st.toFixed(5) + ", " + (1 / st).toFixed(5) + ") rotate(" +
        (-ang).toFixed(2) + "deg) ";
    }
    var t =
      "translate(" + dx.toFixed(2) + "px, " + dy.toFixed(2) + "px) " +
      "perspective(" + perspective.toFixed(0) + "px) " +
      "rotateX(" + (-this.tiltY.x * rx).toFixed(3) + "deg) rotateY(" + (this.tiltX.x * ry).toFixed(3) + "deg) " +
      stretch +
      "scale(" + (base * q).toFixed(5) + ", " + (base / q).toFixed(5) + ")";
    body.style.transform = t;
    label.style.transform = t;
  };

  /* Lit les couleurs et ombres depuis les variables CSS --ui-water-* */
  proto.readTheme = function () {
    var cs = getComputedStyle(this.parts.root);
    var v = function (name, fb) { return cssColorToRGB(cs.getPropertyValue(name).trim(), fb); };
    this.hi = v("--ui-water-highlight", [0.95, 0.98, 1]);
    this.lo = v("--ui-water-shade", [0, 0.03, 0.05]);
    this.glow = v("--ui-water-glow", [0.5, 0.79, 1]);
    var probe = this.probe;
    if (probe) {
      var color = function (value, fb) {
        probe.style.color = value;
        return parseRGBA(getComputedStyle(probe).color, fb);
      };
      this.fillA = color("var(--ui-water-fill-top, #1f3d52)", this.fillA);
      this.fillB = color("var(--ui-water-fill-bottom, #0d202d)", this.fillB);
      this.edge = color("var(--ui-water-edge, rgb(150 210 255 / 0.16))", this.edge);
      this.rim = color("var(--ui-water-rim, rgb(255 255 255 / 0.12))", this.rim);
      this.hoverCol = color("var(--ui-water-hover, rgb(160 215 255 / 0.06))", this.hoverCol);
      probe.style.boxShadow = "var(--ui-water-drop, 0 14px 30px -14px rgb(0 0 0 / 0.75), 0 2px 6px rgb(0 0 0 / 0.3))";
      this.shadows = parseShadows(getComputedStyle(probe).boxShadow);
    }
    this.radiusRaw = cs.borderTopLeftRadius || "999px";
    var tone = this.settings.tone;
    if (tone !== "auto") {
      this.dark = tone === "dark";
      return;
    }
    var scheme = cs.colorScheme || "";
    var saysLight = scheme.indexOf("light") !== -1;
    var saysDark = scheme.indexOf("dark") !== -1;
    this.dark =
      saysDark && !saysLight ? true
      : saysLight && !saysDark ? false
      : !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  };

  proto.measure = function () {
    if (this.destroyed) return;
    var s = this.parts.surface;
    var w = s.offsetWidth;
    var h = s.offsetHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.radiusRaw = getComputedStyle(this.parts.root).borderTopLeftRadius || this.radiusRaw;
    var cv = this.parts.canvas;
    cv.width = Math.max(1, Math.round((w + 2 * BLEED) * dpr));
    cv.height = Math.max(1, Math.round((h + 2 * BLEED) * dpr));
    cv.style.left = cv.style.top = -BLEED + "px";
    cv.style.width = w + 2 * BLEED + "px";
    cv.style.height = h + 2 * BLEED + "px";
    this.render();
    this.scheduleRaster();
  };

  /* Rayon des coins en pixels ("999px" pilule, "50%" cercle…) */
  proto.radiusPx = function () {
    var half = Math.min(this.w, this.h) / 2;
    var raw = this.radiusRaw;
    var r = raw.slice(-1) === "%" ? (parseFloat(raw) / 100) * Math.min(this.w, this.h) : parseFloat(raw);
    return clamp(Number.isNaN(r) ? half : r, 0, half);
  };

  proto.scheduleRaster = function () {
    var self = this;
    if (this.rasterQueued || this.destroyed) return;
    this.rasterQueued = true;
    requestAnimationFrame(function () {
      self.rasterQueued = false;
      self.rasterize();
    });
  };

  /* Dessine texte et icônes dans une texture ; masque l'original seulement si ça réussit */
  proto.rasterize = function () {
    var self = this;
    var g = this.gl;
    var root = this.parts.root;
    if (!g || this.w < 1 || this.h < 1) return;
    var token = ++this.rasterToken;
    var W = Math.max(1, Math.round(this.w * this.dpr));
    var H = Math.max(1, Math.round(this.h * this.dpr));
    var cv = (this.scratch = this.scratch || document.createElement("canvas"));
    cv.width = W;
    cv.height = H;
    var ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(W / this.w, 0, 0, H / this.h, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    // On retire un instant la déformation pour mesurer les positions d'origine
    var body = this.parts.body;
    var label = this.parts.label;
    var bodyT = body.style.transform;
    var labelT = label.style.transform;
    body.style.transform = "";
    label.style.transform = "";
    var job;
    try {
      job = paintLabel(this.parts, ctx, function () { return token !== self.rasterToken; });
    } catch (e) {
      job = Promise.resolve(false);
    }
    body.style.transform = bodyT;
    label.style.transform = labelT;
    job
      .catch(function () { return false; })
      .then(function (ok) {
        if (token !== self.rasterToken || self.destroyed || self.gl !== g) return;
        var gl = g.gl;
        gl.bindTexture(gl.TEXTURE_2D, g.texture);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        try {
          if (!ok) throw new Error("repli");
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
        } catch (e) {
          ok = false;
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        }
        // on : le texte est dessiné dans l'eau ; lit : texte normal + éclairage seulement
        root.dataset.gl = ok ? "on" : "lit";
        self.render();
      });
  };

  proto.render = function () {
    var g = this.gl;
    if (!g || this.destroyed) return;
    var gl = g.gl;
    var u = g.u;
    var cv = this.parts.canvas;
    var S = this.settings;
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform2f(u.uRes, cv.width, cv.height);
    gl.uniform2f(u.uSize, Math.max(this.w, 1), Math.max(this.h, 1));

    var n = Math.min(this.ripples.length, MAX_RIPPLES);
    var buf = this.rippleBuffer;
    buf.fill(0);
    for (var i = 0; i < n; i++) {
      var r = this.ripples[i];
      buf[i * 4] = r.x;
      buf[i * 4 + 1] = r.y;
      buf[i * 4 + 2] = r.age;
      buf[i * 4 + 3] = r.wake ? -r.amp : r.amp;
    }
    gl.uniform4fv(u.uRip, buf);
    gl.uniform1i(u.uCount, n);
    gl.uniform4f(u.uWave, WAVE_SPEED, WAVELENGTH, clamp(S.rings, 0, 8), RING_DECAY);
    var strength = clamp(S.strength, 0, 4);
    var calm = 1 - 0.3 * clamp(this.bounceAmount() - 1, 0, 1);
    gl.uniform1f(u.uAmp, AMPLITUDE * strength * calm);
    gl.uniform3f(u.uDimple, this.dimpleX, this.dimpleY, this.reduce ? 0 : -this.depth.x * DIMPLE_DEPTH * strength);
    gl.uniform1f(u.uRefract, REFRACT_DEPTH * clamp(S.refraction, 0, 5));
    var b = this.bounceAmount();
    var qBody = 1 + SQUASH * b * this.squash.x;
    var qContent = 1 + SQUASH * b * this.lag.x;
    gl.uniform4f(
      u.uContent,
      qBody / qContent,
      qContent / qBody,
      this.driftX.x * CONTENT_DRIFT * b + (this.dragLagX.x - this.dragX.x),
      this.driftY.x * CONTENT_DRIFT * 0.6 * b + (this.dragLagY.x - this.dragY.x)
    );
    gl.uniform3f(u.uSlosh, this.sloshX.x, this.sloshY.x, this.dome.x);
    gl.uniform3f(u.uHi, this.hi[0], this.hi[1], this.hi[2]);
    gl.uniform3f(u.uLo, this.lo[0], this.lo[1], this.lo[2]);
    gl.uniform3f(u.uGlow, this.glow[0], this.glow[1], this.glow[2]);
    var L = this.dark ? LIGHTING.dark : LIGHTING.light;
    gl.uniform4f(u.uLight, L[0], L[1], L[2], L[3]);
    gl.uniform1f(u.uGlare, this.dark ? GLARE.dark : GLARE.light);
    gl.uniform1f(u.uWakeGain, this.dark ? 1 : WAKE_LIGHT_GAIN);

    // ---- Forme ----
    var w = Math.max(this.w, 1);
    var h = Math.max(this.h, 1);
    var glState = this.parts.root.dataset.gl;
    gl.uniform1f(u.uDpr, cv.width / (w + 2 * BLEED));
    gl.uniform1f(u.uBleed, BLEED);
    gl.uniform1f(u.uBody, glState === "on" || glState === "lit" ? 1 : 0);
    gl.uniform1f(u.uRadius, this.radiusPx());
    var bulge = this.reduce ? 0 : this.depth.x * PRESS_BULGE * b + Math.hypot(this.dragX.x, this.dragY.x) * DRAG_BULGE;
    var sigma = 0.42 * Math.min(w, h) + 8;
    gl.uniform4f(u.uBulge, this.dimpleX - w / 2, this.dimpleY - h / 2, bulge, sigma * sigma);
    var theta = Math.atan2((this.dimpleY - h / 2) / h, (this.dimpleX - w / 2) / w);
    gl.uniform3f(u.uModes, this.mode3.x, this.mode4.x, theta);
    gl.uniform1f(u.uRimWave, RIM_WAVE * Math.min(b, 1));
    // Dégradé de fond : identique à linear-gradient(160deg, haut, bas)
    var ang = (160 * Math.PI) / 180;
    var gdx = Math.sin(ang);
    var gdy = -Math.cos(ang);
    gl.uniform3f(u.uFillA, this.fillA[0], this.fillA[1], this.fillA[2]);
    gl.uniform3f(u.uFillB, this.fillB[0], this.fillB[1], this.fillB[2]);
    gl.uniform3f(u.uGrad, gdx, gdy, Math.abs(w * gdx) + Math.abs(h * gdy));
    gl.uniform4f(u.uHoverCol, this.hoverCol[0], this.hoverCol[1], this.hoverCol[2], this.hoverCol[3]);
    gl.uniform1f(u.uHover, this.hover.x);
    gl.uniform4f(u.uEdge, this.edge[0], this.edge[1], this.edge[2], this.edge[3]);
    gl.uniform4f(u.uRim, this.rim[0], this.rim[1], this.rim[2], this.rim[3]);
    var s1 = this.shadows[0];
    var s2 = this.shadows[1];
    var c1 = s1 ? s1.color : [0, 0, 0, 0];
    var g1 = s1 ? s1.geo : [0, 0, 0, 0];
    var c2 = s2 ? s2.color : [0, 0, 0, 0];
    var g2 = s2 ? s2.geo : [0, 0, 0, 0];
    gl.uniform4f(u.uSh1, c1[0], c1[1], c1[2], c1[3]);
    gl.uniform4f(u.uSh1Geo, g1[0], g1[1], g1[2], g1[3]);
    gl.uniform4f(u.uSh2, c2[0], c2[1], c2[2], c2[3]);
    gl.uniform4f(u.uSh2Geo, g2[0], g2[1], g2[2], g2[3]);
    var edgeLight = this.dark ? EDGE_LIGHT.dark : EDGE_LIGHT.light;
    var unlit = this.dark ? this.edge : this.lo;
    gl.uniform1f(u.uEdgeMix, clamp(S.edge, 0, 1.5));
    gl.uniform3f(u.uEdgeLit, edgeLight[0], edgeLight[1], this.reduce ? 0 : edgeLight[2]);
    gl.uniform3f(u.uEdgeUnlit, unlit[0], unlit[1], unlit[2]);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, g.texture);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  /* « Réduire les animations » : simple halo qui apparaît puis s'efface */
  proto.fadeAt = function (x, y) {
    var el = document.createElement("span");
    el.className = "ui-water-btn__fade";
    el.style.setProperty("--x", x + "px");
    el.style.setProperty("--y", y + "px");
    this.parts.surface.appendChild(el);
    if (el.animate) {
      el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: 700, easing: "ease-out" });
    }
    setTimeout(function () { el.remove(); }, 760);
  };

  /* Sans WebGL : quelques anneaux CSS qui s'élargissent et disparaissent */
  proto.cssRings = function (x, y) {
    var S = this.settings;
    var speed = clamp(S.speed, 0.05, 10);
    var reach = Math.hypot(Math.max(x, this.w - x), Math.max(y, this.h - y)) * 2;
    var count = 1 + Math.min(2, Math.round(clamp(S.rings, 0, 8)));
    for (var i = 0; i < count; i++) {
      var el = document.createElement("span");
      el.className = "ui-water-btn__ring";
      el.style.left = x - reach / 2 + "px";
      el.style.top = y - reach / 2 + "px";
      el.style.width = el.style.height = reach + "px";
      this.parts.surface.appendChild(el);
      var peak = clamp(0.7 * Math.pow(0.6, i) * clamp(S.strength, 0, 2), 0, 1);
      var duration = (LIFE * 1000) / speed;
      var delay = (i * 110) / speed;
      if (el.animate) {
        el.animate(
          [
            { transform: "scale(0.04)", opacity: peak },
            { transform: "scale(1)", opacity: 0 },
          ],
          { duration: duration, delay: delay, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)", fill: "both" }
        );
      }
      (function (node) {
        setTimeout(function () { node.remove(); }, duration + delay + 60);
      })(el);
    }
  };

  /* ======================================================================
     5. Mise en place sur la page
     ====================================================================== */

  /* Crée les calques internes autour du contenu existant du bouton */
  function preparer(root) {
    var label = document.createElement("span");
    label.className = "ui-water-btn__label";
    while (root.firstChild) label.appendChild(root.firstChild);
    var body = document.createElement("span");
    body.className = "ui-water-btn__body";
    body.setAttribute("aria-hidden", "true");
    var surface = document.createElement("span");
    surface.className = "ui-water-btn__surface";
    var canvas = document.createElement("canvas");
    canvas.className = "ui-water-btn__canvas";
    surface.appendChild(canvas);
    body.appendChild(surface);
    root.appendChild(body);
    root.appendChild(label);
    root.classList.add("est-eau");
    return { root: root, body: body, surface: surface, canvas: canvas, label: label };
  }

  /* Active l'effet sur tous les éléments [data-water] de la page */
  function initBoutonsEau(selecteur) {
    var elements = document.querySelectorAll(selecteur || "[data-water]");
    var moteurs = [];
    elements.forEach(function (el) {
      if (el.classList.contains("est-eau")) return;
      try {
        moteurs.push(new WaterRippleEngine(preparer(el), { tone: el.dataset.tone || WATER_DEFAULTS.tone }));
      } catch (e) {
        /* En cas de souci, le bouton reste un bouton normal */
      }
    });
    return moteurs;
  }

  window.OsmartBoutonsEau = { init: initBoutonsEau };
})();
