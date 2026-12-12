/* ==========================================================================
   OSMART — Fond « caustiques » (reflets de lumière au fond de l'eau)
   --------------------------------------------------------------------------
   Portage en JavaScript simple (sans React, Tailwind ni TypeScript) du
   composant « Caustics Background » de Kokonut UI (@dorianbaffier, MIT).

   - Le réseau lumineux d'un fond de piscine est calculé en WebGL 2.
   - Le titre « flotte » à la surface et projette son ombre sur le fond.
   - Toucher ou survoler l'eau crée des ondes qui déforment la lumière.
   - Respecte « réduire les animations » et se met en pause hors écran.
   - Sans WebGL 2 : le dégradé CSS de la section reste affiché.

   Utilisation dans le HTML :
     <section class="cta-finale" data-caustiques>
       <canvas class="cta-finale__canvas" aria-hidden="true"></canvas>
       <h2 data-caustique-titre>L'eau pure, chez vous.</h2>
       <a data-shadow="box" ...>Bouton qui projette aussi une ombre</a>
     </section>
   Couleurs : variables CSS --caustique-eau et --caustique-lumiere.
   ========================================================================== */
(function () {
  "use strict";

  var RIPPLES = 12;        // ondes vivantes en même temps
  var CELL = 150;          // taille des cellules lumineuses (px)
  var SHADOW_X = 16;       // décalage de l'ombre portée (px)
  var SHADOW_Y = 30;
  var SHADOW_BLUR = 7;
  var WAKE_SPEED = 0.25;   // vitesse du pointeur (px/ms) qui laisse un sillage
  var WAKE_EVERY = 70;

  var VERTEX =
    "#version 300 es\n" +
    "in vec2 aPos;\n" +
    "out vec2 vUv;\n" +
    "void main() {\n" +
    "  vUv = aPos * 0.5 + 0.5;\n" +
    "  gl_Position = vec4(aPos, 0.0, 1.0);\n" +
    "}";

  var FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform vec2 uRes;
uniform float uTime;
uniform vec4 uRipples[${RIPPLES}];
uniform sampler2D uMask;
uniform vec3 uWater;
uniform vec3 uLight;
uniform vec2 uShadow;

const float TAU = 6.28318530718;

vec2 hash(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}

// Le réseau de lumière d'un fond de piscine : les bords entre cellules mouvantes
float caustic(vec2 p, float t) {
  vec2 q = p;
  p += 0.34 * vec2(sin(p.y * 1.3 + t * 0.9), cos(p.x * 1.1 - t * 0.7));
  p += 0.12 * vec2(sin(p.y * 3.1 - t), cos(p.x * 2.7 + t * 1.2));
  vec2 n = floor(p);
  vec2 f = fract(p);
  float f1 = 8.0;
  float f2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = 0.5 + 0.42 * sin(t + TAU * hash(n + g));
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  float edge = sqrt(f2) - sqrt(f1);
  float line = pow(1.0 - smoothstep(0.0, 0.14, edge), 2.0);
  float halo = 1.0 - smoothstep(0.0, 0.32, edge);
  float glint = 0.6 + 0.4 * sin(q.x * 0.55 + t * 0.6) * cos(q.y * 0.45 - t * 0.5);
  return (line * 0.85 + halo * 0.18) * glint;
}

void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  vec2 bend = vec2(0.0);
  float focus = 0.0;
  for (int k = 0; k < ${RIPPLES}; k++) {
    vec4 r = uRipples[k];
    float age = uTime - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > 4.0) {
      continue;
    }
    vec2 d = px - r.xy;
    float dist = length(d);
    float x = dist - age * 240.0;
    float env = r.w * exp(-age * 0.8) * exp(-x * x / 2600.0) / (1.0 + dist * 0.002);
    bend += (d / max(dist, 1.0)) * sin(x * 0.085) * env * 26.0;
    focus += cos(x * 0.085) * env;
  }
  vec2 uv = (px + bend) / ${CELL}.0;
  float t = uTime * 0.5;
  float c = caustic(uv, t);
  // Un second réseau plus fin et plus pâle donne de la profondeur
  c = max(c, caustic(uv * 1.9 + 7.3, t * 0.8 + 3.0) * 0.22);
  // La crête d'une onde concentre la lumière, le creux la disperse
  c = clamp(c * (1.0 + focus * 1.2) + focus * 0.4, 0.0, 1.0);

  // Ce qui flotte bloque la lumière ; l'eau déforme aussi l'ombre
  vec2 sway = vec2(sin(uTime * 0.7), cos(uTime * 0.55)) * 2.5;
  vec2 s = (px - uShadow - bend * 1.4 - sway) / uRes;
  float shade = texture(uMask, s).r;

  vec3 floorCol = uWater * (1.0 - shade * 0.08);
  vec3 col = mix(floorCol, uLight, c * (1.0 - shade * 0.9));
  o = vec4(col, 1.0);
}`;

  function compile(gl, type, source) {
    var shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  /* Convertit une couleur CSS en RGB (0 à 1) en la peignant dans un pixel */
  function toRgb(color, probe) {
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = "#000";
    probe.fillStyle = color;
    probe.fillRect(0, 0, 1, 1);
    var d = probe.getImageData(0, 0, 1, 1).data;
    return [d[0] / 255, d[1] / 255, d[2] / 255];
  }

  /* Prépare le programme WebGL 2 et renvoie quelques fonctions de pilotage */
  function createWater(gl) {
    var vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
    var fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    var program = gl.createProgram();
    if (!(vertex && fragment && program)) return null;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.bindAttribLocation(program, 0, "aPos");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    var at = function (name) { return gl.getUniformLocation(program, name); };
    var u = {
      res: at("uRes"),
      time: at("uTime"),
      ripples: at("uRipples"),
      mask: at("uMask"),
      water: at("uWater"),
      light: at("uLight"),
      shadow: at("uShadow"),
    };

    var quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    var mask = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, mask);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));

    gl.useProgram(program);
    gl.uniform1i(u.mask, 0);
    gl.uniform2f(u.shadow, SHADOW_X, SHADOW_Y);

    return {
      resize: function (w, h, cssW, cssH) {
        gl.viewport(0, 0, w, h);
        gl.uniform2f(u.res, cssW, cssH);
      },
      setMask: function (source) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, mask);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      },
      setColors: function (water, light) {
        gl.uniform3f(u.water, water[0], water[1], water[2]);
        gl.uniform3f(u.light, light[0], light[1], light[2]);
      },
      setRipples: function (data) {
        gl.uniform4fv(u.ripples, data);
      },
      draw: function (time) {
        gl.uniform1f(u.time, time);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
    };
  }

  /* Peint tout ce qui « flotte » ([data-shadow]) dans un masque flou pour l'ombre */
  function drawMask(canvas, root) {
    var rect = root.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width));
    canvas.height = Math.max(1, Math.round(rect.height));
    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.filter = "blur(" + SHADOW_BLUR + "px)";
    ctx.fillStyle = "white";
    root.querySelectorAll("[data-shadow]").forEach(function (el) {
      var box = el.getBoundingClientRect();
      var x = box.left - rect.left;
      var y = box.top - rect.top;
      if (el.dataset.shadow === "text") {
        var style = getComputedStyle(el);
        ctx.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
        if ("letterSpacing" in ctx) ctx.letterSpacing = style.letterSpacing;
        ctx.textBaseline = "alphabetic";
        var word = el.textContent || "";
        var m = ctx.measureText(word);
        var baseline = y + (box.height + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
        ctx.fillText(word, x, baseline);
      } else {
        var radius = Math.min(parseFloat(getComputedStyle(el).borderRadius) || 0, box.height / 2);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, box.width, box.height, radius);
        else ctx.rect(x, y, box.width, box.height);
        ctx.fill();
      }
    });
  }

  /* Découpe le titre en mots : chaque mot projette sa propre ombre */
  function decouperTitre(titre) {
    var mots = titre.textContent.trim().split(/\s+/);
    titre.textContent = "";
    mots.forEach(function (mot, i) {
      var span = document.createElement("span");
      span.dataset.shadow = "text";
      span.textContent = mot;
      titre.appendChild(span);
      if (i < mots.length - 1) titre.appendChild(document.createTextNode(" "));
    });
  }

  function initCaustiques(root) {
    var canvas = root.querySelector("canvas");
    if (!canvas) return;
    var gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false });
    var probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    var water = gl ? createWater(gl) : null;
    if (!(probe && water)) return; // repli : le dégradé CSS reste visible

    var titre = root.querySelector("[data-caustique-titre]");
    if (titre) decouperTitre(titre);

    var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var interactive = root.dataset.caustiques !== "statique";
    var maskCanvas = document.createElement("canvas");
    var ripples = new Float32Array(RIPPLES * 4);
    var born = performance.now();
    var clock = function () { return (performance.now() - born) / 1000; };
    var next = 0;
    var raf = 0;
    var visible = true;
    var onScreen = true;
    var width = 0;
    var height = 0;
    var hand = { x: 0, y: 0, t: 0, wake: 0 };

    var drop = function (x, y, strength) {
      ripples.set([x, y, clock(), strength], next * 4);
      next = (next + 1) % RIPPLES;
      water.setRipples(ripples);
    };

    var cs = getComputedStyle(root);
    water.setColors(
      toRgb(cs.getPropertyValue("--caustique-eau").trim() || "#cfe8ee", probe),
      toRgb(cs.getPropertyValue("--caustique-lumiere").trim() || "#ffffff", probe)
    );

    var build = function () {
      var rect = root.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      if (width < 2 || height < 2) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      water.resize(canvas.width, canvas.height, width, height);
      drawMask(maskCanvas, root);
      water.setMask(maskCanvas);
      water.draw(reduceMotion ? 8 : clock());
    };

    var frame = function () {
      raf = 0;
      if (!visible) return;
      water.draw(clock());
      raf = requestAnimationFrame(frame);
    };
    var start = function () {
      if (!raf && visible && !reduceMotion) raf = requestAnimationFrame(frame);
    };

    water.setRipples(ripples);
    build();
    canvas.style.opacity = "1";
    start();

    // Une première goutte quand la section apparaît, pour montrer que l'eau réagit
    var premiereGoutte = false;

    // Les polices web peuvent arriver après le premier masque : on le redessine
    if (document.fonts) document.fonts.ready.then(build);

    new ResizeObserver(build).observe(root);
    new IntersectionObserver(function (entries) {
      onScreen = entries[0].isIntersecting;
      visible = onScreen && document.visibilityState === "visible";
      if (onScreen && !premiereGoutte && interactive && !reduceMotion) {
        premiereGoutte = true;
        setTimeout(function () { drop(width * 0.68, height * 0.3, 1.1); }, 400);
      }
      start();
    }).observe(root);
    document.addEventListener("visibilitychange", function () {
      visible = onScreen && document.visibilityState === "visible";
      start();
    });

    if (!interactive || reduceMotion) return;
    var local = function (event) {
      var rect = root.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    root.addEventListener("pointermove", function (event) {
      var p = local(event);
      var now = event.timeStamp;
      var dt = Math.max(1, now - hand.t);
      var speed = Math.hypot(p.x - hand.x, p.y - hand.y) / dt;
      if (hand.t && speed > WAKE_SPEED && now - hand.wake > WAKE_EVERY) {
        drop(p.x, p.y, Math.min(0.45, speed * 0.25));
        hand.wake = now;
      }
      hand.x = p.x;
      hand.y = p.y;
      hand.t = now;
    });
    root.addEventListener("pointerleave", function () { hand.t = 0; });
    root.addEventListener("pointerdown", function (event) {
      if (event.target.closest("a, button, input, textarea, select")) return;
      var p = local(event);
      drop(p.x, p.y, 1.4);
    });
  }

  window.OsmartCaustiques = {
    init: function () {
      document.querySelectorAll("[data-caustiques]").forEach(function (root) {
        try {
          initCaustiques(root);
        } catch (e) {
          /* Le dégradé CSS reste affiché en cas de souci */
        }
      });
    },
  };
})();
