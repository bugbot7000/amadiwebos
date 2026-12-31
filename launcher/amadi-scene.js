/* Amadi Beach Front Resort home screen for Clean Your TV (webOS): what it looks like and
 * how it moves. The same pictures and timing as the Amadi Android launcher, build 134
 * (lib/amadi/amadi_scene.dart, amadi_intro.dart, promo_poster.dart, AmadiCardView.java).
 *
 * Built for slow TVs: every letter, icon and app tile is drawn once into a "sheet" (one
 * canvas). During the animation only pieces of those sheets are copied to new places; at
 * rest nothing is drawn at all. Positions are on a 1920x1080 stage; times are seconds. */
(function (root) {
  'use strict';
  var doc = root.document;
  var W = 1920,
    H = 1080,
    DEG = Math.PI / 180;
  var YELLOW = '#FFC225';
  // The pulse that runs once through the Wi-Fi and phone details starts here.
  var PULSE_AT = 2.35;

  // Where the home screen's parts rest: in the middle, or to the left of a promo. The dock
  // has five apps here (four on Android), so beside a promo its tiles are a little smaller.
  var NORMAL = { centre: 960, maxWidth: 1700, info: 1, dockTop: 790, dock: 1 };
  var BESIDE = {
    centre: 650,
    maxWidth: 1100,
    info: 0.95,
    dockTop: 822,
    dock: 0.645
  };

  function canvas(w, h) {
    var c = doc.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }

  // ---------------------------------------------------------------- timing
  function clamp(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }
  function bez(x1, y1, x2, y2) {
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var lo = 0,
        hi = 1,
        t = x;
      for (var i = 0; i < 24; i++) {
        t = (lo + hi) / 2;
        var v =
          3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
        if (v < x) lo = t;
        else hi = t;
      }
      return (
        3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t
      );
    };
  }
  var grow = bez(0.3, 1.3, 0.5, 1);
  function part(s, from, length) {
    return clamp((s - from) / length);
  }
  function smooth(p) {
    return p * p * p * (p * (p * 6 - 15) + 10);
  }
  function mix(a, b, p) {
    return a + (b - a) * p;
  }
  // 0 to 1, a little past it, and back to rest.
  function spring(t, speed, damping) {
    return t <= 0 ? 0 : 1 - Math.exp(-damping * t) * Math.cos(speed * t);
  }
  // Scattered but always the same, so every run of the animation is identical.
  function scatter(i) {
    var x = Math.sin(i * 127.1 + 3.7) * 43758.5;
    return x - Math.floor(x);
  }
  // When the breeze brings something that rests at x: from left to right, the top first.
  function breezeAt(x, later) {
    return 0.68 + (x / W) * 0.4 + (later || 0);
  }

  // The way of everything beside a promo that comes or goes: from the middle to the left,
  // or back. Each line sets off at its own moment.
  var GLIDE = 2.1;
  function glideAt(g, delay) {
    var t = g.t - delay,
      p = spring(t, 3.1, 4.6);
    return t > 1.6 ? mix(p, 1, part(t, 1.6, 0.3)) : p;
  }
  function glideTile(g, i, of) {
    return glideAt(
      g,
      g.to === NORMAL ? 0.15 + 0.04 * (of - 1 - i) : 0.05 + 0.03 * i
    );
  }

  // ---------------------------------------------------------------- sheets
  var SERIF = { family: "'Amadi Serif', serif", up: 1.082, down: 0.251 };
  var SANS = {
    family: "'Amadi Sans', sans-serif",
    up: 0.927734,
    down: 0.244141
  };
  function style(face, size, weight, italic, color, spacing) {
    return {
      face: face,
      size: size,
      color: color || '#fff',
      spacing: spacing || 0,
      font:
        (italic ? 'italic ' : '') +
        (weight || 400) +
        ' ' +
        size +
        'px ' +
        face.family
    };
  }
  var ruler = canvas(8, 8).getContext('2d');
  function widthOf(text, st) {
    if (!text) return 0;
    ruler.font = st.font;
    return ruler.measureText(text).width + st.spacing * text.length;
  }
  // The baseline of a line of text in the middle of a row that starts at top.
  function baseline(st, top, high) {
    return top + high / 2 + ((st.face.up - st.face.down) / 2) * st.size;
  }

  // Collects drawings and packs them into one canvas.
  function Sheet() {
    this.jobs = [];
    this.image = null;
  }
  Sheet.prototype.add = function (l, t, r, b, draw, x, advance) {
    l = Math.floor(l);
    t = Math.floor(t);
    var p = {
      l: l,
      t: t,
      w: Math.ceil(r) - l,
      h: Math.ceil(b) - t,
      x: x || 0,
      a: advance || 0,
      sx: 0,
      sy: 0,
      draw: draw
    };
    this.jobs.push(p);
    return p;
  };
  Sheet.prototype.bake = function () {
    var order = this.jobs.slice().sort(function (a, b) {
      return b.h - a.h;
    });
    var x = 0,
      y = 0,
      row = 0,
      width = 1;
    order.forEach(function (p) {
      if (x > 0 && x + p.w > 2048) {
        x = 0;
        y += row + 2;
        row = 0;
      }
      p.sx = x;
      p.sy = y;
      x += p.w + 2;
      row = Math.max(row, p.h);
      width = Math.max(width, x);
    });
    this.image = canvas(width, y + row);
    var c = this.image.getContext('2d');
    order.forEach(function (p) {
      c.save();
      c.beginPath();
      c.rect(p.sx, p.sy, p.w, p.h);
      c.clip();
      c.translate(p.sx - p.l, p.sy - p.t);
      p.draw(c);
      c.restore();
      p.draw = null;
    });
    this.jobs = null;
    return this;
  };

  // Pieces to draw this frame: all shadows first, then the faces.
  function Batch(ctx, image) {
    this.ctx = ctx;
    this.image = image;
    this.faces = [];
    this.shadows = [];
    this.z = 1;
    this.ox = this.oy = 0;
  }
  // Puts what is drawn next, at rest on a line whose middle is at y, where the glide has it.
  Batch.prototype.line = function (g, y, delay, before) {
    if (!g) return;
    var p = glideAt(g, delay),
      z = mix(before || 1, 1, p),
      centre = mix(g.from.centre, g.to.centre, p);
    this.z = z;
    this.ox = centre - g.to.centre * z;
    this.oy = y - y * z;
  };
  // Moved by mx,my, and scaled and turned around px,py: a point where the piece rests.
  Batch.prototype.add = function (list, p, mx, my, px, py, scale, turn, alpha) {
    if (alpha <= 0 || !p || !p.w) return;
    var c = scale * Math.cos(turn),
      s = scale * Math.sin(turn),
      dx = p.l - px,
      dy = p.t - py,
      z = this.z;
    list.push(
      p,
      c * z,
      s * z,
      (px + mx + c * dx - s * dy) * z + this.ox,
      (py + my + s * dx + c * dy) * z + this.oy,
      alpha
    );
  };
  Batch.prototype.glyph = function (
    g,
    mx,
    my,
    px,
    py,
    scale,
    turn,
    alpha,
    yellow
  ) {
    if (alpha <= 0) return;
    this.add(this.shadows, g.s, mx, my, px, py, scale, turn, alpha);
    if (!yellow || yellow < 1)
      this.add(this.faces, g.f, mx, my, px, py, scale, turn, alpha);
    if (yellow)
      this.add(this.faces, g.y, mx, my, px, py, scale, turn, alpha * yellow);
  };
  // Blown in from the left to its place; u is the time since it set off.
  Batch.prototype.arrive = function (g, y, u, i, wide) {
    if (u <= 0) return;
    var left = 1 - spring(u, 6.4, 5);
    this.glyph(
      g,
      -250 * left,
      (wide ? 10 : 34) * left * Math.sin(i + u * 5),
      g.x + g.a / 2,
      y,
      1,
      (wide ? -2 : -13) * DEG * left,
      part(u, 0, 0.34)
    );
  };
  Batch.prototype.draw = function () {
    var ctx = this.ctx,
      image = this.image;
    [this.shadows, this.faces].forEach(function (list) {
      for (var i = 0; i < list.length; i += 6) {
        var p = list[i];
        ctx.globalAlpha = Math.min(1, list[i + 5]);
        ctx.setTransform(
          list[i + 1],
          list[i + 2],
          -list[i + 2],
          list[i + 1],
          list[i + 3],
          list[i + 4]
        );
        ctx.drawImage(image, p.sx, p.sy, p.w, p.h, 0, 0, p.w, p.h);
      }
    });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
  };

  // Soft dark edge that keeps the text readable on bright photos. Only the shadow is
  // drawn: the text itself is far outside the picture.
  var AWAY = 6000;
  var SOFTEN = [
    [0.75, 0, 5.6],
    [0.6, 2, 12.5],
    [0.5, 2, 28.7]
  ];
  function shadowed(c, draw) {
    SOFTEN.forEach(function (s) {
      c.shadowColor = 'rgba(0,0,0,' + s[0] + ')';
      c.shadowOffsetX = AWAY;
      c.shadowOffsetY = s[1];
      c.shadowBlur = s[2];
      c.fillStyle = '#000';
      draw();
    });
  }
  function textGlyph(b, text, st, x, y, advance, pad, yellow) {
    var top = y - st.face.up * st.size,
      bottom = y + st.face.down * st.size;
    function face(color) {
      return b.add(
        x - pad,
        top - 4,
        x + advance + pad,
        bottom + 4,
        function (c) {
          c.font = st.font;
          c.fillStyle = color;
          c.fillText(text, x, y);
        }
      );
    }
    var sp = Math.max(30, pad);
    return {
      x: x,
      a: advance,
      f: face(st.color),
      y: yellow ? face(YELLOW) : null,
      s: b.add(x - sp, top - 30, x + advance + sp, bottom + 30, function (c) {
        c.font = st.font;
        shadowed(c, function () {
          c.fillText(text, x - AWAY, y);
        });
      })
    };
  }
  // One piece per letter, each exactly where it sits in the whole line.
  function glyphs(b, text, st, x, top, high, yellow) {
    var y = baseline(st, top, high),
      out = [];
    for (var i = 0; i < text.length; i++) {
      var left = x + widthOf(text.slice(0, i), st),
        right = x + widthOf(text.slice(0, i + 1), st);
      // A space draws nothing, but it keeps its turn in the letter by letter timing.
      if (text.charAt(i) === ' ')
        out.push({ x: left, a: right - left, f: null, s: null, y: null });
      else
        out.push(
          textGlyph(
            b,
            text.charAt(i),
            st,
            left,
            y,
            right - left,
            st.size * 0.3,
            yellow
          )
        );
    }
    return out;
  }
  function phrase(b, text, st, x, top, high, pad) {
    return textGlyph(
      b,
      text,
      st,
      x,
      baseline(st, top, high),
      widthOf(text, st),
      pad || 6
    );
  }

  // ---------------------------------------------------------------- icons (24x24 grid)
  function iconPath(c, icon) {
    c.beginPath();
    function arc(x0, y, r) {
      var cy = y + Math.sqrt(r * r - (12 - x0) * (12 - x0));
      c.moveTo(x0, y);
      c.arc(
        12,
        cy,
        r,
        Math.atan2(y - cy, x0 - 12),
        Math.atan2(y - cy, 12 - x0)
      );
    }
    if (icon === 'wifi') {
      arc(2, 9, 15);
      arc(5, 12.5, 10.5);
      arc(8.5, 16, 5);
      c.moveTo(13, 19.5);
      c.arc(12, 19.5, 1, 0, 2 * Math.PI);
    } else if (icon === 'ethernet') {
      c.rect(9, 2.5, 6, 5.5);
      c.rect(2.5, 16, 6, 5.5);
      c.rect(15.5, 16, 6, 5.5);
      c.moveTo(12, 8);
      c.lineTo(12, 12);
      c.moveTo(5.5, 16);
      c.lineTo(5.5, 12);
      c.lineTo(18.5, 12);
      c.lineTo(18.5, 16);
    } else if (icon === 'key') {
      c.moveTo(12, 15.5);
      c.arc(7.5, 15.5, 4.5, 0, 2 * Math.PI);
      c.moveTo(10.8, 12.2);
      c.lineTo(20, 3);
      c.moveTo(16, 7);
      c.lineTo(19, 10);
    } else if (icon === 'bell') {
      c.moveTo(3, 18);
      c.lineTo(21, 18);
      c.moveTo(5, 18);
      c.arc(12, 18, 7, Math.PI, 2 * Math.PI);
      c.moveTo(12, 11);
      c.lineTo(12, 8);
      c.moveTo(10, 8);
      c.lineTo(14, 8);
    } else {
      c.moveTo(7, 3);
      c.lineTo(7, 21);
      c.moveTo(4, 3);
      c.lineTo(4, 8);
      c.arc(7, 8, 3, Math.PI, 0, true);
      c.lineTo(10, 3);
      c.moveTo(17, 21);
      c.lineTo(17, 3);
      c.bezierCurveTo(14, 4.5, 13, 8, 13, 12);
      c.lineTo(17, 12);
    }
  }
  function drawIcon(c, icon, x, y, size, color, shadow, off) {
    function strokes(cut) {
      c.save();
      c.translate(x - (shadow ? AWAY : 0), y);
      c.scale(size / 24, size / 24);
      c.lineWidth = 1.7;
      c.lineCap = c.lineJoin = 'round';
      c.strokeStyle = color;
      iconPath(c, icon);
      c.stroke();
      if (off) {
        // Red, so staff notice it from across the room.
        c.lineWidth = 2.6;
        c.strokeStyle = cut;
        c.beginPath();
        c.moveTo(3, 3);
        c.lineTo(21, 21);
        c.stroke();
      }
      c.restore();
    }
    if (!shadow) return strokes('#FF4D42');
    c.shadowOffsetX = AWAY;
    c.shadowColor = 'rgba(0,0,0,.75)';
    c.shadowBlur = 4;
    strokes('#000');
    c.shadowColor = 'rgba(0,0,0,.6)';
    c.shadowBlur = 12;
    strokes('#000');
  }
  // Wi-Fi or ethernet symbol; crossed out without internet. 80x80, the icon 40 in its middle.
  function networkIcon(wired, online) {
    var out = canvas(80, 80),
      c = out.getContext('2d'),
      icon = wired ? 'ethernet' : 'wifi';
    c.save();
    drawIcon(c, icon, 20, 20, 40, '#fff', true, !online);
    c.restore();
    drawIcon(c, icon, 20, 20, 40, '#fff', false, !online);
    return out;
  }

  // ---------------------------------------------------------------- greeting
  // "Dear Maya," / "Welcome to ..." on the welcome, "Good evening, Maya" at home.
  var DEAR = 352 + 71,
    WELCOME = 532 + 43,
    HI = 346 + 62;
  function Greeting(words, place, from) {
    var b = new Sheet(),
      s = this,
      name = words.name;
    function fit(p, w) {
      return Math.min(1, p.maxWidth / w);
    }
    // How large a line was where it came from, compared with here.
    function was(w) {
      return fit(from, w) / fit(place, w);
    }
    function roman(size) {
      return style(SERIF, size);
    }
    function italic(size) {
      return style(SERIF, size, 400, true);
    }
    var good = 'Good ' + words.part + (name ? ', ' : '');
    var w =
      widthOf('Dear ', roman(109)) +
      widthOf(name, italic(109)) +
      widthOf(',', roman(109));
    s.was0 = was(w);
    var d = (s.size0 = 109 * fit(place, w));
    w *= d / 109;
    var x = place.centre - w / 2,
      x0 = x + widthOf('Dear ', roman(d));
    s.x0 = x0 + widthOf(name, italic(d)) / 2;
    s.dear = name
      ? glyphs(b, 'Dear ', roman(d), x, 352, 142).concat(
          glyphs(b, ',', roman(d), x0 + widthOf(name, italic(d)), 352, 142)
        )
      : [];
    w = widthOf(good, roman(96)) + widthOf(name, italic(96));
    s.was1 = was(w);
    var g = (s.size1 = 96 * fit(place, w));
    x = place.centre - (w * g) / 96 / 2;
    var x1 = x + widthOf(good, roman(g));
    s.x1 = x1 + widthOf(name, italic(g)) / 2;
    s.good = glyphs(b, good, roman(g), x, 346, 124);
    if (name) {
      // Drawn for both sizes, so it is sharp at rest on either screen.
      s.name0 = phrase(b, name, italic(d), x0, 352, 142, 24);
      s.name1 = phrase(b, name, italic(g), x1, 346, 124, 24);
    }
    var welcome = 'Welcome to Amadi Beach Front Resort',
      wide = widthOf(welcome, roman(65)),
      wel = roman(65 * fit(place, wide));
    s.wasWelcome = was(wide);
    s.welcome = glyphs(
      b,
      welcome,
      wel,
      place.centre - widthOf(welcome, wel) / 2,
      532,
      86
    );
    var press = 'Press any button to continue',
      small = style(SANS, 28, 400, false, 'rgba(255,255,255,.82)');
    s.press = phrase(
      b,
      press,
      small,
      place.centre - widthOf(press, small) / 2,
      951,
      39
    );
    s.image = b.bake().image;
  }
  // enter: how far a line of the welcome has come in (0 to 1), by its turn in seconds.
  Greeting.prototype.paint = function (ctx, s, enter, glide) {
    var b = new Batch(ctx, this.image),
      self = this,
      in0 = enter ? enter(0) : 1,
      in1 = enter ? enter(0.12) : 1,
      in2 = enter ? enter(0.5) : 1;
    if (in0 <= 0) return;
    // The breeze takes the welcome away to the right, letter by letter.
    if (s < 1.2) {
      var i = 0;
      var leave = function (g, y, row, shown) {
        var x = g.x + g.a / 2,
          n = i++;
        var p =
            s <= 0 ? 0 : part(s, (1 - x / W) * 0.34 + scatter(n) * 0.1, 0.74),
          far = p * p;
        var lift =
          0.7 * (0.5 + 0.5 * Math.sin(x * 0.0065 + row * 2)) +
          0.3 * scatter(n + 5);
        b.glyph(
          g,
          640 * far + 30 * p,
          (-130 * lift - 20) * Math.sin(p * Math.PI * 0.8) -
            60 * far * (lift - 0.2) +
            22 * (1 - shown),
          x,
          y,
          1 - 0.15 * far,
          (14 + 40 * lift) * DEG * far,
          shown * (1 - Math.pow(p, 1.7))
        );
      };
      b.line(glide, DEAR, 0, this.was0);
      this.dear.forEach(function (g) {
        leave(g, DEAR, 2, in0);
      });
      b.line(glide, WELCOME, 0.07, this.wasWelcome);
      this.welcome.forEach(function (g) {
        leave(g, WELCOME, 3, in1);
      });
      var q = part(s, 0, 0.3);
      b.line(glide, 970.5, 0.14);
      b.glyph(
        this.press,
        0,
        24 * q * q * q + 22 * (1 - in2),
        0,
        0,
        1,
        0,
        in2 * (1 - q)
      );
    }
    b.line(glide, HI, 0.1, this.was1);
    this.good.forEach(function (g, i) {
      b.arrive(g, HI, s - breezeAt(g.x + g.a / 2, 0.1), i);
    });
    // The name rides the breeze in one piece, over a little arc, to its place at home.
    if (this.name0) {
      if (s < 0.7) b.line(glide, DEAR, 0, this.was0);
      var p = part(s, 0.16, 1.15),
        way = smooth(p),
        arc = Math.sin(p * Math.PI),
        z = self.size0 / self.size1;
      var x = mix(this.x0, this.x1, way),
        y = mix(DEAR, HI, way) - 64 * arc + 22 * (1 - in0);
      var scale = mix(z, 1, way) + 0.08 * arc,
        turn = p >= 1 ? 0 : 7 * DEG * Math.sin(2 * Math.PI * p);
      if (way < 0.5)
        b.glyph(
          this.name0,
          x - this.x0,
          y - DEAR,
          this.x0,
          DEAR,
          scale / z,
          turn,
          in0
        );
      else
        b.glyph(this.name1, x - this.x1, y - HI, this.x1, HI, scale, turn, 1);
    }
    b.draw();
  };

  // ---------------------------------------------------------------- clock
  // The clock and the line under it: room, date and temperature.
  function Clock(words, place) {
    var b = new Sheet(),
      big = style(SANS, 150, 300, false, '#fff', -3),
      half = style(SANS, 34),
      small = style(SANS, 28);
    var wide = widthOf(words.time, big),
      x = place.centre - (wide + 18 + widthOf(words.half, half)) / 2;
    this.digits = glyphs(b, words.time, big, x, 86, 160);
    // AM/PM sits on the clock's baseline.
    this.digits.push(
      textGlyph(
        b,
        words.half,
        half,
        x + wide + 18,
        baseline(big, 86, 160),
        widthOf(words.half, half),
        6
      )
    );
    this.date = phrase(
      b,
      words.date,
      small,
      place.centre - widthOf(words.date, small) / 2,
      258,
      39
    );
    this.image = b.bake().image;
  }
  Clock.prototype.paint = function (ctx, s, glide) {
    if (s <= 0.68) return;
    var b = new Batch(ctx, this.image);
    b.line(glide, 166, 0);
    this.digits.forEach(function (g, i) {
      b.arrive(g, 166, s - breezeAt(g.x + g.a / 2), i);
    });
    b.line(glide, 277.5, 0.05);
    b.arrive(
      this.date,
      277.5,
      s - breezeAt(this.date.x + this.date.a / 2, 0.05),
      8,
      true
    );
    b.draw();
  };

  // ---------------------------------------------------------------- Wi-Fi and phone details
  var STARTS = [0, 0.5, 1.15, 1.35];
  function swell(u) {
    if (u <= 0 || u >= 1) return 0;
    var v = Math.sin(Math.PI * u);
    return v * v;
  }
  function Info(words, place, from) {
    var b = new Sheet(),
      s = this;
    s.items = [];
    s.was = [];
    function row(top, list, wave) {
      function width(z) {
        var w = 64 * z * (list.length - 1);
        list.forEach(function (it) {
          w +=
            (42 + 28) * z +
            widthOf(it[1], style(SANS, 36 * z)) +
            widthOf(it[2], style(SANS, 36 * z, 500));
        });
        return w;
      }
      // A very long password makes the row smaller.
      function fit(p) {
        return Math.min(p.info, p.maxWidth / width(1));
      }
      var z = fit(place),
        x = place.centre - width(z) / 2,
        plain = style(SANS, 36 * z, 400, false, 'rgba(255,255,255,.9)'),
        bold = style(SANS, 36 * z, 500);
      s.was.push(fit(from) / z);
      list.forEach(function (it) {
        var left = x,
          size = 42 * z,
          ix = x,
          iy = top + (60 - size) / 2,
          item = {};
        function icon(shadow) {
          var pad = shadow ? 20 : 3;
          return b.add(
            ix - pad,
            iy - pad,
            ix + size + pad,
            iy + size + pad,
            function (c) {
              drawIcon(
                c,
                it[0],
                ix,
                iy,
                size,
                shadow ? '#000' : YELLOW,
                shadow,
                false
              );
            }
          );
        }
        item.icon = { x: ix, a: size, f: icon(false), s: icon(true) };
        item.ix = ix + size / 2;
        x += size + 14 * z;
        item.label = phrase(b, it[1], plain, x, top, 60);
        x += widthOf(it[1], plain) + 14 * z;
        item.letters = wave ? glyphs(b, it[2], bold, x, top, 60, true) : [];
        item.value = wave
          ? null
          : phrase(
              b,
              it[2],
              style(SANS, 36 * z, 500, false, YELLOW),
              x,
              top,
              60
            );
        x += widthOf(it[2], bold);
        item.x = (left + x) / 2;
        item.y = top + 30;
        x += 64 * z;
        s.items.push(item);
      });
    }
    row(
      552,
      [
        ['wifi', 'Wi-Fi', words.network],
        ['key', 'Password', words.password]
      ],
      true
    );
    row(
      622,
      [
        ['bell', 'Front desk', words.desk],
        ['food', 'Restaurant', words.restaurant]
      ],
      false
    );
    // Seconds the pulse takes.
    s.pulse = Math.max(
      STARTS[3] + 0.6,
      0.52 + s.items[0].letters.length * 0.032,
      1.02 + s.items[1].letters.length * 0.032
    );
    s.image = b.bake().image;
  }
  Info.prototype.paint = function (ctx, s, glide) {
    if (s <= 0.88) return;
    var b = new Batch(ctx, this.image),
      was = this.was;
    this.items.forEach(function (it, i) {
      var u = s - breezeAt(it.x, i < 2 ? 0.2 : 0.26);
      if (u <= 0) return;
      b.line(glide, it.y, i < 2 ? 0.15 : 0.19, was[i < 2 ? 0 : 1]);
      var left = 1 - spring(u, 6.4, 5),
        alpha = part(u, 0, 0.34),
        pulse = s - PULSE_AT - STARTS[i];
      var mx = -250 * left,
        my = 10 * left * Math.sin(i + u * 5),
        lean = -2 * DEG * left,
        c = Math.cos(lean),
        d = Math.sin(lean);
      // Its own pulse, inside the arrival of the whole item, which leans as one.
      function put(g, x, more, lift, turn, yellow) {
        var ox = x - it.x;
        b.glyph(
          g,
          mx + ox * c - ox,
          my + ox * d - lift,
          x,
          it.y,
          more,
          lean + turn,
          alpha,
          yellow
        );
      }
      var ring = swell(pulse / 0.6);
      put(
        it.icon,
        it.ix,
        1 + 0.36 * ring,
        0,
        (-Math.PI / 18) * ring * Math.sin(pulse * 12)
      );
      put(it.label, it.x, 1, 0, 0);
      if (it.value) put(it.value, it.x, 1, 0, 0);
      it.letters.forEach(function (g, j) {
        var t = pulse - 0.1 - j * 0.032,
          wave = swell(t / 0.42);
        put(g, g.x + g.a / 2, 1 + 0.26 * wave, 9 * wave, 0, part(t, 0, 0.28));
      });
    });
    b.draw();
  };

  // ---------------------------------------------------------------- dock
  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  // Draws an image over a box: "cover" fills it, "contain" shows all of it.
  function fitImage(c, img, x, y, w, h, contain) {
    var iw = img.naturalWidth || img.width,
      ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;
    var z = contain ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih);
    if (contain)
      c.drawImage(
        img,
        x + (w - iw * z) / 2,
        y + (h - ih * z) / 2,
        iw * z,
        ih * z
      );
    else
      c.drawImage(
        img,
        (iw - w / z) / 2,
        (ih - h / z) / 2,
        w / z,
        h / z,
        x,
        y,
        w,
        h
      );
  }
  // The app tiles, with rounded corners already cut, in both sizes.
  function Dock(art, place) {
    var b = new Sheet();
    function tiles(w, h) {
      return art.map(function (it) {
        return b.add(0, 0, w, h, function (c) {
          roundRect(c, 0, 0, w, h, w * 0.06);
          c.clip();
          c.fillStyle = '#212121';
          c.fillRect(0, 0, w, h);
          if (it.image) fitImage(c, it.image, 0, 0, w, h);
          else {
            c.font = '500 ' + w / 10 + "px 'Amadi Sans', sans-serif";
            c.fillStyle = '#fff';
            c.textAlign = 'center';
            c.fillText(it.label, w / 2, h / 2 + w / 28);
          }
        });
      });
    }
    this.place = place;
    this.small = tiles(300 * place.dock, 169 * place.dock);
    this.big = tiles(368 * place.dock, 207 * place.dock);
    this.image = b.bake().image;
  }
  // Where the tiles are when tile i is weights[i] selected (0 to 1) and pick grown.
  function dockLayout(weights, pick, place) {
    var z = place.dock,
      width = 30 * (weights.length - 1),
      out = [];
    weights.forEach(function (w) {
      width += 300 + (68 + 22) * w * pick;
    });
    var x = place.centre - (width * z) / 2;
    weights.forEach(function (v, i) {
      var f = v * pick;
      if (i > 0) x += 11 * f * z;
      var w = (300 + 68 * f) * z,
        h = (169 + 38 * f) * z;
      out.push([x, place.dockTop + (207 * z - h) / 2, w, h]);
      x += w + (30 + 11 * f) * z;
    });
    return out;
  }
  Dock.prototype.paint = function (ctx, s, weights, glide) {
    if (s <= 1.02) return;
    // All apps arrive the same size with equal gaps; then the selected one grows and
    // pushes the others along.
    var pick = grow((s - 2.05) / 0.28),
      size = this.place.dock,
      b = new Batch(ctx, this.image),
      self = this;
    var rects = dockLayout(weights, pick, this.place);
    if (glide) {
      var before = dockLayout(weights, pick, glide.from);
      rects = rects.map(function (r, i) {
        var p = glideTile(glide, i, rects.length);
        return r.map(function (v, k) {
          return mix(before[i][k], v, p);
        });
      });
    }
    rects.forEach(function (r, i) {
      var u = s - 1.02 - i * 0.05;
      if (u <= 0) return;
      var left = 1 - spring(u, 6.8, 4.6),
        w = r[2],
        cx = r[0] - 420 * left + w / 2,
        cy = r[1] + r[3] / 2,
        f = clamp(weights[i] * pick);
      if (f > 0) {
        // The outline comes out from behind the tile.
        var z = ((0.9 + 0.1 * f) * w) / 368;
        ctx.strokeStyle = 'rgba(255,255,255,' + f + ')';
        ctx.lineWidth = 5 * z;
        roundRect(
          ctx,
          cx - (385 * z) / 2,
          cy - (224 * z) / 2,
          385 * z,
          224 * z,
          29.5 * z
        );
        ctx.stroke();
      }
      var small = Math.abs(w - 300 * size) < 0.01,
        p = (small ? self.small : self.big)[i],
        full = small ? 300 * size : 368 * size,
        scale = w / full,
        high = (small ? 169 : 207) * size;
      b.add(
        b.faces,
        p,
        cx - full / 2,
        cy - high / 2,
        full / 2,
        high / 2,
        scale,
        -7 * DEG * left,
        part(u, 0, 0.22)
      );
    });
    b.draw();
  };

  // Fine lines of wind and a few grains of sand.
  function streaks(ctx, s) {
    if (s <= 0 || s >= 1.65) return;
    for (var i = 0; i < 15; i++) {
      var p = part(s, scatter(i + 2) * 0.62, 0.95);
      if (p <= 0 || p >= 1) continue;
      var top = 90 + i * 66 + scatter(i) * 40,
        head = -300 + smooth(p) * 2700,
        length = 380 + scatter(i + 5) * 420,
        bright = Math.sin(p * Math.PI);
      var y = function (x) {
        return (
          top +
          26 * Math.sin(x * 0.0032 + i * 1.7) +
          12 * Math.sin(x * 0.0071 + i)
        );
      };
      var ink = ctx.createLinearGradient(head - length, 0, head, 0);
      [0, 0.25, 0.5, 0.75, 1].forEach(function (at) {
        ink.addColorStop(
          at,
          'rgba(255,255,255,' +
            (0.42 * Math.sin(at * Math.PI) * bright).toFixed(3) +
            ')'
        );
      });
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.3 + scatter(i + 8) * 0.7;
      ctx.beginPath();
      for (var j = 0; j <= 14; j++)
        ctx.lineTo(head - (length * j) / 14, y(head - (length * j) / 14));
      ctx.stroke();
      if (i % 2) {
        ctx.fillStyle = 'rgba(246,226,176,' + (0.8 * bright).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(
          head + 30,
          y(head + 30) - 14,
          2.4 + scatter(i) * 1.6,
          0,
          2 * Math.PI
        );
        ctx.fill();
      }
    }
  }

  // ---------------------------------------------------------------- the whole scene
  // One canvas for everything but the photo and the promo. The caller sets the words and
  // calls draw() while something moves.
  function Scene(element) {
    this.canvas = element;
    this.ctx = element.getContext('2d');
    this.place = NORMAL;
    this.greeting = this.clock = this.info = this.dock = this.net = null;
    this.glide = null; // { from, to, t }
  }
  // Seconds from the button press until nothing moves any more.
  Scene.prototype.length = function () {
    return PULSE_AT + (this.info ? this.info.pulse : 2.5);
  };
  // s: seconds since the welcome was dismissed (0: still there). netAlpha: how much of the
  // network symbol shows.
  Scene.prototype.draw = function (s, weights, enter, netAlpha) {
    var ctx = this.ctx,
      g = this.glide;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, W, H);
    streaks(ctx, s);
    if (this.clock) this.clock.paint(ctx, s, g);
    if (this.greeting) this.greeting.paint(ctx, s, enter, g);
    if (this.info) this.info.paint(ctx, s, g);
    if (this.net) {
      // Out of the promo's way: it fades out on one side and in on the other.
      var self = this,
        beside = this.place === BESIDE,
        q = g ? clamp(g.t / GLIDE) : 1;
      var show = function (left, alpha) {
        if (alpha <= 0) return;
        ctx.globalAlpha = alpha;
        ctx.drawImage(self.net, (left ? 80 : W - 136) - 20, 42);
        ctx.globalAlpha = 1;
      };
      show(
        beside,
        (netAlpha === undefined ? 1 : netAlpha) * (g ? part(q, 0.2, 0.15) : 1)
      );
      if (g) show(!beside, 1 - part(q, 0, 0.15));
    }
    if (this.dock) this.dock.paint(ctx, s, weights, g);
  };

  // ---------------------------------------------------------------- palm opening
  // The still palm gets a star, grows into its outline and fades while the welcome opens
  // behind it. Timed to its sound (amadi/start_up.mp3).
  var PALM_STEPS = 'MCCCCCCCCCCLCCCCCCCCCCCCCCCCCCCCCCLCCCCCCCCCCCCCCCCCCCCCZ';
  // prettier-ignore
  var PALM = [78.75, 67.266, 75.485, 67.199, 75.395, 69.102, 72.637, 69.21, 71.472, 69.21, 70.96, 68.884, 70.251, 68.433, 64.539, 64.553, 62.268, 71.387, 58.035, 68.434, 56.561, 66.959, 52.067, 66.958, 50.587, 68.434, 49.941, 68.845, 49.453, 69.149, 48.491, 69.2, 47.736, 68.656, 46.983, 68.072, 46.239, 67.438, 49.574, 64.432, 58.929, 54.637, 59.015, 39.287, 63.866, 42.502, 64.416, 47.214, 64.44, 47.45, 64.486, 47.956, 64.835, 48.384, 65.32, 48.532, 65.805, 48.679, 66.333, 48.519, 66.654, 48.125, 68.54, 45.807, 70.176, 47.629, 71.078, 51.443, 71.308, 52.956, 71.391, 53.504, 71.826, 53.933, 72.376, 54.007, 72.433, 54.015, 72.489, 54.018, 72.544, 54.018, 73.031, 54.018, 73.482, 53.733, 73.685, 53.279, 77.166, 45.496, 75.185, 38.038, 68.64, 34.279, 66.155, 32.852, 63.44, 32.764, 61.094, 33.148, 68.577, 27.205, 75.839, 29.176, 76.185, 29.274, 76.718, 29.431, 77.291, 29.216, 77.591, 28.748, 77.891, 28.28, 77.844, 27.67, 77.479, 27.251, 72.373, 21.416, 65.452, 20.218, 59.851, 24.202, 58.022, 25.503, 56.948, 27.32, 56.314, 29.129, 55.703, 27.186, 54.606, 25.187, 52.637, 23.787, 47.034, 19.803, 40.115, 21.001, 35.009, 26.836, 34.644, 27.253, 34.599, 27.861, 34.897, 28.329, 35.195, 28.797, 35.766, 29.016, 36.299, 28.86, 36.617, 28.769, 42.623, 27.137, 49.323, 31.274, 47.651, 30.889, 45.824, 30.813, 43.956, 31.372, 36.725, 33.539, 33.096, 40.349, 34.71, 48.721, 34.815, 49.265, 35.267, 49.676, 35.819, 49.728, 35.859, 49.731, 35.899, 49.733, 35.938, 49.733, 36.445, 49.733, 36.907, 49.425, 37.098, 48.948, 37.667, 47.527, 39.415, 44.02, 41.423, 42.618, 42.731, 45.305, 42.952, 45.76, 43.418, 46.025, 43.932, 46.003, 44.437, 45.972, 44.875, 45.637, 45.039, 45.158, 45.117, 44.93, 46.732, 40.456, 52.205, 38.435, 51.754, 53.875, 39.345, 60.057, 36.27, 60.761, 36.218, 60.773, 36.18, 60.806, 36.131, 60.824, 27.657, 58.85, 20.486, 65.442, 20.393, 65.53, 19.891, 66.003, 19.868, 66.792, 20.339, 67.295, 20.812, 67.797, 21.602, 67.823, 22.105, 67.351, 22.535, 66.95, 32.73, 57.625, 42.431, 67.324, 53.367, 78.261, 66.83, 78.536, 67.397, 78.542, 67.402, 78.542, 67.407, 78.542, 67.412, 78.542, 68.095, 78.542, 68.652, 77.992, 68.661, 77.308, 68.67, 76.618, 68.117, 76.052, 67.428, 76.042, 67.327, 76.041, 59.47, 75.862, 51.184, 70.964, 52.072, 70.441, 52.78, 69.826, 54.312, 69.766, 57.062, 69.876, 57.157, 71.778, 60.415, 71.71, 63.676, 71.778, 63.771, 69.875, 66.524, 69.766, 69.281, 69.875, 69.373, 71.777, 72.637, 71.711, 74.529, 71.711, 75.547, 71.064, 76.365, 70.544, 77.202, 69.485, 79.918, 70.366, 80, 68.517, 80, 67.825, 79.44, 67.266, 78.75, 67.266];
  var LOGO = 384,
    GROWN = 1.74,
    PEAK = 0.9,
    UP = 0.31,
    DOWN = 0.4,
    END = 2.1;
  function erf(v) {
    var t = 1 / (1 + 0.3275911 * Math.abs(v));
    var y =
      1 -
      ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
        t +
        0.254829592) *
        t *
        Math.exp(-v * v);
    return v < 0 ? -y : y;
  }
  function bell(t) {
    return t < PEAK
      ? UP * (1 + erf((t - PEAK) / (UP * Math.SQRT2)))
      : UP + DOWN * erf((t - PEAK) / (DOWN * Math.SQRT2));
  }
  function ease(from, to, v) {
    var p = clamp((v - from) / (to - from));
    return p * p * (3 - 2 * p);
  }
  // 0 to 1: how far the palm has grown and faded.
  function grown(t) {
    return t <= 0
      ? 0
      : t >= END
        ? 1
        : (bell(t) - bell(0)) / (bell(END) - bell(0));
  }
  var INTRO = {
    length: 2.9,
    // Size of the photo behind it.
    photo: function (t) {
      return mix(1.06, 1, grown(t));
    },
    // A line of the welcome comes in, turn seconds after the first.
    text: function (t, turn) {
      return ease(1.72 + turn, 2.32 + turn, t);
    },
    late: function (t) {
      return ease(1.72, 2.9, t);
    }
  };
  function palmPath(c) {
    var unit = LOGO / 368,
      i = 0;
    function x() {
      return (PALM[i++] * 5.90170646 - 39.0870935 - 256) * unit;
    }
    function y() {
      return (PALM[i++] * 5.88533803 - 38.266313 - 257.5) * unit;
    }
    c.beginPath();
    PALM_STEPS.split('').forEach(function (step) {
      if (step === 'M') c.moveTo(x(), y());
      else if (step === 'L') c.lineTo(x(), y());
      else if (step === 'C') c.bezierCurveTo(x(), y(), x(), y(), x(), y());
      else c.closePath();
    });
  }
  function Intro(element) {
    this.canvas = element;
    this.ctx = element.getContext('2d');
    var half = (this.half = (LOGO / 2) * GROWN + 30);
    function sheet(w, h, draw) {
      var out = canvas(w, h),
        c = out.getContext('2d');
      c.translate(w / 2, h / 2);
      draw(c);
      return out;
    }
    function palm(draw) {
      return sheet(half * 2, half * 2, function (c) {
        c.scale(GROWN, GROWN);
        c.lineJoin = 'round';
        palmPath(c);
        draw(c);
      });
    }
    this.fill = palm(function (c) {
      c.fillStyle = YELLOW;
      c.fill();
    });
    this.line = palm(function (c) {
      c.clip();
      c.lineWidth = 6.4 / GROWN;
      c.strokeStyle = '#FFCC44';
      c.stroke();
    });
    this.glow = palm(function (c) {
      [
        [26, 0.08],
        [17, 0.128],
        [10, 0.208],
        [6, 0.32]
      ].forEach(function (v) {
        c.lineWidth = v[0] / GROWN;
        c.strokeStyle = 'rgba(255,170,20,' + v[1] + ')';
        c.stroke();
      });
    });
    this.halo = sheet(190, 190, function (c) {
      var ink = c.createRadialGradient(0, 0, 0, 0, 0, 95);
      for (var i = 0; i <= 10; i++)
        ink.addColorStop(
          i / 10,
          'rgba(95,150,255,' +
            (0.7 * Math.exp(-i * 0.45) * (1 - i / 10)).toFixed(4) +
            ')'
        );
      c.fillStyle = ink;
      c.fillRect(-95, -95, 190, 190);
    });
    this.ray = sheet(360, 8, function (c) {
      c.globalCompositeOperation = 'lighter';
      [
        [6, 0.35],
        [3, 0.8]
      ].forEach(function (v) {
        var ink = c.createLinearGradient(-180, 0, 180, 0);
        for (var i = 0; i <= 20; i++) {
          var d = Math.abs(i / 10 - 1);
          ink.addColorStop(
            i / 20,
            'rgba(170,205,255,' +
              (0.8 * Math.exp(-d * 3.6) * (1 - d) * v[1]).toFixed(4) +
              ')'
          );
        }
        c.fillStyle = ink;
        c.fillRect(-180, -v[0] / 2, 360, v[0]);
      });
    });
    this.core = sheet(44, 44, function (c) {
      var ink = c.createRadialGradient(0, 0, 0, 0, 0, 22);
      ink.addColorStop(0, '#fff');
      ink.addColorStop(0.35, 'rgba(255,255,255,.95)');
      ink.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = ink;
      c.fillRect(-22, -22, 44, 44);
    });
  }
  Intro.prototype.draw = function (t) {
    var c = this.ctx,
      i;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, W, H);
    // The black opens from the palm outwards.
    var open = grown(t - 0.14),
      edge = mix(-620, 1160, open);
    if (t <= 0 || open <= 0) {
      c.fillStyle = '#000';
      c.fillRect(0, 0, W, H);
    } else if (edge < 1150) {
      var reach = edge + 620,
        ink = c.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, reach);
      for (i = 0; i <= 16; i++)
        ink.addColorStop(
          i / 16,
          'rgba(0,0,0,' + ease(edge, reach, (reach * i) / 16).toFixed(4) + ')'
        );
      c.fillStyle = ink;
      c.fillRect(0, 0, W, H);
    }
    // The outline fades more slowly than the palm it comes out of.
    var p = grown(t),
      scale = 1 + (GROWN - 1) * p,
      left = 1 - Math.pow(p, 2.4),
      size = (2 * this.half * scale) / GROWN;
    function put(img, x, y, w, h, alpha) {
      if (alpha <= 0) return;
      c.globalAlpha = Math.min(1, alpha);
      c.drawImage(img, x - w / 2, y - h / 2, w, h);
    }
    if (left > 0.002) {
      put(this.fill, W / 2, H / 2, size, size, 1 - p);
      put(this.glow, W / 2, H / 2, size, size, left * ease(0, 0.7, p));
      put(this.line, W / 2, H / 2, size, size, left - (1 - p));
    }
    var star =
      t <= 0
        ? 0
        : ease(0, PEAK * 0.95, t) * (1 - ease(PEAK + 0.16, PEAK + 0.85, t));
    if (star > 0) {
      var w = LOGO * scale,
        r = (1 + 0.5 * star) * (0.75 + 0.33 * scale) * 1.5;
      c.save();
      c.globalCompositeOperation = 'lighter';
      c.translate(W / 2 + (0.318 - 0.5) * w, H / 2 + (0.07 - 0.5) * w);
      put(this.halo, 0, 0, 190 * r, 190 * r, star);
      c.rotate(Math.PI * (0.25 * clamp(t / END) + 0.75 * p));
      put(this.ray, 0, 0, 34 * r * 3.6, 8, star);
      c.rotate(Math.PI / 2);
      put(this.ray, 0, 0, 52 * r * 3.6, 8, star);
      put(this.core, 0, 0, 22 * r, 22 * r, star);
      c.restore();
    }
  };

  // ---------------------------------------------------------------- promo shutters
  // Twelve slats that turn one after another, with the promo painted on them. Angles in
  // degrees: 0 shows the promo there now, 180 the one that comes, 90 is a slat's edge.
  var SLATS = 12,
    BOX_W = 540,
    BOX_H = 960,
    MARGIN = 14; // room on the canvas for slats that lean towards you
  var SHUTTER = { open: 1.65, turn: 1.75, close: 1.25 };
  function slatAngle(move, slat, s) {
    var t = s - slat * 0.055;
    if (move === 'open') return t <= 0 ? null : 90 + 90 * spring(t, 5.6, 4.6);
    if (move === 'turn') return 180 * spring(t, 4.6, 4.7);
    return t >= 0.55 ? null : 90 * smooth(clamp(t / 0.55));
  }
  function drawShutters(c, move, s, front, back) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, BOX_W + 2 * MARGIN, BOX_H + 2 * MARGIN);
    c.translate(MARGIN, MARGIN);
    var h = BOX_H / SLATS;
    for (var i = 0; i < SLATS; i++) {
      var angle = slatAngle(move, i, s);
      if (angle === null) continue;
      var a = (angle * Math.PI) / 180,
        cos = Math.cos(a),
        picture = cos > 0 ? front : back;
      if (!picture) continue;
      var tilt = Math.sin(a),
        d = Math.abs(tilt),
        w = BOX_W * (1 + 0.035 * d),
        high = h * Math.abs(cos),
        x = (BOX_W - w) / 2,
        y = h * (i + 0.5) - high / 2;
      // Reaches a hair under its neighbour, so no line shows between slats at rest.
      if (high > 0.05)
        c.drawImage(picture, 0, h * i, BOX_W, h, x, y, w, high + 0.4);
      if (d < 0.02) continue;
      // Light and wood, clear of the round corners.
      var inset = i === 0 || i === SLATS - 1 ? 14 : 0,
        ink = c.createLinearGradient(0, y, 0, y + Math.max(high, 0.1));
      ink.addColorStop(0, 'rgba(255,226,160,' + (0.55 * d).toFixed(3) + ')');
      ink.addColorStop(0.25, 'rgba(20,10,0,' + (0.25 * d).toFixed(3) + ')');
      ink.addColorStop(1, 'rgba(0,0,0,' + (0.72 * d).toFixed(3) + ')');
      c.fillStyle = ink;
      c.fillRect(x + inset, y, w - 2 * inset, high);
      c.fillStyle = 'rgba(196,150,92,' + Math.min(1, d * 1.4).toFixed(3) + ')';
      c.fillRect(
        x + inset,
        (tilt > 0 ? y + high : y) - 3 * d,
        w - 2 * inset,
        6 * d
      );
    }
  }
  // Splits text into lines of at most max pixels; the last one ends in "...".
  function wrapText(text, st, max, lines) {
    var out = [],
      line = '';
    if (!text) return out;
    text.split(/\s+/).forEach(function (word) {
      var next = line ? line + ' ' + word : word;
      if (line && widthOf(next, st) > max) {
        out.push(line);
        line = word;
      } else line = next;
    });
    out.push(line);
    var cut = out.length > lines;
    out = out.slice(0, lines);
    return out.map(function (l, i) {
      var more = cut && i === lines - 1;
      if (!more && widthOf(l, st) <= max) return l;
      while (l && widthOf(l + '\u2026', st) > max) l = l.slice(0, -1);
      return l.replace(/\s+$/, '') + '\u2026';
    });
  }
  function fillsBox(img) {
    var iw = img.naturalWidth || img.videoWidth || img.width,
      ih = img.naturalHeight || img.videoHeight || img.height;
    return Math.abs(((iw / ih) * BOX_H) / BOX_W - 1) < 0.15;
  }
  // The whole promo as one finished picture; without a picture, only what goes over it.
  function promoCard(promo, still) {
    var out = canvas(BOX_W, BOX_H),
      c = out.getContext('2d');
    c.save();
    roundRect(c, 0, 0, BOX_W, BOX_H, 30);
    c.clip();
    if (still) {
      c.fillStyle = '#000';
      c.fillRect(0, 0, BOX_W, BOX_H);
      var fill = fillsBox(still);
      if (!fill) {
        // So small that enlarging it makes a soft blur, at no cost for the TV.
        var tiny = canvas(24, 43);
        fitImage(tiny.getContext('2d'), still, 0, 0, 24, 43);
        c.drawImage(tiny, 0, 0, BOX_W, BOX_H);
        c.fillStyle = 'rgba(0,0,0,.45)';
        c.fillRect(0, 0, BOX_W, BOX_H);
      }
      fitImage(c, still, 0, 0, BOX_W, BOX_H, !fill);
    }
    var big = style(SERIF, 60),
      small = style(SANS, 32, 500, false, YELLOW),
      title = wrapText(promo.title, big, BOX_W - 80, 3),
      line = wrapText(promo.line, small, BOX_W - 80, 2);
    if (title.length || line.length) {
      var high =
          title.length * 66 +
          (title.length && line.length ? 12 : 0) +
          line.length * 41.6,
        top = BOX_H - high - 230,
        ink = c.createLinearGradient(0, BOX_H, 0, top);
      ink.addColorStop(0, 'rgba(0,0,0,.85)');
      ink.addColorStop(0.5, 'rgba(0,0,0,.5)');
      ink.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = ink;
      c.fillRect(0, top, BOX_W, BOX_H - top);
      c.font = big.font;
      c.fillStyle = '#fff';
      title.forEach(function (l, i) {
        c.fillText(l, 40, baseline(big, top + 190 + i * 66, 66));
      });
      c.font = small.font;
      c.fillStyle = YELLOW;
      line.forEach(function (l, i) {
        c.fillText(
          l,
          40,
          baseline(small, top + 190 + high - (line.length - i) * 41.6, 41.6)
        );
      });
    }
    c.restore();
    c.strokeStyle = 'rgba(243,217,164,.4)';
    c.lineWidth = 2;
    roundRect(c, 1, 1, BOX_W - 2, BOX_H - 2, 29);
    c.stroke();
    return out;
  }

  // ---------------------------------------------------------------- message cards
  // The small moving picture on the cards: the same beach at another time of day.
  // "sun": it goes down into the sea. "lamps": dinner by the sea. "moon": it comes up.
  var SINK = bez(0.35, 0, 0.5, 1),
    RISE = bez(0.2, 0.6, 0.3, 1),
    EASE_OUT = bez(0.16, 1, 0.3, 1),
    EASE_IN = bez(0.6, 0, 0.85, 0.2);
  function wave(t, half, delay) {
    return 0.5 - 0.5 * Math.cos((Math.PI * (t + (delay || 0))) / half);
  }
  function down(c, y0, y1, colors) {
    var ink = c.createLinearGradient(0, y0, 0, y1);
    colors.forEach(function (v, i) {
      ink.addColorStop(i / (colors.length - 1), v);
    });
    return ink;
  }
  var SKY = {
    sun: ['#33305F', '#93497A', '#EE7550', '#FFC26B'],
    lamps: ['#14163A', '#3C2A5C', '#9C4A5C', '#E88A58'],
    moon: ['#080C24', '#16204C', '#33427E']
  };
  var SEA = {
    sun: ['#8D4260', '#2A2450'],
    lamps: ['#5A3358', '#1B1A3C'],
    moon: ['#1F2B5C', '#0A0F2A']
  };
  function disc(c, x, y, r) {
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fill();
  }
  function drawBeach(c, kind, w, h, t, length) {
    var k = Math.max(w, h) / 100,
      bright =
        kind === 'sun' ? '#FFD277' : kind === 'lamps' ? '#FFB865' : '#E9DFC0',
      warm = kind === 'moon' ? '205,214,255' : '255,207,122';
    function glow(x, y, r, alpha) {
      var ink = c.createRadialGradient(x, y, 0, x, y, r);
      ink.addColorStop(0, 'rgba(' + warm + ',.8)');
      ink.addColorStop(0.4, 'rgba(' + warm + ',.25)');
      ink.addColorStop(1, 'rgba(' + warm + ',0)');
      c.globalAlpha = alpha;
      c.fillStyle = ink;
      disc(c, x, y, r);
      c.globalAlpha = 1;
    }
    c.save();
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    c.translate((w - 100 * k) / 2, (h - 100 * k) / 2);
    c.scale(k, k);
    c.fillStyle = down(c, 0, 70, SKY[kind]);
    c.fillRect(0, 0, 100, 70.5);
    var y;
    if (kind === 'sun') {
      var f = SINK(Math.min(1, t / Math.max(1, length - 0.6)));
      c.globalAlpha = 0.85 * f;
      c.fillStyle = down(c, 0, 70, [
        '#171A3E',
        '#5A2F63',
        '#C14F52',
        '#F08A55'
      ]);
      c.fillRect(0, 0, 100, 70.5);
      c.globalAlpha = 1;
      y = 26 + 45 * f;
      glow(50, y, 44, 1);
      c.fillStyle = down(c, y - 17, y + 17, ['#FFF3C4', '#FFC225', '#FF9D3C']);
      disc(c, 50, y, 17);
    } else if (kind === 'moon') {
      c.fillStyle = '#fff';
      [
        [22, 14],
        [74, 12],
        [84, 34],
        [18, 42],
        [66, 52],
        [34, 26]
      ].forEach(function (s, i) {
        c.globalAlpha = 0.45 + 0.55 * wave(t, 1.8, i * 0.7);
        disc(c, s[0], s[1], 1);
      });
      c.globalAlpha = 1;
      y = 38 + 22 * (1 - RISE(Math.min(1, t / Math.max(1, length * 0.7))));
      glow(50, y, 36, 1);
      // Crescent: the round moon without the circle that covers it at the top right.
      c.fillStyle = '#FBEEC6';
      var dx = 9.5,
        dy = -7,
        far = Math.sqrt(dx * dx + dy * dy),
        mid = (17 * 17 - 14.5 * 14.5 + far * far) / (2 * far),
        up = Math.atan2(dy, dx),
        a = Math.acos(mid / 17),
        b = Math.acos((far - mid) / 14.5);
      c.beginPath();
      c.arc(50, y, 17, up + a, up - a + 2 * Math.PI);
      c.arc(50 + dx, y + dy, 14.5, up + Math.PI + b, up + Math.PI - b, true);
      c.closePath();
      c.fill();
    }
    c.fillStyle = down(c, 70, 100, SEA[kind]);
    c.fillRect(0, 70, 100, 30);
    c.fillStyle = bright;
    c.globalAlpha = 0.6;
    c.fillRect(0, 70, 100, 0.7);
    [
      [76, 46],
      [82, 34],
      [88, 24],
      [94, 14]
    ].forEach(function (g, i) {
      var v = wave(t, 2.6, i * 0.9),
        wide = g[1] * (0.65 + 0.35 * v);
      c.globalAlpha = 0.5 + 0.45 * v;
      roundRect(c, 47 + 6 * v - wide / 2, g[0], wide, 2, 1);
      c.fill();
    });
    c.globalAlpha = 1;
    if (kind === 'lamps') {
      var dark = '#120F22';
      c.fillStyle = c.strokeStyle = dark;
      c.fillRect(0, 88, 100, 12);
      c.beginPath();
      c.moveTo(27, 60);
      c.quadraticCurveTo(50, 33, 73, 60);
      c.quadraticCurveTo(61, 57, 50, 60);
      c.quadraticCurveTo(39, 57, 27, 60);
      c.fill();
      c.lineCap = 'round';
      c.lineWidth = 2;
      [
        [50, 40, 50, 90],
        [37, 78, 63, 78],
        [40, 78, 40, 90],
        [60, 78, 60, 90]
      ].forEach(function (l) {
        c.beginPath();
        c.moveTo(l[0], l[1]);
        c.lineTo(l[2], l[3]);
        c.stroke();
      });
      glow(56, 74, 13, 0.45 + 0.55 * wave(t, 2.4));
      c.fillStyle = '#FFE9A8';
      c.beginPath();
      c.moveTo(56, 70);
      c.quadraticCurveTo(58.5, 73.5, 56, 76);
      c.quadraticCurveTo(53.5, 73.5, 56, 70);
      c.fill();
      // The string of lamps, moving a little in the wind.
      c.translate(50, 0);
      c.rotate((-1.2 + 2.4 * wave(t, 4)) * DEG);
      c.translate(-50, 0);
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(-4, 12);
      c.quadraticCurveTo(30, 36, 54, 15);
      c.quadraticCurveTo(78, 34, 104, 14);
      c.stroke();
      [
        [6, 20],
        [22, 27],
        [38, 26],
        [54, 19],
        [70, 23.5],
        [86, 27]
      ].forEach(function (s, i) {
        var v = 0.45 + 0.55 * wave(t, 2.4, i * 0.8);
        glow(s[0], s[1], 9, v);
        c.globalAlpha = v;
        c.fillStyle = '#FFE9A8';
        disc(c, s[0], s[1], 2.6);
        c.globalAlpha = 1;
      });
    }
    c.restore();
  }
  // A message card. o: kind, tall, big (as large as the promo), title, lines (words
  // between stars are yellow), seconds (how long it is on screen, in all).
  var PAD = 48; // room for the shadow and the slide
  function Card(o) {
    var big = o.big,
      tall = o.tall,
      self = this;
    this.o = o;
    this.title = style(SERIF, big ? 60 : tall ? 46 : 36);
    this.titleStep = big ? 68 : tall ? 54 : 42;
    var size = big ? 34 : tall ? 28 : 26;
    this.line = style(SANS, size, 400, false, 'rgba(255,255,255,.85)');
    this.mark = style(SANS, size, 500, false, YELLOW);
    this.lineStep = big ? 46 : tall ? 38 : 35;
    var gap = big ? 18 : tall ? 12 : 10;
    this.w = tall ? (big ? 540 : 400) : 500;
    this.artW = tall ? this.w : 150;
    this.textX = tall ? (big ? 44 : 32) : 180;
    this.rows = halves(
      o.title,
      this.title,
      tall ? this.w - 2 * this.textX : this.w - this.textX - 24
    );
    var words = this.rows.length * this.titleStep + gap;
    if (tall) {
      this.artH = big ? 640 : 360;
      this.titleY = this.artH + (big ? 42 : 28);
      this.linesY = this.titleY + words;
      this.h = big ? 960 : this.linesY + o.lines.length * this.lineStep + 34;
    } else {
      this.h = this.artH = 200;
      this.titleY = (this.h - words - o.lines.length * this.lineStep) / 2;
      this.linesY = this.titleY + words;
    }
    this.canvas = canvas(this.w + 2 * PAD, this.h + 2 * PAD);
    this.ctx = this.canvas.getContext('2d');
    // What stands still under the picture: the soft shadow and the panel.
    this.under = canvas(this.canvas.width, this.canvas.height);
    var c = this.under.getContext('2d');
    c.translate(PAD, PAD);
    c.fillStyle = 'rgba(0,0,0,.15)';
    roundRect(c, 0, 8, self.w, self.h, 30);
    c.fill();
    c.lineWidth = 6;
    for (var i = 0; i < 6; i++) {
      var d = 3 + i * 6;
      c.strokeStyle = 'rgba(0,0,0,' + (38 - i * 6) / 255 + ')';
      roundRect(c, -d, 8 - d, self.w + 2 * d, self.h + 2 * d, 30 + d);
      c.stroke();
    }
    c.fillStyle = '#121718';
    roundRect(c, 0, 0, self.w, self.h, 30);
    c.fill();
  }
  // One line, or two of about the same length.
  function halves(text, st, max) {
    if (widthOf(text, st) <= max) return [text];
    var best = null,
      least = Infinity;
    for (var i = text.indexOf(' '); i > 0; i = text.indexOf(' ', i + 1)) {
      var longest = Math.max(
        widthOf(text.slice(0, i), st),
        widthOf(text.slice(i + 1), st)
      );
      if (longest < least) {
        least = longest;
        best = [text.slice(0, i), text.slice(i + 1)];
      }
    }
    return best || [text];
  }
  Card.prototype.paint = function (t) {
    var c = this.ctx,
      self = this;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.drawImage(this.under, 0, 0);
    c.translate(PAD, PAD);
    c.save();
    roundRect(c, 0, 0, this.w, this.h, 30);
    c.clip();
    drawBeach(c, this.o.kind, this.artW, this.artH, t, this.o.seconds);
    c.restore();
    c.lineWidth = 2;
    roundRect(c, 0, 0, this.w, this.h, 30);
    c.strokeStyle = '#121718'; // hides the clip's hard edge
    c.stroke();
    c.strokeStyle = 'rgba(243,217,164,.4)';
    c.stroke();
    function text(line, top, step, st) {
      var x = self.textX,
        y = baseline(st, top, step);
      line.split('*').forEach(function (bit, i) {
        var s = i % 2 ? self.mark : st;
        c.font = s.font;
        c.fillStyle = s.color;
        c.fillText(bit, x, y);
        x += widthOf(bit, s);
      });
    }
    var a = EASE_OUT(clamp((t - 0.45) / 1.05));
    c.globalAlpha = a;
    this.rows.forEach(function (l, i) {
      text(
        l,
        self.titleY + i * self.titleStep + 18 * (1 - a),
        self.titleStep,
        self.title
      );
    });
    a = EASE_OUT(clamp((t - 0.75) / 1.05));
    c.globalAlpha = a;
    this.o.lines.forEach(function (l, i) {
      text(
        l,
        self.linesY + i * self.lineStep + 18 * (1 - a),
        self.lineStep,
        self.line
      );
    });
    c.globalAlpha = 1;
  };
  // How the card as a whole stands at t: opacity, downwards shift and size.
  Card.prototype.stand = function (t) {
    var into = EASE_OUT(clamp(t / 1.05)),
      out = EASE_IN(clamp((t - this.o.seconds + 0.6) / 0.6));
    return {
      alpha: into * (1 - out),
      y: 44 * (1 - into) + 36 * out,
      z: 0.96 + 0.04 * into - 0.02 * out
    };
  };

  root.AmadiScene = {
    NORMAL: NORMAL,
    BESIDE: BESIDE,
    GLIDE: GLIDE,
    INTRO: INTRO,
    SHUTTER: SHUTTER,
    MARGIN: MARGIN,
    CARD_PAD: PAD,
    Scene: Scene,
    Greeting: Greeting,
    Clock: Clock,
    Info: Info,
    Dock: Dock,
    Intro: Intro,
    Card: Card,
    networkIcon: networkIcon,
    dockLayout: dockLayout,
    drawShutters: drawShutters,
    drawBeach: drawBeach,
    promoCard: promoCard,
    fillsBox: fillsBox,
    canvas: canvas,
    part: part,
    // How a tile grows when it is selected.
    select: bez(0.3, 1.35, 0.5, 1)
  };
})(window);
