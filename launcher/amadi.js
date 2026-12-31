/* Amadi Beach Front Resort home screen for Clean Your TV (webOS).
 * Drawn over the Clean Your TV launcher: the palm opening and the welcome ("Dear <name>,"),
 * then (any button) the home screen: clock, greeting, the guest's Wi-Fi password, the phone
 * numbers and five apps, with promos from the staff portal on the right.
 * What it looks like and how it moves is in amadi-scene.js; what a web page can't do itself
 * (volume, turning off, keeping promos) is in renewal-service/amadi.js.
 * Staff menu: press 580 or 2580. 0000 shows the welcome again.
 * Same behaviour and sheet as the Amadi Android launcher (bugbot7000/tvLauncher), build 134. */
(function (root) {
  'use strict';
  var doc = root.document,
    S = root.AmadiScene;
  // Shown in the staff menu. The number is that of the installer release (amadi-cli-N).
  var BUILD = '42 (same as Android 134)';

  // ---------------------------------------------------------------- settings
  var DEFAULTS = {
    room: '',
    guestUrl:
      'https://script.google.com/macros/s/AKfycbwDiQi-qombK52wT1SsEUHcg_MLTn3O0540AVdUyKMLUo3myMhYRhOAbVhTBQSs6dAlwg/exec?tv=1',
    checkout: '11:00',
    lat: '15.55',
    lon: '73.75',
    network: 'Amadi_Guest',
    desk: '99',
    restaurant: '77',
    startVolume: '5',
    quietLimit: '11',
    quietStart: '22:00',
    quietEnd: '07:00',
    dinner: '22:15',
    offMinutes: '120'
  };
  var KEY = 'amadi.settings';
  // Always read the saved copy: the TV can keep more than one copy of this page alive,
  // and a copy holding settings in memory would keep showing (and later re-save) an old
  // room number.
  function settingsNow() {
    var v = load(KEY, {});
    return v && typeof v === 'object' ? v : {};
  }
  function get(name) {
    var settings = settingsNow();
    return settings[name] !== undefined ? settings[name] : DEFAULTS[name];
  }
  function set(name, value) {
    var settings = settingsNow();
    settings[name] = value;
    save(KEY, settings);
  }
  function load(key, fallback) {
    try {
      var v = JSON.parse(root.localStorage.getItem(key));
      return v === null || v === undefined ? fallback : v;
    } catch (_) {
      return fallback;
    }
  }
  function save(key, value) {
    try {
      root.localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
  }

  var PORTAL = 'https://staff.amadi.in/api/tv/promo';
  var WALLPAPERS = [1, 2, 8, 3, 4, 5, 6, 7].map(function (n) {
    return 'amadi/wallpapers/Wall_' + n;
  });
  var WALL_INTERVAL = 60000;
  // Dock: these apps only, in this order. Matched by the app's name on the TV, then by
  // its usual webOS app ID.
  var DOCK = [
    {
      label: 'Netflix',
      icon: 'amadi/icons/netflix.png',
      names: ['netflix'],
      ids: ['netflix']
    },
    {
      label: 'YouTube',
      icon: 'amadi/icons/youtube.png',
      names: ['youtube'],
      ids: ['youtube.leanback.v4']
    },
    {
      label: 'Prime Video',
      icon: 'amadi/icons/primevideo.png',
      names: ['prime video', 'amazon prime'],
      ids: ['amazon']
    },
    {
      label: 'Apple TV',
      icon: 'amadi/icons/appletv.png',
      names: ['apple tv'],
      ids: ['com.apple.appletv']
    },
    {
      label: 'LG Channels',
      icon: 'amadi/icons/lgchannels.png',
      names: ['lg channels'],
      ids: ['com.webos.app.lgchannels']
    }
  ];
  var KEY_OK = 13,
    KEY_BACK = 461,
    KEY_ESC = 27;

  // ---------------------------------------------------------------- helpers
  function el(tag, cls, text) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function luna(uri, params, done) {
    try {
      var bridge = new root.PalmServiceBridge();
      bridge.onservicecallback = function (raw) {
        var r;
        try {
          r = JSON.parse(raw);
        } catch (_) {
          r = { returnValue: false };
        }
        if (done) done(r);
      };
      bridge.call(uri, JSON.stringify(params || {}));
      return bridge;
    } catch (e) {
      if (done) done({ returnValue: false, errorText: String(e) });
      return null;
    }
  }
  function fetchText(url, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.timeout = timeoutMs || 15000;
      xhr.onload = function () {
        if (xhr.status === 200) resolve(xhr.responseText);
        else reject(new Error('HTTP ' + xhr.status));
      };
      xhr.onerror = function () {
        reject(new Error('network'));
      };
      xhr.ontimeout = function () {
        reject(new Error('timeout'));
      };
      xhr.send();
    });
  }
  function titleCase(s) {
    return String(s || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map(function (w) {
        return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
      })
      .join(' ');
  }

  // CSV with quoted fields.
  function parseCsv(text) {
    var rows = [],
      row = [],
      field = '',
      q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      if (q) {
        if (c === '"') {
          if (text.charAt(i + 1) === '"') {
            field += '"';
            i++;
          } else q = false;
        } else field += c;
      } else if (c === '"') q = true;
      else if (c === ',') {
        row.push(field);
        field = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text.charAt(i + 1) === '\n') i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else field += c;
    }
    if (field !== '' || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows;
  }
  // dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy or yyyy-mm-dd.
  function parseDate(s) {
    s = String(s || '').trim();
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/.exec(s);
    if (m) {
      var y = +m[3];
      if (y < 100) y += 2000;
      return new Date(y, +m[2] - 1, +m[1]);
    }
    return null;
  }
  // Same rules as the Android launcher: a plain table (Room, Name[, Check-in, Check-out])
  // or the front office Rooms grid with repeated Room/Name blocks.
  function pickGuest(rows, room, now, checkout) {
    if (!rows.length) return '';
    var want = String(room).trim().toLowerCase();
    var header = rows[0].map(function (h) {
      return String(h).trim().toLowerCase();
    });
    var roomCols = [];
    header.forEach(function (h, i) {
      if (h === 'room' || h === 'room number' || h === 'room no')
        roomCols.push(i);
    });
    if (!roomCols.length) roomCols.push(0);
    var cIn = -1,
      cOut = -1;
    header.forEach(function (h, i) {
      if (cIn < 0 && (h.indexOf('check-in') >= 0 || h.indexOf('checkin') >= 0))
        cIn = i;
      if (
        cOut < 0 &&
        (h.indexOf('check-out') >= 0 || h.indexOf('checkout') >= 0)
      )
        cOut = i;
    });
    var parts = String(checkout || '11:00').split(':');
    var outH = parseInt(parts[0], 10) || 11,
      outM = parseInt(parts[1], 10) || 0;
    for (var r = 1; r < rows.length; r++) {
      var row = rows[r];
      var at = function (i) {
        return i >= 0 && i < row.length ? String(row[i]).trim() : '';
      };
      for (var k = 0; k < roomCols.length; k++) {
        var rc = roomCols[k];
        var v = at(rc).toLowerCase();
        if (/\.0$/.test(v)) v = v.slice(0, -2);
        if (v !== want) continue;
        var name = at(rc + 1);
        if (!name) continue;
        if (cIn >= 0 && cOut >= 0 && roomCols.length === 1) {
          var dIn = parseDate(at(cIn)),
            dOut = parseDate(at(cOut));
          if (!dIn || !dOut) continue;
          var end = new Date(
            dOut.getFullYear(),
            dOut.getMonth(),
            dOut.getDate(),
            outH,
            outM
          );
          if (now < dIn || now >= end) continue;
        }
        return titleCase(name);
      }
    }
    return '';
  }

  // The guest's own Wi-Fi password. OmadaPpskSync.gs creates these passwords from the same
  // First Name cell: this must follow its ppskKeyFor_() exactly. Letters only, lowercase,
  // plus 1234 ("C K Suman": cksuman1234), and more digits up to 8 characters ("Raj":
  // raj12345). Empty when there is no name (or no Latin letter in it).
  function wifiPassword(name) {
    var plain = String(name || '');
    if (plain.normalize) plain = plain.normalize('NFD');
    var base = plain.replace(/[^A-Za-z]/g, '').toLowerCase();
    if (!base) return '';
    var key = base + '1234';
    for (var d = 5; key.length < 8; d++) key += d % 10;
    return key.slice(0, 63);
  }
  // "22:15" to minutes after midnight; -1 when it isn't a time.
  function minutes(text) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(text || '').trim());
    return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : -1;
  }
  // "6:12 PM"
  function clockText(min) {
    return (
      (Math.floor(min / 60) % 12 || 12) +
      ':' +
      two(min % 60) +
      (min < 720 ? ' AM' : ' PM')
    );
  }
  function two(n) {
    return (n < 10 ? '0' : '') + n;
  }
  function number(name) {
    var v = parseInt(get(name), 10);
    return isNaN(v) ? -1 : v;
  }
  // The TV's clock starts years back until it is online.
  function clockSet(now) {
    return now >= 1767225600000;
  }
  // Sunset (NOAA's formula) in minutes after midnight on the TV's clock, or -1.
  function sunset(d) {
    var lat = parseFloat(get('lat')),
      lon = parseFloat(get('lon')),
      r = Math.PI / 180;
    if (isNaN(lat)) lat = 15.55;
    if (isNaN(lon)) lon = 73.75;
    var n = Math.round(
        (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) -
          Date.UTC(d.getFullYear(), 0, 1)) /
          86400000
      ),
      g = ((2 * Math.PI) / 365) * (n + 0.5);
    var eq =
      229.18 *
      (0.000075 +
        0.001868 * Math.cos(g) -
        0.032077 * Math.sin(g) -
        0.014615 * Math.cos(2 * g) -
        0.040849 * Math.sin(2 * g));
    var de =
      0.006918 -
      0.399912 * Math.cos(g) +
      0.070257 * Math.sin(g) -
      0.006758 * Math.cos(2 * g) +
      0.000907 * Math.sin(2 * g) -
      0.002697 * Math.cos(3 * g) +
      0.00148 * Math.sin(3 * g);
    var x =
      Math.cos(90.833 * r) / (Math.cos(lat * r) * Math.cos(de)) -
      Math.tan(lat * r) * Math.tan(de);
    if (x < -1 || x > 1) return -1;
    var utc = 720 - 4 * (lon - Math.acos(x) / r) - eq;
    return (((Math.round(utc) - d.getTimezoneOffset()) % 1440) + 1440) % 1440;
  }

  // ---------------------------------------------------------------- the service
  // One subscription stays open as long as this page lives (see renewal-service/amadi.js).
  var SERVICE = 'luna://com.gathin.tvhome.renewal/';
  var hello = null, // what the service told about this TV: boot, macs, addresses
    helloWaiters = [],
    remoteState = 'off',
    tvVolume = null,
    media = { base: '', ready: [] },
    lastConfig = '',
    runBridge = null;
  function whenHello(timeout, then) {
    if (hello) return then();
    var done = false;
    function once() {
      if (done) return;
      done = true;
      then();
    }
    helloWaiters.push(once);
    setTimeout(once, timeout);
  }
  function configNow() {
    var d = new Date(),
      limit = number('quietLimit'),
      notices = [];
    if (clockSet(+d))
      timed(d).forEach(function (n) {
        notices.push({ id: n.id, at: n.at, text: plainText(n.kind) });
      });
    return {
      visible: front,
      zone: d.getTimezoneOffset(),
      quietLimit: limit < 0 ? null : limit,
      quietStart: minutes(get('quietStart')),
      quietEnd: minutes(get('quietEnd')),
      quietText: plainText('quiet'),
      notices: notices
    };
  }
  function pushConfig() {
    if (!runBridge) return;
    var c = configNow(),
      text = JSON.stringify(c);
    if (text === lastConfig) return;
    lastConfig = text;
    luna(SERVICE + 'amadiConfig', { config: c });
  }
  function startService() {
    if (!root.PalmServiceBridge) return;
    var c = configNow();
    lastConfig = JSON.stringify(c);
    if (runBridge)
      try {
        runBridge.cancel();
      } catch (_) {}
    runBridge = luna(
      SERVICE + 'amadiRun',
      {
        subscribe: true,
        config: c,
        key: load('amadi.remote', ''),
        known: load('amadi.promos', null)
      },
      function (r) {
        if (!r || r.returnValue !== true) {
          // Not there yet, or it stopped: ask again in a while.
          if (runBridge) setTimeout(startService, 30000);
          runBridge = null;
          return;
        }
        if (r.event === 'hello') {
          hello = r;
          media = r.media || media;
          remoteState = r.remote || remoteState;
          if (typeof r.volume === 'number') tvVolume = r.volume;
          helloWaiters.splice(0).forEach(function (f) {
            f();
          });
          syncRoom();
          updatePromos();
        } else if (r.event === 'remote') {
          remoteState = r.state;
          if (r.state === 'refused') save('amadi.remote', '');
        } else if (r.event === 'volume') {
          // Volume buttons go to the TV, not to us: they count as use too.
          if (tvVolume !== null && tvVolume !== r.volume) touch();
          tvVolume = r.volume;
        } else if (r.event === 'quiet') showCard('quiet');
        else if (r.event === 'told') told[r.id] = true;
        else if (r.event === 'media') {
          media = r.media || media;
          updatePromos();
        }
        if (mode === 'settings' && editing === null) renderSettings();
      }
    );
  }
  function powerOnVolume() {
    var v = number('startVolume');
    if (v >= 0) luna(SERVICE + 'amadiVolume', { volume: v });
  }

  // ---------------------------------------------------------------- build the screen
  var amadi,
    photosEl,
    veilEl,
    veil,
    sceneEl,
    scene,
    introEl,
    promoEl,
    shuttersEl,
    dotsEl;
  var settingsEl, noticeEl, noticeTitle, offEl, cardEl, sayEl;
  var tiles = [],
    focused = 0,
    mode = 'start', // start (palm) | welcome | home | settings | notice | off
    front = false, // our screen is what the guest sees
    guest = load('amadi.guest', { room: '', name: '' }),
    temperature = null,
    network = { wired: false, online: true, name: '' };

  function layer(tag, cls, w, h) {
    var e = el(tag, cls);
    if (w) {
      e.width = w;
      e.height = h;
    }
    amadi.appendChild(e);
    return e;
  }
  function build() {
    amadi = el('div');
    amadi.id = 'amadi';
    photosEl = layer('div', 'amadi-photos');
    veilEl = layer('canvas', 'amadi-veil', 480, 270);
    veil = veilEl.getContext('2d');
    sceneEl = layer('canvas', 'amadi-scene', 1920, 1080);
    scene = new S.Scene(sceneEl);
    promoEl = layer('div', 'amadi-promo');
    promoEl.hidden = true;
    shuttersEl = layer(
      'canvas',
      'amadi-shutters',
      540 + 2 * S.MARGIN,
      960 + 2 * S.MARGIN
    );
    shuttersEl.hidden = true;
    dotsEl = layer('div', 'amadi-dots');
    cardEl = layer('div', 'amadi-card');
    sayEl = layer('div', 'amadi-say');
    DOCK.forEach(function (slot) {
      tiles.push({ slot: slot, app: null });
    });
    noticeEl = layer('div', 'amadi-notice');
    noticeEl.hidden = true;
    var svgNs = 'http://www.w3.org/2000/svg';
    var ring = doc.createElementNS(svgNs, 'svg');
    ring.setAttribute('class', 'amadi-ring');
    ring.setAttribute('viewBox', '0 0 126 126');
    ['amadi-ring-bg', 'amadi-ring-fg'].forEach(function (c) {
      var circle = doc.createElementNS(svgNs, 'circle');
      circle.setAttribute('class', c);
      circle.setAttribute('cx', '63');
      circle.setAttribute('cy', '63');
      circle.setAttribute('r', '54');
      ring.appendChild(circle);
    });
    noticeEl.appendChild(ring);
    noticeTitle = el('div', 'amadi-notice-title');
    noticeEl.appendChild(noticeTitle);
    noticeEl.appendChild(
      el(
        'div',
        'amadi-notice-text',
        'Watch your favourite content by signing in to your account. Please remember to sign out before you check out.'
      )
    );
    settingsEl = layer('div', 'amadi-settings');
    settingsEl.hidden = true;
    offEl = layer('div', 'amadi-off');
    offEl.hidden = true;
    introEl = layer('canvas', 'amadi-intro', 1920, 1080);

    doc.body.appendChild(amadi);
    scale();
    root.addEventListener('resize', scale);
  }
  var scaledW = 0,
    scaledH = 0;
  // The TV can size the Home window after this page starts, without a resize event: this is
  // checked again every second (does nothing when it has not changed).
  function scale() {
    var de = doc.documentElement || {};
    var w = Math.max(root.innerWidth || 0, de.clientWidth || 0);
    var h = Math.max(root.innerHeight || 0, de.clientHeight || 0);
    if (w < 320 || h < 180) return; // window not sized yet; keep the last good size
    if (w === scaledW && h === scaledH) return;
    scaledW = w;
    scaledH = h;
    // Fill the whole window: separate X and Y factors so no edge is left uncovered.
    amadi.style.webkitTransform = amadi.style.transform =
      w === 1920 && h === 1080
        ? 'none'
        : 'scale(' + w / 1920 + ',' + h / 1080 + ')';
  }

  // ---------------------------------------------------------------- animation clock
  function now() {
    return root.performance ? root.performance.now() : Date.now();
  }
  var introAt = null, // when the palm started to move
    revealAt = null, // when the welcome was dismissed, while the breeze runs
    selectAt = null,
    glideAt = null,
    moveAt = null, // the promo's shutters
    fadeAt = null, // the welcome's photo change
    card = null, // { at, card }
    dirty = true,
    looping = false;
  function reveal() {
    if (revealAt === null)
      return mode === 'welcome' || mode === 'start' ? 0 : 1000;
    return (now() - revealAt) / 1000;
  }
  function moving() {
    return introAt !== null || revealAt !== null || glideAt !== null;
  }
  function wake() {
    if (looping) return;
    looping = true;
    root.requestAnimationFrame(frame);
  }
  function redraw() {
    dirty = true;
    wake();
  }
  function frame() {
    var t = now(),
      busy = false,
      ended = [];
    var intro = introAt === null ? null : (t - introAt) / 1000,
      s = reveal();
    if (introAt !== null) {
      dirty = true;
      if (intro >= S.INTRO.length) ended.push(endIntro);
      else {
        busy = true;
        drawIntro(intro);
      }
    }
    if (revealAt !== null) {
      dirty = true;
      drawPhoto(s, 1);
      if (s >= scene.length()) {
        revealAt = null;
        ended.push(settled);
      } else busy = true;
    }
    if (selectAt !== null) {
      dirty = true;
      if (t - selectAt >= 260) selectAt = null;
      else busy = true;
    }
    if (glideAt !== null) {
      dirty = true;
      scene.glide.t = (t - glideAt) / 1000;
      if (scene.glide.t >= S.GLIDE) {
        glideAt = null;
        scene.glide = null;
        ended.push(settled);
      } else busy = true;
    }
    if (fadeAt !== null) {
      busy = true;
      drawPhoto(0, 1);
    }
    if (dirty) {
      dirty = false;
      var early = mode === 'start' && introAt === null;
      scene.draw(
        s,
        weights(),
        early
          ? function () {
              return 0;
            }
          : intro === null
            ? null
            : function (turn) {
                return S.INTRO.text(intro, turn);
              },
        early ? 0 : intro === null ? 1 : S.INTRO.late(intro)
      );
    }
    if (moveAt !== null && drawMove((t - moveAt) / 1000)) busy = true;
    if (card && drawCard((t - card.at) / 1000)) busy = true;
    ended.forEach(function (f) {
      f();
    });
    looping = false;
    if (busy || dirty || moveAt !== null) wake();
  }
  // Something finished moving: words that changed meanwhile are drawn now.
  function settled() {
    dirty = true;
    updateWords();
    updatePromos();
  }

  // ---------------------------------------------------------------- photos
  // The sharp photo is a picture of its own; on the welcome a small blurred copy lies over
  // it, and the breeze wipes that away from the left with a wide soft edge.
  var wallIndex = 0,
    sharpEl = null,
    blurImg = null,
    blurBefore = null;
  function loadImage(src, done) {
    var img = new root.Image(),
      over = false;
    function end(ok) {
      if (over) return;
      over = true;
      img.onload = img.onerror = null;
      done(ok ? img : null);
    }
    img.onload = function () {
      end(true);
    };
    img.onerror = function () {
      end(false);
    };
    img.src = src;
    // A photo that is already in memory can finish without a load event on old engines.
    if (img.complete && img.naturalWidth) end(true);
    return img;
  }
  function loadWall(i, done) {
    loadImage(WALLPAPERS[i] + '_blur.jpg', function (b) {
      loadImage(WALLPAPERS[i] + '.jpg', function (a) {
        if (!a || !b) return done(false);
        a.className = 'amadi-sharp';
        var old = sharpEl;
        wallIndex = i;
        blurBefore = blurImg;
        blurImg = b;
        sharpEl = a;
        if (old && mode !== 'welcome' && mode !== 'start') {
          // The new photo fades in over the old one.
          a.style.opacity = '0';
          photosEl.appendChild(a);
          void a.offsetWidth;
          a.style.opacity = '1';
          setTimeout(function () {
            if (old.parentNode) old.parentNode.removeChild(old);
          }, 2200);
          blurBefore = null;
        } else {
          photosEl.appendChild(a);
          if (old) {
            photosEl.removeChild(old);
            fadeAt = now();
          } else blurBefore = null;
        }
        drawPhoto(reveal(), 1);
        wake();
        done(true);
      });
    });
  }
  function nextPhoto() {
    if (!front || moving() || mode === 'off' || mode === 'start') return;
    loadWall((wallIndex + 1) % WALLPAPERS.length, function () {});
  }
  function smoothstep(p) {
    return p * p * (3 - 2 * p);
  }
  function drawPhoto(s, zoom) {
    var wind = S.part(s, 0.05, 1.3),
      gone = 1 - S.part(s, 0.05, 1.7),
      left = gone * gone * gone;
    if (sharpEl) {
      var z = 1 + 0.1 * left,
        tf =
          left > 0 && s > 0
            ? 'translate3d(' +
              (left * 0.05 * z * 1920).toFixed(2) +
              'px,0,0) scale(' +
              z.toFixed(5) +
              ')'
            : 'none';
      sharpEl.style.webkitTransform = sharpEl.style.transform = tf;
    }
    if (wind >= 1) {
      if (!veilEl.hidden) veilEl.hidden = true;
      fadeAt = null;
      return;
    }
    if (veilEl.hidden) veilEl.hidden = false;
    var fade = 1;
    if (fadeAt !== null) {
      fade = S.part(now() - fadeAt, 0, 2000);
      if (fade >= 1 || s > 0) {
        fade = 1;
        fadeAt = null;
        blurBefore = null;
      }
    }
    function put(img, move, z, alpha) {
      if (!img || alpha <= 0) return;
      veil.globalAlpha = alpha;
      veil.drawImage(
        img,
        480 * (0.5 + move * z) - 240 * z,
        135 - 135 * z,
        480 * z,
        270 * z
      );
      veil.globalAlpha = 1;
    }
    veil.globalCompositeOperation = 'source-over';
    veil.fillStyle = '#07121C';
    veil.fillRect(0, 0, 480, 270);
    if (s < 0.3) {
      if (blurBefore) put(blurBefore, 0, zoom, 1);
      put(blurImg, 0, zoom, smoothstep(fade));
    }
    if (s > 0) put(blurImg, left * 0.05 - 0.05, 1.12, S.part(s, 0, 0.3));
    var edge = wind * 2.1 - 0.35;
    if (s <= 0 || edge <= 0 || !sharpEl) return;
    // Slanted: further down the wind is a little behind.
    var m = (0.12 * 480) / 270,
      from = (edge - 0.6) * 480,
      far = (0.6 * 480) / (1 + m * m),
      ink = veil.createLinearGradient(from, 0, from + far, far * m);
    for (var i = 0; i <= 12; i++)
      ink.addColorStop(
        i / 12,
        'rgba(0,0,0,' + (1 - smoothstep(i / 12)).toFixed(4) + ')'
      );
    veil.globalCompositeOperation = 'destination-out';
    veil.fillStyle = ink;
    veil.fillRect(0, 0, 480, 270);
  }

  // ---------------------------------------------------------------- words
  var words = { greeting: '', clock: '', info: '' };
  var DAYS = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday'
  ];
  var MONTHS = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December'
  ];
  function guestName() {
    var room = get('room');
    return guest && guest.room === room && room
      ? String(guest.name || '').trim()
      : '';
  }
  function wordsNow() {
    var d = new Date(),
      h = d.getHours(),
      room = String(get('room') || '').trim(),
      name = guestName();
    return {
      // Morning 5 AM to noon, afternoon to 5 PM, evening the rest (also after midnight).
      greeting: {
        name: name,
        part:
          h >= 5 && h < 12
            ? 'morning'
            : h >= 12 && h < 17
              ? 'afternoon'
              : 'evening'
      },
      clock: {
        time: (h % 12 || 12) + ':' + two(d.getMinutes()),
        half: h < 12 ? 'AM' : 'PM',
        date:
          (room ? 'Room ' + room + '  \u00b7  ' : '') +
          DAYS[d.getDay()] +
          ', ' +
          d.getDate() +
          ' ' +
          MONTHS[d.getMonth()] +
          (temperature === null ? '' : '  \u00b7  ' + temperature + '\u00b0C')
      },
      info: {
        network: get('network'),
        password: wifiPassword(name) || 'your first name + 1234',
        desk: get('desk'),
        restaurant: get('restaurant')
      }
    };
  }
  // Redraws the word pictures when what they say has changed; never during an animation, it
  // would stutter. With a new place, everything glides there.
  function updateWords(place) {
    if (!prepared || (moving() && !place)) return;
    var next = wordsNow(),
      from = scene.place,
      to = place || from,
      all = to !== from;
    ['greeting', 'clock', 'info'].forEach(function (part) {
      var text = JSON.stringify(next[part]);
      if (!all && text === words[part] && scene[part]) return;
      words[part] = text;
      scene[part] =
        part === 'greeting'
          ? new S.Greeting(next[part], to, from)
          : part === 'clock'
            ? new S.Clock(next[part], to)
            : new S.Info(next[part], to, from);
      dirty = true;
    });
    if (all || !scene.dock) {
      scene.dock = new S.Dock(art, to);
      dirty = true;
    }
    if (all) {
      scene.place = to;
      if (front) {
        scene.glide = { from: from, to: to, t: 0 };
        glideAt = now();
      }
    }
    if (dirty) wake();
  }
  var art = [];
  function loadArt(done) {
    var left = DOCK.length;
    DOCK.forEach(function (slot, i) {
      art[i] = { label: slot.label, image: null };
      loadImage(slot.icon, function (img) {
        art[i].image = img;
        if (!--left) done();
      });
    });
  }
  function drawNetwork() {
    scene.net = S.networkIcon(network.wired, network.online);
    redraw();
  }
  function watchNetwork() {
    function take(wired, online, name) {
      if (
        network.wired === wired &&
        network.online === online &&
        network.name === name
      )
        return;
      var back = online && !network.online;
      network = { wired: wired, online: online, name: name };
      drawNetwork();
      if (back) {
        refreshGuest();
        refreshWeather();
        refreshPromos();
        syncRoom();
      }
    }
    if (root.PalmServiceBridge)
      luna(
        'luna://com.palm.connectionmanager/getStatus',
        { subscribe: true },
        function (r) {
          if (!r || r.returnValue === false) return;
          var wired = !!(r.wired && r.wired.state === 'connected'),
            wifi = !!(r.wifi && r.wifi.state === 'connected');
          take(
            wired,
            r.isInternetConnectionAvailable === true ||
              (wired && r.wired.onInternet === 'yes') ||
              (wifi && r.wifi.onInternet === 'yes'),
            (wifi && r.wifi.ssid) || ''
          );
        }
      );
    else {
      var net = function () {
        take(false, root.navigator.onLine !== false, '');
      };
      root.addEventListener('online', net);
      root.addEventListener('offline', net);
      net();
    }
    drawNetwork();
  }
  function refreshWeather() {
    fetchText(
      'https://api.open-meteo.com/v1/forecast?latitude=' +
        encodeURIComponent(get('lat')) +
        '&longitude=' +
        encodeURIComponent(get('lon')) +
        '&current=temperature_2m,weather_code&timezone=auto'
    )
      .then(function (t) {
        var c = JSON.parse(t).current;
        if (!c || typeof c.temperature_2m !== 'number') return;
        temperature = Math.round(c.temperature_2m);
        updateWords();
      })
      ['catch'](function () {});
  }

  // ---------------------------------------------------------------- guest
  var guestStatus = 'Not checked yet',
    emptyBefore = false;
  function refreshGuest() {
    var room = get('room');
    if (!room) {
      guestStatus = 'Room number not set';
      updateWords();
      return Promise.resolve();
    }
    return fetchText(get('guestUrl')).then(
      function (t) {
        if (/^\s*</.test(t)) {
          guestStatus = 'Sheet not readable';
          return;
        }
        if (room !== get('room')) return;
        var name = pickGuest(parseCsv(t), room, new Date(), get('checkout'));
        // A name that is suddenly gone may be a row being edited right now: believe it
        // only when the next check says the same.
        if (!name && guestName() && !emptyBefore) {
          emptyBefore = true;
          guestStatus = 'No name in the sheet, checking again';
          return;
        }
        emptyBefore = false;
        guest = { room: room, name: name };
        save('amadi.guest', guest);
        guestStatus = name ? 'OK: ' + name : 'OK: no guest in room ' + room;
        updateWords();
      },
      function (e) {
        guestStatus = 'Offline (' + e.message + ')';
      }
    );
  }

  // ---------------------------------------------------------------- the sheet's TVs tab
  // Once per TV: adds its model, MAC addresses and room. After that the tab decides: a room
  // number changed there comes to the TV within 15 minutes.
  var tvStatus = '',
    tvBusy = false,
    model = '';
  function tabUrl(values) {
    var url = String(get('guestUrl')).split('?')[0];
    Object.keys(values).forEach(function (key, i) {
      url += (i ? '&' : '?') + key + '=' + encodeURIComponent(values[key]);
    });
    return url;
  }
  function sendTv() {
    var macs = hello && hello.macs,
      room = String(get('room') || '').trim();
    if (!room || !macs || (!macs.wifi && !macs.eth)) {
      tvStatus = room ? 'MAC address not known yet' : 'Room number not set';
      return Promise.resolve(false);
    }
    return fetchText(
      tabUrl({
        action: 'tv',
        model: model,
        wifi: macs.wifi,
        eth: macs.eth,
        room: room
      }),
      30000
    ).then(
      function (t) {
        var ok = /^\s*ok/.test(t);
        if (ok && room === String(get('room')).trim())
          save('amadi.tvSent', room);
        tvStatus = ok ? 'This TV is in the TVs tab' : 'Sheet did not confirm';
        return ok;
      },
      function (e) {
        tvStatus = 'Could not send (' + e.message + ')';
        return false;
      }
    );
  }
  function syncRoom() {
    var macs = hello && hello.macs,
      room = String(get('room') || '').trim();
    if (tvBusy || !macs || (!macs.wifi && !macs.eth)) return;
    tvBusy = true;
    function end() {
      tvBusy = false;
    }
    // A room set on the TV that the tab doesn't have yet goes there first.
    if (room && load('amadi.tvSent', '') !== room) {
      sendTv().then(end, end);
      return;
    }
    fetchText(
      tabUrl({ action: 'tvroom', wifi: macs.wifi, eth: macs.eth }),
      30000
    )
      .then(function (t) {
        var m = /^\s*room:(.*)$/.exec(t.split('\n')[0]),
          next = m ? m[1].trim() : '';
        if (room) tvStatus = 'This TV is in the TVs tab';
        if (
          !next ||
          next.length > 12 ||
          next === room ||
          room !== String(get('room') || '').trim()
        )
          return;
        set('room', next);
        save('amadi.tvSent', next);
        updateWords();
        refreshGuest();
      })
      .then(end, end);
  }

  // ---------------------------------------------------------------- promos
  // The staff portal's TV promos: a tall photo or video between two times. It comes, changes
  // and leaves as the shutters of a beach house. Only to look at. At most one video is open,
  // and none while an app is in front.
  var saved = load('amadi.promos', null),
    promoList = (saved && saved.promos) || [],
    behind = 0, // how far this TV's clock is behind the portal's
    notBefore = saved ? saved.now : null, // until the portal has answered
    firstSeen = {},
    promoTimer = null,
    promoFailures = 0,
    promoAsked = -1e9;
  function takePromos(json) {
    behind = json.now - Date.now();
    notBefore = null;
    promoList = json.promos.filter(function (p) {
      return p && /^[0-9a-f]{32}$/.test(p.file) && typeof p.start === 'number';
    });
    save('amadi.promos', { now: json.now, promos: promoList });
    updatePromos();
  }
  function refreshPromos() {
    clearTimeout(promoTimer);
    promoAsked = now();
    function end(ok) {
      promoFailures = ok ? 0 : promoFailures + 1;
      clearTimeout(promoTimer);
      promoTimer = setTimeout(
        refreshPromos,
        ok
          ? 300000
          : Math.min(
              300000,
              20000 * Math.pow(2, Math.min(promoFailures - 1, 5))
            )
      );
    }
    function direct() {
      fetchText(PORTAL + 's', 20000)
        .then(function (t) {
          var json = JSON.parse(t);
          if (!json || json.ok !== true || !Array.isArray(json.promos))
            throw Error('unexpected');
          takePromos(json);
        })
        .then(
          function () {
            end(true);
          },
          function () {
            end(false);
          }
        );
    }
    if (!runBridge) return direct();
    var done = false,
      timer = setTimeout(function () {
        done = true;
        direct();
      }, 40000);
    luna(SERVICE + 'amadiPromos', {}, function (r) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (!r || r.returnValue !== true || !r.list) return direct();
      media = r.media || media;
      takePromos(r.list);
      end(true);
    });
  }
  function kept(p) {
    return !!media.base && media.ready.indexOf(p.file) >= 0;
  }
  // What to show now. A promo that is still being saved on this TV waits up to 3 minutes for
  // that; after that (or without the service) it comes straight from the portal.
  function currentPromos() {
    var t = Date.now() + behind;
    if (notBefore !== null && t < notBefore) return [];
    return promoList.filter(function (p) {
      if (p.start > t || (typeof p.end === 'number' && t >= p.end))
        return false;
      if (kept(p) || !runBridge) return true;
      if (firstSeen[p.file] === undefined) firstSeen[p.file] = now();
      return now() - firstSeen[p.file] > 180000;
    });
  }
  function samePromo(a, b) {
    return (
      a.file === b.file &&
      (a.title || '') === (b.title || '') &&
      (a.line || '') === (b.line || '')
    );
  }

  var top = null, // the slide there now: { promo, still, card, el, video }
    under = null, // the one it takes the place of
    move = null, // open | turn | close
    shown = false,
    turn = 0, // counts what was asked for last, so slow loading never overrides it
    nextTimer = null,
    watchTimer = null,
    current = [],
    lastPromo = '',
    loading = false,
    failedAt = {};
  function mediaUrl(p, small, stream) {
    if (kept(p) && !stream)
      return media.base + p.file + (small ? '.small' : '');
    return PORTAL + '/' + p.file + (small ? '/small' : '');
  }
  function stopVideo(slide) {
    clearTimeout(nextTimer);
    clearInterval(watchTimer);
    if (!slide || !slide.video) return;
    var v = slide.video;
    slide.video = null;
    v.onplaying = v.ontimeupdate = v.onended = v.onerror = null;
    try {
      v.pause();
      v.removeAttribute('src');
      v.load();
    } catch (_) {}
    if (v.parentNode) v.parentNode.removeChild(v);
  }
  function makeSlide(promo, done) {
    function use(img) {
      if (!img) return done(null);
      done({
        promo: promo,
        still: img,
        card: S.promoCard(
          { title: promo.title || '', line: promo.line || '' },
          img
        ),
        video: null
      });
    }
    var small = promo.kind === 'video';
    loadImage(mediaUrl(promo, small), function (img) {
      if (img || !kept(promo)) return use(img);
      loadImage(mediaUrl(promo, small, true), use);
    });
  }
  // The poster at rest: the finished card, and over it the video with the words again.
  function rest() {
    promoEl.innerHTML = '';
    promoEl.appendChild(top.card);
    promoEl.hidden = false;
    shuttersEl.hidden = true;
  }
  function startMove(next) {
    move = next;
    moveAt = now();
    shown = true;
    drawMove(0);
    shuttersEl.hidden = false;
    promoEl.hidden = true;
    dots();
    wake();
  }
  // True while the slats turn.
  function drawMove(s) {
    if (move === null) return false;
    var front = move === 'close' ? top : move === 'turn' ? under : null;
    if (s < S.SHUTTER[move]) {
      S.drawShutters(
        shuttersEl.getContext('2d'),
        move,
        s,
        front && front.card,
        move === 'close' ? null : top && top.card
      );
      // From here on nothing is left where the app tiles come back.
      if (
        move === 'close' &&
        s >= 0.98 &&
        scene.place === S.BESIDE &&
        !moving()
      )
        updateWords(S.NORMAL);
      return true;
    }
    var was = move;
    move = moveAt = null;
    under = null;
    if (was === 'close') {
      clearPoster();
      if (scene.place === S.BESIDE && !moving()) updateWords(S.NORMAL);
      updatePromos();
      return false;
    }
    rest();
    dots();
    play();
    updatePromos();
    return false;
  }
  function clearPoster() {
    turn++;
    loading = false;
    stopVideo(top);
    top = under = null;
    move = moveAt = null;
    shown = false;
    promoEl.innerHTML = '';
    promoEl.hidden = shuttersEl.hidden = true;
    dots();
  }
  function showPromo(promo) {
    var mine = ++turn;
    clearTimeout(nextTimer);
    loading = true;
    makeSlide(promo, function (slide) {
      if (mine !== turn) return;
      loading = false;
      if (!slide) {
        // Can't be read: the next one, after a pause.
        failedAt[promo.file] = now();
        nextTimer = setTimeout(function () {
          after(promo);
        }, 6000);
        return;
      }
      delete failedAt[promo.file];
      stopVideo(top);
      if (shown && top) {
        under = top;
        top = slide;
        lastPromo = promo.file;
        startMove('turn');
      } else {
        top = slide;
        enterPromo();
      }
    });
  }
  // Opens the shutters, once everything else has made way.
  function enterPromo() {
    if (!top || !front || mode === 'start' || introAt !== null) return;
    if (scene.place !== S.BESIDE) {
      if (moving() || !scene.dock) return; // settled() comes back here
      updateWords(S.BESIDE);
    }
    lastPromo = top.promo.file;
    turn++;
    loading = false;
    openedAt = now();
    startMove('open');
  }
  var openedAt = -1e9;
  function after(promo) {
    if (!current.length || move !== null) return;
    var at = -1;
    current.forEach(function (p, i) {
      if (p.file === promo.file) at = i;
    });
    var next = current[(at + 1) % current.length];
    if (next.file !== promo.file || !top) showPromo(next);
  }
  function play() {
    stopVideo(top);
    if (
      !top ||
      !shown ||
      move !== null ||
      !front ||
      offOn ||
      (mode !== 'welcome' && mode !== 'home')
    )
      return;
    var slide = top,
      promo = slide.promo,
      single = current.length < 2;
    function photoTime() {
      clearTimeout(nextTimer);
      if (!single)
        nextTimer = setTimeout(function () {
          after(promo);
        }, 6000);
    }
    if (promo.kind !== 'video') return photoTime();
    (function open(stream) {
      stopVideo(slide);
      var v = (slide.video = el('video', 'amadi-video')),
        seen = false,
        last = -1;
      v.muted = true;
      v.setAttribute('muted', '');
      v.setAttribute('playsinline', '');
      v.preload = 'auto';
      v.loop = single;
      v.ontimeupdate = function () {
        if (seen || !(v.currentTime > 0)) return;
        // It plays: over the still picture, with the words and the edge on top.
        seen = true;
        v.style.objectFit = S.fillsBox(v) ? 'cover' : 'contain';
        v.style.opacity = '1';
      };
      v.onended = function () {
        after(promo);
      };
      v.onerror = function () {
        if (slide.video !== v) return;
        if (!stream && kept(promo)) return open(true);
        stopVideo(slide); // the picture stays
        photoTime();
      };
      v.src = mediaUrl(promo, false, stream);
      if (promoEl.firstChild) {
        promoEl.appendChild(v);
        promoEl.appendChild(
          S.promoCard({ title: promo.title || '', line: promo.line || '' })
        );
      }
      var started = v.play();
      if (started && started['catch']) started['catch'](function () {});
      // Some TVs' decoders hang now and then: start again when nothing moved for 10 seconds.
      watchTimer = setInterval(function () {
        if (slide.video !== v || v.ended) return;
        if (v.currentTime === last) {
          if (single) play();
          else after(promo);
        }
        last = v.currentTime;
      }, 10000);
    })(false);
  }
  function dots() {
    dotsEl.innerHTML = '';
    var on = shown && current.length > 1 && move !== 'open' && move !== 'close';
    dotsEl.style.opacity = on ? '1' : '0';
    if (!on) return;
    current.forEach(function (p) {
      dotsEl.appendChild(el('i', top && p.file === top.promo.file ? 'on' : ''));
    });
  }
  // Brings the poster in line with what should be on now.
  function updatePromos() {
    if (!amadi) return;
    current = currentPromos();
    if (!front || mode === 'start' || mode === 'off' || introAt !== null)
      return;
    if (!current.length) {
      if (shown && move === null) {
        stopVideo(top);
        turn++;
        loading = false;
        startMove('close');
      } else if (!shown && scene.place === S.BESIDE && !moving())
        updateWords(S.NORMAL);
      return;
    }
    if (move !== null || loading) return;
    if (shown && top) {
      var still = current.some(function (p) {
        return samePromo(p, top.promo);
      });
      if (!still) {
        var same = current.filter(function (p) {
          return p.file === top.promo.file;
        })[0];
        showPromo(same || current[0]);
      } else if (
        dotsEl.children.length !== (current.length > 1 ? current.length : 0)
      ) {
        dots();
        play();
      }
      return;
    }
    if (top) return enterPromo();
    if (moving()) return;
    var first = current.filter(function (p) {
      return p.file === lastPromo;
    })[0];
    first = first || current[0];
    if (
      failedAt[first.file] !== undefined &&
      now() - failedAt[first.file] < 6000
    )
      return;
    showPromo(first);
  }

  // ---------------------------------------------------------------- message cards
  // On this screen: a card with a small moving beach. Over an app the TV only allows its own
  // plain message, which the service shows.
  function cardWords(kind) {
    if (kind === 'dinner') {
      var at = minutes(get('dinner')),
        dial = String(get('restaurant') || '').trim();
      var out = [
        'Kitchen closes in 15 minutes',
        'Last orders *' + clockText(((at < 0 ? 1335 : at) + 15) % 1440) + '*'
      ];
      if (dial) out.push('Dial *' + dial + '* for dinner');
      return out;
    }
    if (kind === 'sunset') {
      var set = sunset(new Date()),
        where = 'See it from the beach';
      return set < 0
        ? ['Sunset starts in 15 minutes', where]
        : ['Sunset starts in 15 minutes', '*' + clockText(set) + '*', where];
    }
    var end = minutes(get('quietEnd'));
    return [
      'Quiet hours',
      'Volume is limited until',
      '*' + clockText(end < 0 ? 420 : end) + '*'
    ];
  }
  function plainText(kind) {
    var w = cardWords(kind);
    return (
      w[0] +
      '. ' +
      w.slice(1).join(kind === 'quiet' ? ' ' : '. ') +
      '.'
    ).replace(/\*/g, '');
  }
  // Today's messages: when each one is due.
  var told = {};
  function timed(d) {
    var out = [],
      day = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
    function add(kind, min) {
      if (min < 0) return;
      out.push({
        id: kind + '-' + day,
        kind: kind,
        at: +new Date(
          d.getFullYear(),
          d.getMonth(),
          d.getDate(),
          Math.floor(min / 60),
          min % 60
        )
      });
    }
    add('dinner', minutes(get('dinner')));
    var set = sunset(d);
    if (set >= 15) add('sunset', set - 15);
    return out;
  }
  function checkMessages() {
    var t = Date.now();
    if (!clockSet(t) || !front) return;
    timed(new Date()).forEach(function (n) {
      if (
        told[n.id] ||
        t < n.at ||
        t >= n.at + 60000 ||
        mode === 'start' ||
        offOn
      )
        return;
      told[n.id] = true;
      showCard(n.kind);
    });
  }
  function showCard(kind) {
    if (!front || mode === 'off' || mode === 'start') return;
    var tall = kind !== 'quiet',
      beside =
        shown &&
        scene.place === S.BESIDE &&
        (mode === 'welcome' || mode === 'home'),
      w = cardWords(kind);
    // A tall card is on screen: a wide one shouldn't take its place.
    if (card && card.card.o.tall && !tall) return;
    var c = new S.Card({
      kind: kind === 'sunset' ? 'sun' : kind === 'dinner' ? 'lamps' : 'moon',
      tall: tall,
      big: tall && beside,
      title: w[0],
      lines: w.slice(1),
      seconds: kind === 'sunset' ? 13 : kind === 'dinner' ? 11 : 6.5
    });
    // With a promo, a tall card takes exactly its place and a wide one sits on its top part.
    var right = !tall && beside ? 100 : 80,
      head = !beside ? 122 : tall ? 54 : 74;
    cardEl.innerHTML = '';
    cardEl.appendChild(c.canvas);
    cardEl.style.left = 1920 - right - c.w - S.CARD_PAD + 'px';
    cardEl.style.top = head - S.CARD_PAD + 'px';
    card = { at: now(), card: c, drawn: -1 };
    drawCard(0);
    wake();
  }
  function drawCard(t) {
    if (t >= card.card.o.seconds) {
      hideCard();
      return false;
    }
    var p = card.card.stand(t),
      tf =
        'translate3d(0,' +
        p.y.toFixed(2) +
        'px,0) scale(' +
        p.z.toFixed(4) +
        ')';
    cardEl.style.opacity = p.alpha.toFixed(3);
    cardEl.style.webkitTransform = cardEl.style.transform = tf;
    // About 30 pictures a second are enough for the slow scene.
    if (t - card.drawn >= 0.03 || t === 0) {
      card.drawn = t;
      card.card.paint(t);
    }
    return true;
  }
  function hideCard() {
    card = null;
    cardEl.innerHTML = '';
    cardEl.style.opacity = '0';
  }
  var sayTimer = null;
  function say(text) {
    sayEl.textContent = text;
    sayEl.className = 'amadi-say amadi-on';
    clearTimeout(sayTimer);
    sayTimer = setTimeout(function () {
      sayEl.className = 'amadi-say';
    }, 5000);
  }

  // ---------------------------------------------------------------- turn off when idle
  // After the set minutes on our own screen with no button pressed: a warning for a minute,
  // then the TV turns off. Time spent in apps doesn't count.
  var lastInput = now(),
    offOn = false,
    offTimer = null,
    offAt = 0;
  function touch() {
    lastInput = now();
  }
  function checkIdle() {
    if (!front || offOn || mode === 'off' || mode === 'start') return;
    var limit = number('offMinutes');
    // Without the TV's permission we can't turn it off: then no warning either.
    if (limit <= 0 || remoteState !== 'ready') return;
    if (now() - lastInput < Math.max(0, limit * 60 - 60) * 1000) return;
    offOn = true;
    offAt = now() + 60000;
    stopVideo(top);
    hideCard();
    offEl.innerHTML = '';
    var box = el('div', 'amadi-off-card'),
      moon = S.canvas(180, 220),
      text = el('div', 'amadi-off-text'),
      title = el('div', 'amadi-off-title'),
      left = el('b');
    title.appendChild(doc.createTextNode('This TV will turn'));
    title.appendChild(el('br'));
    title.appendChild(doc.createTextNode('off in '));
    title.appendChild(left);
    text.appendChild(title);
    text.appendChild(
      el('div', 'amadi-off-line', 'Press any button to keep it on')
    );
    box.appendChild(moon);
    box.appendChild(text);
    offEl.appendChild(box);
    offEl.hidden = false;
    var ctx = moon.getContext('2d'),
      began = now();
    clearInterval(offTimer);
    function step() {
      var n = Math.ceil((offAt - now()) / 1000);
      if (n <= 0) {
        cancelOff();
        luna(SERVICE + 'amadiOff', {}, function (r) {
          if (!r || r.returnValue !== true) play();
        });
        return;
      }
      left.textContent = n + ' second' + (n === 1 ? '' : 's');
      ctx.clearRect(0, 0, 180, 220);
      S.drawBeach(ctx, 'moon', 180, 220, (now() - began) / 1000, 13);
    }
    step();
    offTimer = setInterval(step, 66);
  }
  function cancelOff() {
    clearInterval(offTimer);
    offOn = false;
    offEl.hidden = true;
    touch();
    if (shown && move === null) play();
  }

  // ---------------------------------------------------------------- dock
  function allApps() {
    var lib = root.AmadiAppLibrary;
    var out = [];
    try {
      if (lib) out = out.concat(lib.visible() || [], lib.available() || []);
    } catch (_) {}
    if (!out.length && root.TV_APPS && root.TV_APPS.apps)
      out = root.TV_APPS.apps;
    return out.filter(function (a) {
      return a && a.id && !a.input;
    });
  }
  function resolveDock() {
    var apps = allApps();
    tiles.forEach(function (t) {
      var found = null;
      apps.forEach(function (a) {
        var title = String(a.title || '').toLowerCase();
        if (
          !found &&
          t.slot.names.some(function (n) {
            return title.indexOf(n) >= 0;
          })
        )
          found = a;
      });
      apps.forEach(function (a) {
        if (!found && t.slot.ids.indexOf(a.id) >= 0) found = a;
      });
      if (found) t.app = found;
    });
  }
  // How far each tile has grown: 1 = selected.
  var grownFrom = [1, 0, 0, 0, 0];
  function weights() {
    var p =
      selectAt === null ? 1 : S.select(Math.min(1, (now() - selectAt) / 260));
    return tiles.map(function (t, i) {
      var a = grownFrom[i] || 0;
      return Math.max(0, a + ((i === focused ? 1 : 0) - a) * p);
    });
  }
  function focusTile(i) {
    i = Math.max(0, Math.min(tiles.length - 1, i));
    if (i === focused) return;
    grownFrom = weights();
    focused = i;
    selectAt = now();
    redraw();
  }
  var noticeTimer = null;
  // Shows "Opening <app>" with the sign-in notice for 5 seconds, then starts the app.
  function launch(t) {
    if (mode === 'notice') return;
    mode = 'notice';
    stopVideo(top);
    noticeTitle.textContent = 'Opening ' + t.slot.label;
    noticeEl.classList.remove('amadi-running');
    noticeEl.hidden = false;
    void noticeEl.offsetWidth; // restart the ring animation
    noticeEl.classList.add('amadi-running');
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(function () {
      startApp(t);
      // Back to the home screen underneath once the app has had time to open.
      noticeTimer = setTimeout(endNotice, 1500);
    }, 5000);
  }
  // Leaves the "Opening ..." screen straight away (Back, or the Home button relaunching us).
  function endNotice() {
    clearTimeout(noticeTimer);
    noticeEl.hidden = true;
    noticeEl.classList.remove('amadi-running');
    if (mode !== 'notice') return;
    mode = 'home';
    if (front && shown && move === null) play();
  }
  function startApp(t) {
    var id = t.app ? t.app.id : t.slot.ids[0];
    luna(
      'luna://com.webos.applicationManager/launch',
      { id: id, params: {} },
      function (r) {
        if (r.returnValue !== false) return;
        if (t.app && root.HomeAppControls && root.HomeAppControls.launch)
          root.HomeAppControls.launch(id, t.slot.label);
        else
          say(
            t.slot.label +
              ' is not installed on this TV. Please contact the front desk.'
          );
      }
    );
  }

  // ---------------------------------------------------------------- palm, welcome, home
  var intro = null,
    introStart = 0;
  function drawIntro(t) {
    intro.draw(t);
    drawPhoto(0, S.INTRO.photo(t));
  }
  function endIntro() {
    introAt = null;
    intro = null;
    if (introEl.parentNode) introEl.parentNode.removeChild(introEl);
    introEl.width = introEl.height = 1;
    if (mode === 'start') mode = 'welcome';
    drawPhoto(reveal(), 1);
    settled();
  }
  // The palm stands still until everything behind it is drawn and the TV shows our screen:
  // only then does it run smoothly.
  var bootKey = '',
    prepared = false;
  function tryIntro() {
    if (
      mode !== 'start' ||
      introAt !== null ||
      introStart ||
      !prepared ||
      !front
    )
      return;
    introStart = 1;
    whenHello(2500, function () {
      var b = hello && hello.boot;
      bootKey = (b && b.id) || '';
      var before = load('amadi.boot', '');
      if (bootKey && before === bootKey && b.uptime > 180) {
        // Not a start of the TV: only our page was opened again. Straight to the home screen.
        mode = 'home';
        endIntro();
        updatePromos();
        return;
      }
      if (bootKey) save('amadi.boot', bootKey);
      powerOnVolume();
      startIntro();
    });
  }
  function startIntro() {
    var sound = null,
      gone = false;
    function go() {
      if (gone) return;
      gone = true;
      introAt = now();
      wake();
    }
    try {
      sound = new root.Audio('amadi/start_up.mp3');
      sound.onplaying = go;
      sound.onerror = go;
      var started = sound.play();
      if (started && started['catch']) started['catch'](go);
    } catch (_) {
      go();
    }
    setTimeout(go, 700);
  }
  function showWelcome() {
    if (mode === 'start') return;
    endNotice();
    settingsEl.hidden = true;
    editing = null;
    mode = 'welcome';
    amadi.hidden = false;
    revealAt = null;
    heldKey = null;
    touch();
    if (selectAt === null && focused) {
      focused = 0;
    }
    drawPhoto(0, 1);
    redraw();
    updateWords();
    refreshGuest();
    refreshWeather();
    // The shutters open once more.
    if (shown && move === null && now() - openedAt > 4000) {
      stopVideo(top);
      openedAt = now();
      startMove('open');
    } else updatePromos();
  }
  function goHome() {
    var fromWelcome = mode === 'welcome';
    mode = 'home';
    amadi.hidden = false;
    settingsEl.hidden = true;
    if (fromWelcome) {
      grownFrom = [1, 0, 0, 0, 0];
      focused = 0;
      selectAt = null;
      revealAt = now();
    }
    redraw();
    if (!fromWelcome) {
      updateWords();
      if (shown && move === null) play();
      updatePromos();
    }
  }

  // ---------------------------------------------------------------- staff menu
  var rows = [],
    rowFocus = 0,
    editing = null, // { name, text } while a number is typed
    pairText = '';
  var killArmed = false;
  // Staff option: stop this launcher taking the Home button, open LG Home and close
  // this window. Turn it back on in Clean Your TV settings > Change Home.
  function lunaCall(method, payload, done) {
    var finished = false,
      b;
    var t = root.setTimeout(function () {
      finish(null);
    }, 6000);
    function finish(r) {
      if (finished) return;
      finished = true;
      root.clearTimeout(t);
      done(r);
    }
    try {
      b = new root.PalmServiceBridge();
      b.onservicecallback = function (raw) {
        var r = null;
        try {
          r = JSON.parse(raw);
        } catch (_) {}
        finish(r);
      };
      b.call(
        'luna://com.gathin.tvhome.renewal/' + method,
        JSON.stringify(payload || {})
      );
    } catch (_) {
      finish(null);
    }
  }
  function killLauncher() {
    killArmed = false;
    settingsEl.hidden = true;
    mode = 'off';
    amadi.hidden = true;
    var win = root.NoRootHomeWindow,
      launch = null;
    try {
      launch = win && win.token();
    } catch (_) {}
    lunaCall('setHomeControl', { enabled: false }, function () {
      lunaCall('openLGHome', {}, function (r) {
        if (r && r.returnValue === true && win) {
          try {
            win.dismissAfterLaunch(launch, true);
            return;
          } catch (_) {}
        }
        try {
          root.close();
        } catch (_) {}
      });
    });
  }
  function openSettings() {
    killArmed = false;
    mode = 'settings';
    rowFocus = 0;
    editing = null;
    pairText = '';
    stopVideo(top);
    settingsEl.hidden = false;
    renderSettings();
  }
  function closeSettings() {
    settingsEl.hidden = true;
    goHome();
  }
  function numberRow(label, name, empty, suffix, saved) {
    var value = get(name);
    return {
      label: label,
      value:
        editing && editing.name === name
          ? editing.text + '_'
          : value === ''
            ? empty
            : value + (suffix || ''),
      act: function () {
        if (!editing) {
          editing = { name: name, text: '' };
          return;
        }
        var text = editing.text;
        editing = null;
        set(name, text);
        if (saved) saved(text);
        pushConfig();
      }
    };
  }
  function networkText() {
    var bits = [network.wired ? 'Cable' : network.name || 'Wi-Fi'];
    if (!network.online) bits.push('no internet');
    ((hello && hello.addresses) || []).slice(0, 1).forEach(function (a) {
      bits.push(a.ip);
    });
    return bits.join('  \u00b7  ');
  }
  function macText() {
    var m = (hello && hello.macs) || {};
    return (
      [m.wifi && 'Wi-Fi ' + m.wifi, m.eth && 'Cable ' + m.eth]
        .filter(Boolean)
        .join('  \u00b7  ') || 'Not known'
    );
  }
  function pair() {
    pairText = 'Press "Yes" in the question on this TV';
    renderSettings();
    luna(SERVICE + 'amadiPair', {}, function (r) {
      if (r && r.returnValue === true && r.key) {
        save('amadi.remote', r.key);
        pairText = '';
        powerOnVolume();
      } else pairText = 'Not allowed. Press OK to try again';
      if (mode === 'settings') renderSettings();
    });
  }
  function renderSettings() {
    rows = [
      numberRow('Room number', 'room', 'Not set', '', function () {
        guestStatus = 'Checking\u2026';
        emptyBefore = false;
        updateWords();
        refreshGuest().then(renderSettings);
        syncRoom();
      }),
      {
        label: 'Guest',
        value: guestStatus,
        act: function () {
          guestStatus = 'Checking\u2026';
          refreshGuest().then(renderSettings);
        }
      },
      {
        label: 'Allow volume and turning off',
        value:
          pairText ||
          (remoteState === 'ready'
            ? 'Allowed'
            : load('amadi.remote', '')
              ? 'Connecting\u2026'
              : 'Not allowed yet. Press OK'),
        act: pair
      },
      numberRow('Volume at power-on', 'startVolume', 'Off'),
      numberRow(
        'Quiet hours volume limit (10 PM to 7 AM)',
        'quietLimit',
        'Off'
      ),
      numberRow(
        'Turn off after no button for',
        'offMinutes',
        'Never',
        ' minutes',
        touch
      ),
      {
        label: 'Show the welcome screen',
        value: 'or press 0000',
        act: function () {
          settingsEl.hidden = true;
          showWelcome();
        }
      },
      {
        label: 'Open Clean Your TV settings',
        value: '',
        act: hideAmadi
      },
      {
        label: 'Kill launcher (go to LG Home)',
        value: killArmed ? 'Press OK again to confirm' : '',
        act: function () {
          if (!killArmed) {
            killArmed = true;
            return;
          }
          killLauncher();
        }
      },
      { label: 'Close', value: '', act: closeSettings }
    ];
    if (mode !== 'settings') return;
    settingsEl.innerHTML = '';
    settingsEl.appendChild(el('h1', '', 'Amadi settings'));
    rows.forEach(function (r, i) {
      var row = el('div', 'amadi-row' + (i === rowFocus ? ' amadi-focus' : ''));
      row.appendChild(el('span', '', r.label));
      row.appendChild(el('span', 'amadi-value', r.value));
      settingsEl.appendChild(row);
    });
    settingsEl.appendChild(
      el(
        'div',
        'amadi-hint',
        editing
          ? 'Type the number with the number keys, then press OK. Back deletes.'
          : 'To change a number: press OK, type it, press OK. Empty means off.'
      )
    );
    var facts = el('div', 'amadi-facts');
    [
      ['Network', networkText()],
      ['MAC address', macText()],
      ['TVs tab', tvStatus || 'Not checked yet'],
      ['Build', BUILD]
    ].forEach(function (f) {
      var line = el('div');
      line.appendChild(el('b', '', f[0]));
      line.appendChild(doc.createTextNode(f[1]));
      facts.appendChild(line);
    });
    settingsEl.appendChild(facts);
  }
  function settingsKey(key) {
    if (editing) {
      if (key >= 48 && key <= 57)
        editing.text = (editing.text + (key - 48)).slice(0, 6);
      else if (key === KEY_BACK || key === KEY_ESC) {
        if (editing.text.length) editing.text = editing.text.slice(0, -1);
        else editing = null;
      } else if (key === KEY_OK) rows[rowFocus].act();
      renderSettings();
      return;
    }
    if (key === 38 || key === 40) killArmed = false;
    if (key === 38) rowFocus = Math.max(0, rowFocus - 1);
    else if (key === 40) rowFocus = Math.min(rows.length - 1, rowFocus + 1);
    else if (key === KEY_OK) {
      rows[rowFocus].act();
      if (mode !== 'settings') return;
    } else if (key === KEY_BACK || key === KEY_ESC) {
      closeSettings();
      return;
    }
    renderSettings();
  }
  // Hands the screen to Clean Your TV until the launcher is opened again (Home).
  function hideAmadi() {
    mode = 'off';
    settingsEl.hidden = true;
    amadi.hidden = true;
    clearPoster();
  }

  // ---------------------------------------------------------------- keys
  var heldKey = null,
    armedAfter = 0,
    codeBuffer = '',
    codeTimer = null;
  function swallow(event) {
    event.preventDefault();
    event.stopPropagation();
    if (event.stopImmediatePropagation) event.stopImmediatePropagation();
  }
  // Key releases and key presses never reach the Clean Your TV screen underneath either.
  function onKeyOther(event) {
    if (mode === 'off') return;
    if (event.type === 'keyup' && event.keyCode === heldKey) heldKey = null;
    swallow(event);
  }
  // Pointer (Magic Remote) clicks: dismiss the welcome; never reach the screen underneath.
  function onPointer(event) {
    if (mode === 'off') return;
    // No preventDefault on mousedown: it would stop the page from taking keyboard focus.
    if (event.type !== 'mousedown') event.preventDefault();
    event.stopPropagation();
    if (event.stopImmediatePropagation) event.stopImmediatePropagation();
    touch();
    if (event.type !== 'click') return;
    if (offOn) return cancelOff();
    if (mode === 'welcome') {
      armedAfter = Date.now() + 700;
      goHome();
    }
  }
  function onKey(event) {
    if (mode === 'off') return;
    var key = event.keyCode;
    swallow(event);
    touch();
    if (offOn) {
      // This press only keeps the TV on.
      heldKey = key;
      cancelOff();
      return;
    }
    if (mode === 'start') return;
    if (event.repeat && mode === 'welcome') return;
    if (mode === 'notice') {
      if (key === KEY_BACK || key === KEY_ESC) endNotice();
      return;
    }
    if (mode === 'settings') {
      settingsKey(key);
      return;
    }
    // Codes, from the welcome or the home screen: only the last numbers count.
    if (key >= 48 && key <= 57 && !event.repeat) {
      codeBuffer = (codeBuffer + (key - 48)).slice(-4);
      clearTimeout(codeTimer);
      codeTimer = setTimeout(function () {
        codeBuffer = '';
      }, 4000);
      if (/580$/.test(codeBuffer)) {
        codeBuffer = '';
        // The breeze gives way.
        if (revealAt !== null) {
          revealAt = null;
          drawPhoto(1000, 1);
          redraw();
        }
        if (mode === 'welcome') {
          mode = 'home';
          drawPhoto(1000, 1);
          redraw();
        }
        openSettings();
        return;
      }
      if (codeBuffer === '0000') {
        codeBuffer = '';
        showWelcome();
        return;
      }
    }
    if (mode === 'welcome') {
      // The button that dismisses the welcome must not also open the app under focus:
      // ignore it (and its auto-repeat) until it has been released, plus a short pause.
      armedAfter = Date.now() + 700;
      heldKey = key;
      goHome();
      return;
    }
    if (key === heldKey || Date.now() < armedAfter) return;
    if (key === 37) focusTile(focused - 1);
    else if (key === 39) focusTile(focused + 1);
    else if (key === KEY_OK && !event.repeat) launch(tiles[focused]);
  }

  // ---------------------------------------------------------------- in front or behind an app
  function inFront() {
    var state = doc.body.getAttribute('data-home-presentation');
    var hidden = root.HomePageVisibility
      ? root.HomePageVisibility.isHidden()
      : doc.hidden;
    return !hidden && state !== 'closed' && state !== 'overlay';
  }
  function look() {
    var is = inFront();
    if (is === front) return;
    front = is;
    pushConfig();
    if (!front) {
      // An app is in front: nothing of ours plays, moves or keeps memory it doesn't need.
      if (offOn) cancelOff();
      if (card) hideCard();
      if (glideAt !== null) {
        glideAt = null;
        scene.glide = null;
      }
      if (shown || top) clearPoster();
      return;
    }
    touch();
    if (mode === 'notice') endNotice();
    if (mode === 'off') goHome();
    if (mode === 'start') return tryIntro();
    redraw();
    updateWords();
    updatePromos();
    refreshGuest();
    syncRoom();
    if (now() - promoAsked > 60000) refreshPromos();
  }
  function onLaunch(event) {
    var p = event && event.detail;
    try {
      if (typeof p === 'string') p = JSON.parse(p);
      if (!p)
        p = JSON.parse(
          (root.webOSSystem || root.PalmSystem).launchParams || '{}'
        );
    } catch (_) {
      p = {};
    }
    if (mode === 'notice') endNotice();
    if (mode === 'off') goHome();
    // The TV was switched on again.
    if (p && p.reason === 'wake' && mode !== 'start') {
      powerOnVolume();
      showWelcome();
    }
    setTimeout(look, 0);
  }

  // ---------------------------------------------------------------- start
  function start() {
    if (amadi) return;
    build();
    intro = new S.Intro(introEl);
    intro.draw(0);
    look();
    startService();
    watchNetwork();
    refreshWeather();
    resolveDock();
    luna(
      'luna://com.webos.service.tv.systemproperty/getSystemInfo',
      { keys: ['modelName'] },
      function (r) {
        if (r && r.modelName) model = String(r.modelName);
      }
    );
    // The words are drawn with our fonts: these must be in first.
    var parts = 3;
    function ready() {
      if (--parts) return;
      prepared = true;
      updateWords();
      drawPhoto(0, S.INTRO.photo(0));
      tryIntro();
    }
    var fontsIn = false;
    function fonts() {
      if (fontsIn) return;
      fontsIn = true;
      ready();
    }
    if (doc.fonts && doc.fonts.load)
      root.Promise.all(
        [
          '96px "Amadi Serif"',
          'italic 96px "Amadi Serif"',
          '300 150px "Amadi Sans"',
          '36px "Amadi Sans"',
          '500 36px "Amadi Sans"'
        ].map(function (f) {
          return doc.fonts.load(f);
        })
      ).then(fonts, fonts);
    setTimeout(fonts, 4000);
    loadArt(ready);
    loadWall(0, ready);

    refreshGuest();
    // Every TV asks at its own moment, so they don't all read the sheet at once.
    setTimeout(function () {
      refreshGuest();
      setInterval(refreshGuest, 120000);
    }, Math.random() * 120000);
    promoTimer = setTimeout(refreshPromos, 2000 + Math.random() * 18000);
    setInterval(function () {
      scale();
      look();
    }, 1000);
    setInterval(function () {
      updateWords();
      checkMessages();
      updatePromos();
      pushConfig();
    }, 5000);
    setInterval(checkIdle, 20000);
    setInterval(nextPhoto, WALL_INTERVAL);
    setInterval(syncRoom, 15 * 60000);
    setInterval(refreshWeather, 30 * 60000);
    // The app list arrives a little after start; keep matching the dock to it.
    var tries = 0;
    var poll = setInterval(function () {
      resolveDock();
      if (++tries > 30) {
        clearInterval(poll);
        setInterval(resolveDock, 60000);
      }
    }, 2000);
    root.addEventListener('keydown', onKey, true);
    root.addEventListener('keyup', onKeyOther, true);
    root.addEventListener('keypress', onKeyOther, true);
    ['click', 'mousedown', 'mouseup', 'dblclick'].forEach(function (type) {
      root.addEventListener(type, onPointer, true);
    });
    if (root.HomePageVisibility) root.HomePageVisibility.onChange(look);
    if (root.MutationObserver)
      new root.MutationObserver(look).observe(doc.body, {
        attributes: true,
        attributeFilter: ['data-home-presentation']
      });
    doc.addEventListener('webOSLaunch', onLaunch);
    doc.addEventListener('webOSRelaunch', onLaunch);
    // Another copy of this page saved a new room number: show it and look up its guest.
    root.addEventListener('storage', function (e) {
      if (e.key === KEY) {
        updateWords();
        refreshGuest();
        pushConfig();
      }
    });
  }
  root.AmadiHome = {
    showWelcome: function () {
      if (amadi) showWelcome();
    },
    goHome: function () {
      if (amadi) goHome();
    },
    showCard: function (kind) {
      if (amadi) showCard(kind);
    },
    wifiPassword: wifiPassword,
    sunset: sunset
  };
  if (doc.readyState === 'loading')
    doc.addEventListener('DOMContentLoaded', start);
  else start();
})(window);
