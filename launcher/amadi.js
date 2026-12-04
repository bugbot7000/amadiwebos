/* Amadi Beach Front Resort home screen for Clean Your TV (webOS).
 * Drawn over the Clean Your TV launcher: welcome screen with the guest's name on a
 * blurred photo, then (any button) the home screen with clock, weather, room number,
 * rotating info line and a five-app dock. Staff settings: press 2580.
 * Same behaviour and sheet as the Amadi Android launcher (bugbot7000/tvLauncher). */
(function (root) {
  'use strict';
  var doc = root.document;

  // ---------------------------------------------------------------- settings
  var DEFAULTS = {
    room: '',
    guestUrl:
      'https://script.google.com/macros/s/AKfycbwDiQi-qombK52wT1SsEUHcg_MLTn3O0540AVdUyKMLUo3myMhYRhOAbVhTBQSs6dAlwg/exec?tv=1',
    checkout: '11:00',
    lat: '15.55',
    lon: '73.75',
    breakfast: '8:30 to 10:30 AM',
    housekeeping: 'Until 5 PM'
  };
  var KEY = 'amadi.settings';
  var settings = load(KEY, {});
  function get(name) {
    return settings[name] !== undefined ? settings[name] : DEFAULTS[name];
  }
  function set(name, value) {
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

  var RESORT = 'Amadi Beach Front Resort';
  var WALLPAPERS = [1, 2, 3, 4, 5, 6, 7].map(function (n) {
    return 'amadi/wallpapers/Wall_' + n;
  });
  var WALL_INTERVAL = 60000;
  // Dock: these apps only, in this order. Matched by the app's name on the TV, then by
  // its usual webOS app ID.
  var DOCK = [
    { label: 'Netflix', icon: 'amadi/icons/netflix.png', names: ['netflix'], ids: ['netflix'] },
    { label: 'YouTube', icon: 'amadi/icons/youtube.png', names: ['youtube'], ids: ['youtube.leanback.v4'] },
    { label: 'Prime Video', icon: 'amadi/icons/primevideo.png', names: ['prime video', 'amazon prime'], ids: ['amazon'] },
    { label: 'Apple TV', icon: 'amadi/icons/appletv.png', names: ['apple tv'], ids: ['com.apple.appletv'] },
    { label: 'LG Channels', icon: 'amadi/icons/lgchannels.png', names: ['lg channels'], ids: ['com.webos.app.lgchannels'] }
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
      if (h === 'room' || h === 'room number' || h === 'room no') roomCols.push(i);
    });
    if (!roomCols.length) roomCols.push(0);
    var cIn = -1,
      cOut = -1;
    header.forEach(function (h, i) {
      if (cIn < 0 && (h.indexOf('check-in') >= 0 || h.indexOf('checkin') >= 0)) cIn = i;
      if (cOut < 0 && (h.indexOf('check-out') >= 0 || h.indexOf('checkout') >= 0)) cOut = i;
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
          var end = new Date(dOut.getFullYear(), dOut.getMonth(), dOut.getDate(), outH, outM);
          if (now < dIn || now >= end) continue;
        }
        return titleCase(name);
      }
    }
    return '';
  }

  // ---------------------------------------------------------------- build the screen
  var amadi, photoA, photoB, front, dearEl, roomEl, welcomeEl, timeEl, ampmEl, dateEl, weatherEl;
  var tickerText, tickerIcon, tickerMsg, tickerDots, dockEl, settingsEl, pressEl, noticeEl, noticeTitle, noticeTimer = null;
  var tiles = [],
    focused = 0,
    mode = 'welcome', // welcome | home | settings | notice | off
    wallIndex = 0,
    guest = load('amadi.guest', { room: '', name: '' }),
    ticker = load('amadi.ticker', []),
    tickerIndex = 0,
    codeBuffer = '',
    codeTimer = null;

  function photoSlot() {
    var slot = el('div', 'amadi-photo');
    slot.appendChild(el('img', 'amadi-sharp'));
    slot.appendChild(el('img', 'amadi-blur'));
    return slot;
  }
  function setPhoto(slot, index) {
    var base = WALLPAPERS[index % WALLPAPERS.length];
    slot.children[0].src = base + '.jpg';
    slot.children[1].src = base + '_blur.jpg';
  }

  function build() {
    amadi = el('div');
    amadi.id = 'amadi';
    photoA = photoSlot();
    photoB = photoSlot();
    photoB.style.opacity = '0';
    amadi.appendChild(photoA);
    amadi.appendChild(photoB);
    front = photoA;
    setPhoto(photoA, wallIndex);
    amadi.appendChild(el('div', 'amadi-tint'));
    amadi.appendChild(el('div', 'amadi-scrim-top'));
    amadi.appendChild(el('div', 'amadi-scrim-bottom'));

    var clock = el('div', 'amadi-clock amadi-ui');
    var timeRow = el('div');
    timeEl = el('span', 'amadi-time');
    ampmEl = el('span', 'amadi-ampm');
    timeRow.appendChild(timeEl);
    timeRow.appendChild(ampmEl);
    clock.appendChild(timeRow);
    dateEl = el('div', 'amadi-date');
    weatherEl = el('div', 'amadi-weather');
    clock.appendChild(dateEl);
    clock.appendChild(weatherEl);
    amadi.appendChild(clock);

    dearEl = el('div', 'amadi-line amadi-dear');
    roomEl = el('div', 'amadi-line amadi-room');
    welcomeEl = el('div', 'amadi-welcome');
    amadi.appendChild(welcomeEl);
    amadi.appendChild(dearEl);
    amadi.appendChild(roomEl);

    var tick = el('div', 'amadi-ticker amadi-ui');
    tickerText = el('div', 'amadi-ticker-text');
    tickerIcon = el('span', 'amadi-ticker-icon');
    tickerMsg = el('span', 'amadi-ticker-msg');
    tickerText.appendChild(tickerIcon);
    tickerText.appendChild(tickerMsg);
    tickerDots = el('div', 'amadi-ticker-dots');
    tick.appendChild(tickerText);
    tick.appendChild(tickerDots);
    amadi.appendChild(tick);

    dockEl = el('div', 'amadi-dock amadi-ui');
    DOCK.forEach(function (slot) {
      var t = el('div', 'amadi-tile amadi-missing');
      tileFace(t, slot);
      dockEl.appendChild(t);
      tiles.push({ slot: slot, el: t, app: null });
    });
    amadi.appendChild(dockEl);

    pressEl = el('div', 'amadi-press', 'Press any button to continue');
    amadi.appendChild(pressEl);

    noticeEl = el('div', 'amadi-notice');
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
    noticeEl.appendChild(el('div', 'amadi-notice-text',
      'Watch your favourite content by signing in to your account. Please remember to sign out before you check out.'));
    amadi.appendChild(noticeEl);

    settingsEl = el('div', 'amadi-settings');
    settingsEl.hidden = true;
    amadi.appendChild(settingsEl);

    doc.body.appendChild(amadi);
    scale();
    root.addEventListener('resize', scale);
  }
  function scale() {
    var s = Math.min((root.innerWidth || 1920) / 1920, (root.innerHeight || 1080) / 1080);
    amadi.style.transform = 'scale(' + s + ')';
    amadi.style.webkitTransform = amadi.style.transform;
  }

  // ---------------------------------------------------------------- greeting
  function renderGreeting() {
    var room = get('room');
    var name = guest && guest.room === room ? guest.name : '';
    dearEl.textContent = name ? 'Dear ' + name + ',' : '';
    dearEl.style.display = name ? '' : 'none';
    roomEl.textContent = room ? 'Room ' + room : '';
    // Home spot: name on the first line, room under it (room alone when nobody is in).
    roomEl.style.top = name ? '128px' : '60px';
    welcomeEl.textContent = 'Welcome to ' + RESORT;
    placeGreeting();
  }
  // Moves the name line to the centre (enlarged) for the welcome; at home it sits top right.
  function placeGreeting() {
    var big = 1.45;
    var w = dearEl.offsetWidth || 0;
    var name = dearEl.style.display !== 'none' && dearEl.textContent;
    // Welcome layout: name centred around y=470, welcome line under it.
    welcomeEl.style.top = name ? '590px' : '490px';
    if (mode === 'welcome' && name) {
      var dx = 960 - (1920 - 72 - (w * big) / 2);
      var dy = 450 - 52;
      dearEl.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + big + ')';
    } else {
      dearEl.style.transform = 'none';
    }
  }

  // ---------------------------------------------------------------- clock, weather, photos, ticker
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
    'September', 'October', 'November', 'December'];
  function two(n) {
    return (n < 10 ? '0' : '') + n;
  }
  var counting = false;
  function tickClock() {
    var d = new Date();
    var h = d.getHours() % 12 || 12;
    var m = d.getMinutes();
    if (!counting) timeEl.textContent = two(h) + ':' + two(m);
    ampmEl.textContent = d.getHours() < 12 ? 'AM' : 'PM';
    dateEl.textContent = DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
  }
  function describe(c) {
    if (c === 0) return 'Clear';
    if (c <= 2) return 'Partly cloudy';
    if (c === 3) return 'Cloudy';
    if (c === 45 || c === 48) return 'Fog';
    if (c >= 51 && c <= 57) return 'Drizzle';
    if (c >= 61 && c <= 67) return 'Rain';
    if (c >= 80 && c <= 82) return 'Showers';
    if (c >= 95) return 'Thunderstorm';
    return '';
  }
  // Browser preview (no internet access there): sample weather and guest.
  var PREVIEW = root.AMADI_PREVIEW || null;
  function refreshWeather() {
    if (PREVIEW) {
      weatherEl.textContent = PREVIEW.weather || '';
      return;
    }
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + encodeURIComponent(get('lat')) +
      '&longitude=' + encodeURIComponent(get('lon')) + '&current=temperature_2m,weather_code&timezone=auto';
    fetchText(url).then(function (t) {
      var c = JSON.parse(t).current;
      if (!c) return;
      weatherEl.textContent = Math.round(c.temperature_2m) + '°C  ' + describe(c.weather_code);
    }, function () {});
  }
  function nextPhoto() {
    if (doc.hidden || mode === 'off') return;
    wallIndex = (wallIndex + 1) % WALLPAPERS.length;
    var back = front === photoA ? photoB : photoA;
    var img = back.children[0];
    var done = false;
    var fallback = null;
    var show = function () {
      if (done) return;
      done = true;
      clearTimeout(fallback);
      img.onload = img.onerror = null;
      back.style.opacity = '1';
      front.style.opacity = '0';
      // Keep the new photo on top while the old one fades out.
      amadi.insertBefore(front, back);
      front = back;
    };
    // Handlers go on before the new src. On the TV's old engine a photo that is already
    // cached (every photo after the first round) can finish loading without a load event
    // reaching a handler added afterwards, which stopped the rotation after one round.
    img.onload = show;
    img.onerror = function () {
      // A photo that will not load is skipped; the current one stays until the next turn.
      done = true;
      clearTimeout(fallback);
      img.onload = img.onerror = null;
    };
    setPhoto(back, wallIndex);
    if (img.complete) show();
    else fallback = setTimeout(show, 5000);
  }
  function defaultTicker() {
    return [
      'Breakfast is served ' + get('breakfast'),
      'Housekeeping is available ' + String(get('housekeeping')).toLowerCase(),
      'Checkout is at 11 AM',
      'Dial 99 for the front desk and 77 for the restaurant'
    ];
  }
  // Material icons (Apache 2.0), chosen by the tip's words, as on the Android launcher.
  var TIP_ICONS = { "free_breakfast": "M4 19h16v2H4zM20 3H4v10c0 2.21 1.79 4 4 4h6c2.21 0 4-1.79 4-4v-3h2c1.11 0 2-.9 2-2V5c0-1.11-.89-2-2-2zm-4 10c0 1.1-.9 2-2 2H8c-1.1 0-2-.9-2-2V5h10v8zm4-5h-2V5h2v3z", "cleaning_services": "M16,11h-1V3c0-1.1-0.9-2-2-2h-2C9.9,1,9,1.9,9,3v8H8c-2.76,0-5,2.24-5,5v7h18v-7C21,13.24,18.76,11,16,11z M11,3h2v8h-2V3 z M19,21h-2v-3c0-0.55-0.45-1-1-1s-1,0.45-1,1v3h-2v-3c0-0.55-0.45-1-1-1s-1,0.45-1,1v3H9v-3c0-0.55-0.45-1-1-1s-1,0.45-1,1v3H5 v-5c0-1.65,1.35-3,3-3h8c1.65,0,3,1.35,3,3V21z", "logout": "M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z", "phone": "M6.54 5c.06.89.21 1.76.45 2.59l-1.2 1.2c-.41-1.2-.67-2.47-.76-3.79h1.51m9.86 12.02c.85.24 1.72.39 2.6.45v1.49c-1.32-.09-2.59-.35-3.8-.75l1.2-1.19M7.5 3H4c-.55 0-1 .45-1 1 0 9.39 7.61 17 17 17 .55 0 1-.45 1-1v-3.49c0-.55-.45-1-1-1-1.24 0-2.45-.2-3.57-.57-.1-.04-.21-.05-.31-.05-.26 0-.51.1-.71.29l-2.2 2.2c-2.83-1.45-5.15-3.76-6.59-6.59l2.2-2.2c.28-.28.36-.67.25-1.02C8.7 6.45 8.5 5.25 8.5 4c0-.55-.45-1-1-1z", "wifi": "M1 9l2 2c4.97-4.97 13.03-4.97 18 0l2-2C16.93 2.93 7.08 2.93 1 9zm8 8l3 3 3-3c-1.65-1.66-4.34-1.66-6 0zm-4-4l2 2c2.76-2.76 7.24-2.76 10 0l2-2C15.14 9.14 8.87 9.14 5 13z", "beach_access": "M21 19.57l-1.427 1.428-6.442-6.442 1.43-1.428zM13.12 3c-2.58 0-5.16.98-7.14 2.95l-.01.01c-3.95 3.95-3.95 10.36 0 14.31l14.3-14.31C18.3 3.99 15.71 3 13.12 3zM6.14 17.27C5.4 16.03 5 14.61 5 13.12c0-.93.16-1.82.46-2.67.19 1.91.89 3.79 2.07 5.44l-1.39 1.38zm2.84-2.84C7.63 12.38 7.12 9.93 7.6 7.6c.58-.12 1.16-.18 1.75-.18 1.8 0 3.55.55 5.08 1.56l-5.45 5.45zm1.47-8.97c.85-.3 1.74-.46 2.67-.46 1.49 0 2.91.4 4.15 1.14l-1.39 1.39c-1.65-1.18-3.52-1.88-5.43-2.07z", "info": "M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z" };
  function tipIcon(m) {
    var t = m.toLowerCase();
    var has = function (w) { return t.indexOf(w) >= 0; };
    if (has('breakfast') || has('lunch') || has('dinner') || has('restaurant menu')) return TIP_ICONS.free_breakfast;
    if (has('housekeeping') || has('clean')) return TIP_ICONS.cleaning_services;
    if (has('checkout') || has('check-out') || has('check out')) return TIP_ICONS.logout;
    if (has('dial') || has('call') || has('phone')) return TIP_ICONS.phone;
    if (has('wifi') || has('wi-fi')) return TIP_ICONS.wifi;
    if (has('pool') || has('beach')) return TIP_ICONS.beach_access;
    return TIP_ICONS.info;
  }
  function showTicker() {
    var list = ticker.length ? ticker : defaultTicker();
    tickerIndex = tickerIndex % list.length;
    tickerText.style.opacity = '0';
    setTimeout(function () {
      var i = tickerIndex % list.length;
      tickerIcon.innerHTML = '<svg viewBox="0 0 24 24"><path d="' + tipIcon(list[i]) + '"/></svg>';
      tickerMsg.textContent = list[i];
      var dots = '';
      if (list.length > 1)
        for (var d = 0; d < list.length; d++) dots += '<i' + (d === i ? ' class="on"' : '') + '></i>';
      tickerDots.innerHTML = dots;
      tickerText.style.opacity = '1';
      tickerIndex = i + 1;
    }, 700);
  }
  function tickerUrl() {
    var u = get('guestUrl');
    if (!u) return '';
    return u.replace(/([?&])tv=1(&|$)/, '$1').replace(/[?&]$/, '') + (u.indexOf('?') >= 0 ? '&' : '?') + 'tickr=1';
  }

  // ---------------------------------------------------------------- guest
  var guestStatus = 'Not checked yet';
  function refreshGuest() {
    var room = get('room');
    if (PREVIEW) {
      guest = { room: room, name: room ? PREVIEW.guest || '' : '' };
      guestStatus = 'Preview: ' + (guest.name || 'no guest');
      renderGreeting();
      return Promise.resolve();
    }
    if (!room) {
      guestStatus = 'Room number not set';
      renderGreeting();
      return Promise.resolve();
    }
    return fetchText(get('guestUrl')).then(function (t) {
      if (/^\s*</.test(t)) {
        guestStatus = 'Sheet not readable';
        return;
      }
      var name = pickGuest(parseCsv(t), room, new Date(), get('checkout'));
      guest = { room: room, name: name };
      save('amadi.guest', guest);
      guestStatus = name ? 'OK: ' + name : 'OK: no guest in room ' + room;
      renderGreeting();
    }, function (e) {
      guestStatus = 'Offline (' + e.message + ')';
    });
  }
  function refreshTicker() {
    if (PREVIEW) return;
    var url = tickerUrl();
    if (!url) return;
    fetchText(url).then(function (t) {
      if (/^\s*</.test(t)) return;
      var list = parseCsv(t)
        .slice(1)
        .map(function (r) {
          return String(r[0] || '').trim();
        })
        .filter(Boolean);
      if (list.length) {
        ticker = list;
        save('amadi.ticker', list);
      }
    }, function () {});
  }

  // ---------------------------------------------------------------- dock
  function allApps() {
    var lib = root.AmadiAppLibrary;
    var out = [];
    try {
      if (lib) out = out.concat(lib.visible() || [], lib.available() || []);
    } catch (_) {}
    if (!out.length && root.TV_APPS && root.TV_APPS.apps) out = root.TV_APPS.apps;
    return out.filter(function (a) {
      return a && a.id && !a.input;
    });
  }
  // Amadi's own 512x360 tile artwork, filling the tile; the name if the file is missing.
  function tileFace(t, slot) {
    var img = el('img');
    img.alt = slot.label;
    img.onerror = function () {
      t.innerHTML = '';
      t.appendChild(el('span', '', slot.label));
    };
    img.src = slot.icon;
    t.appendChild(img);
  }
  function resolveDock() {
    var apps = allApps();
    tiles.forEach(function (t) {
      var found = null;
      apps.forEach(function (a) {
        var title = String(a.title || '').toLowerCase();
        if (!found && t.slot.names.some(function (n) { return title.indexOf(n) >= 0; })) found = a;
      });
      apps.forEach(function (a) {
        if (!found && t.slot.ids.indexOf(a.id) >= 0) found = a;
      });
      // The tile shows Amadi's own artwork; the TV's app is only needed to launch it.
      if (found) t.app = found;
      t.el.classList.toggle('amadi-missing', !t.app);
    });
  }
  function focusTile(i) {
    focused = Math.max(0, Math.min(tiles.length - 1, i));
    tiles.forEach(function (t, k) {
      t.el.classList.toggle('amadi-focus', k === focused && mode === 'home');
    });
  }
  // Shows "Opening <app>" with the sign-in notice for 5 seconds, then starts the app.
  function launch(t) {
    if (mode === 'notice') return;
    mode = 'notice';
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
    if (mode === 'notice') mode = 'home';
  }
  function startApp(t) {
    var id = t.app ? t.app.id : t.slot.ids[0];
    luna('luna://com.webos.applicationManager/launch', { id: id, params: {} }, function (r) {
      if (r.returnValue === false && root.HomeAppControls && root.HomeAppControls.launch)
        root.HomeAppControls.launch(id, t.slot.label);
    });
  }

  // ---------------------------------------------------------------- welcome -> home
  function showWelcome() {
    mode = 'welcome';
    amadi.hidden = false;
    settingsEl.hidden = true;
    amadi.classList.remove('amadi-home');
    focusTile(focused);
    renderGreeting();
    // Open the sharp photo now so the change to home doesn't wait for it.
    var pre = new Image();
    pre.src = WALLPAPERS[wallIndex] + '.jpg';
  }
  // Clock digits count up from 00:00 to the time while the clock glides in (as on Android).
  var countTimer = null;
  function countUp() {
    var d = new Date();
    var H = d.getHours() % 12 || 12,
      M = d.getMinutes();
    var startAt = Date.now() + 450,
      dur = 1500;
    counting = true;
    timeEl.textContent = '00:00';
    ampmEl.style.opacity = '0';
    clearInterval(countTimer);
    countTimer = setInterval(function () {
      var t = (Date.now() - startAt) / dur;
      if (t < 0) return;
      if (t >= 1) {
        clearInterval(countTimer);
        counting = false;
        ampmEl.style.opacity = '';
        tickClock();
        return;
      }
      var v = 1 - Math.pow(1 - t, 3);
      timeEl.textContent = two(Math.round(H * v)) + ':' + two(Math.round(M * v));
      ampmEl.style.opacity = String(v);
    }, 33);
  }
  var introTimer = null;
  function goHome() {
    var fromWelcome = !amadi.classList.contains('amadi-home');
    mode = 'home';
    amadi.hidden = false;
    settingsEl.hidden = true;
    if (fromWelcome) {
      amadi.classList.add('amadi-intro');
      clearTimeout(introTimer);
      introTimer = setTimeout(function () { amadi.classList.remove('amadi-intro'); }, 2200);
      countUp();
    }
    amadi.classList.add('amadi-home');
    placeGreeting();
    focusTile(0);
  }

  // ---------------------------------------------------------------- staff settings
  var rows = [],
    rowFocus = 0,
    editingRoom = null;
  function openSettings() {
    mode = 'settings';
    rowFocus = 0;
    editingRoom = null;
    settingsEl.hidden = false;
    renderSettings();
  }
  function closeSettings() {
    settingsEl.hidden = true;
    goHome();
  }
  function renderSettings() {
    rows = [
      { label: 'Room number', value: editingRoom !== null ? editingRoom + '_' : get('room') || 'Not set', act: function () {
        if (editingRoom === null) editingRoom = '';
        else {
          set('room', editingRoom);
          editingRoom = null;
          guestStatus = 'Checking…';
          refreshGuest().then(renderSettings);
        }
      } },
      { label: 'Guest', value: guestStatus + (guest && guest.name && guest.room === get('room') ? '' : ''), act: function () {
        guestStatus = 'Checking…';
        renderSettings();
        refreshGuest().then(function () { refreshTicker(); renderSettings(); });
      } },
      { label: 'Show the welcome screen', value: '', act: function () { settingsEl.hidden = true; showWelcome(); } },
      { label: 'Open Clean Your TV settings', value: '', act: function () { hideAmadi(); } },
      { label: 'Close', value: '', act: closeSettings }
    ];
    settingsEl.innerHTML = '';
    settingsEl.appendChild(el('h1', '', 'Amadi settings'));
    rows.forEach(function (r, i) {
      var row = el('div', 'amadi-row' + (i === rowFocus ? ' amadi-focus' : ''));
      row.appendChild(el('span', '', r.label));
      row.appendChild(el('span', 'amadi-value', r.value));
      settingsEl.appendChild(row);
    });
    settingsEl.appendChild(el('div', 'amadi-hint', editingRoom !== null
      ? 'Type the room number with the number keys, then press OK. Back deletes.'
      : 'Room number: select it, press OK, type the number, press OK. Guest: press OK to check the sheet now.'));
  }
  function settingsKey(key) {
    if (editingRoom !== null) {
      if (key >= 48 && key <= 57) editingRoom = (editingRoom + (key - 48)).slice(0, 6);
      else if (key === KEY_BACK || key === KEY_ESC) {
        if (editingRoom.length) editingRoom = editingRoom.slice(0, -1);
        else editingRoom = null;
      } else if (key === KEY_OK) rows[0].act();
      renderSettings();
      return;
    }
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
    amadi.hidden = true;
  }

  // ---------------------------------------------------------------- keys
  var heldKey = null,
    armedAfter = 0;
  // Key releases and key presses never reach the Clean Your TV screen underneath either.
  function onKeyOther(event) {
    if (mode === 'off') return;
    if (event.type === 'keyup' && event.keyCode === heldKey) heldKey = null;
    event.preventDefault();
    event.stopPropagation();
    if (event.stopImmediatePropagation) event.stopImmediatePropagation();
  }
  // Pointer (Magic Remote) clicks: dismiss the welcome; never reach the screen underneath.
  function onPointer(event) {
    if (mode === 'off') return;
    // No preventDefault on mousedown: it would stop the page from taking keyboard focus.
    if (event.type !== 'mousedown') event.preventDefault();
    event.stopPropagation();
    if (event.stopImmediatePropagation) event.stopImmediatePropagation();
    if (event.type === 'click' && mode === 'welcome') {
      armedAfter = Date.now() + 700;
      goHome();
    }
  }
  function onKey(event) {
    if (mode === 'off') return;
    var key = event.keyCode;
    event.preventDefault();
    event.stopPropagation();
    if (event.stopImmediatePropagation) event.stopImmediatePropagation();
    if (event.repeat && mode === 'welcome') return;
    if (mode === 'notice') {
      if (key === KEY_BACK || key === KEY_ESC) endNotice();
      return;
    }
    if (mode === 'settings') {
      settingsKey(key);
      return;
    }
    // 2580 opens staff settings (from the welcome or the home screen).
    if (key >= 48 && key <= 57) {
      codeBuffer = (codeBuffer + (key - 48)).slice(-4);
      clearTimeout(codeTimer);
      codeTimer = setTimeout(function () { codeBuffer = ''; }, 3000);
      if (codeBuffer === '2580') {
        codeBuffer = '';
        openSettings();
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
    else if (key === KEY_OK) launch(tiles[focused]);
  }

  // ---------------------------------------------------------------- start
  function start() {
    if (amadi) return;
    build();
    tickClock();
    renderGreeting();
    showWelcome();
    showTicker();
    resolveDock();
    refreshGuest();
    refreshTicker();
    refreshWeather();
    setInterval(tickClock, 5000);
    setInterval(nextPhoto, WALL_INTERVAL);
    setInterval(showTicker, 8000);
    setInterval(refreshGuest, 15 * 60000);
    setInterval(refreshTicker, 15 * 60000);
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
    // Fonts change the name's width; place it again once they are in.
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(placeGreeting);
    root.addEventListener('keydown', onKey, true);
    root.addEventListener('keyup', onKeyOther, true);
    root.addEventListener('keypress', onKeyOther, true);
    ['click', 'mousedown', 'mouseup', 'dblclick'].forEach(function (type) {
      root.addEventListener(type, onPointer, true);
    });
    // Back to Amadi when the launcher is brought up again after "Open Clean Your TV settings".
    var reshow = function () {
      if (doc.hidden) return;
      if (mode === 'notice') endNotice();
      if (mode === 'off') goHome();
    };
    doc.addEventListener('visibilitychange', reshow);
    doc.addEventListener('webOSRelaunch', function () {
      if (mode === 'notice') endNotice();
      if (mode === 'off') goHome();
    });
  }
  root.AmadiHome = { showWelcome: function () { if (amadi) showWelcome(); }, goHome: function () { if (amadi) goHome(); } };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start);
  else start();
})(window);
