'use strict';
/* Amadi: what the home screen can't do by itself. While Home is alive it keeps one
 * subscription to "amadiRun" open; through it this service
 *  - keeps promos from the staff portal on the TV and serves them to Home (loopback only),
 *  - watches the TV's volume: volume at power-on, limit during quiet hours,
 *  - turns the TV off, and shows the short messages while an app is in front.
 * Volume and power go over the TV's own remote-app connection (SSAP) with a key of our
 * own, which staff allow once on the TV; the Helper's connection is not touched. */
var fs = require('fs'),
  os = require('os'),
  path = require('path');
var HOST = 'staff.amadi.in',
  NAME = /^[0-9a-f]{32}$/,
  KEEP_FREE = 300 * 1024 * 1024,
  WITHOUT_FREE = 150 * 1024 * 1024, // all promos together, when free space is unknown
  MANIFEST = {
    manifestVersion: 1,
    appVersion: '1.0',
    permissions: ['CONTROL_AUDIO', 'CONTROL_POWER']
  };

function addresses() {
  var out = [],
    all = os.networkInterfaces();
  Object.keys(all).forEach(function (name) {
    all[name].forEach(function (n) {
      if (
        !n.internal &&
        (n.family === 'IPv4' || n.family === 4) &&
        n.address.indexOf('169.254.') !== 0
      )
        out.push({
          name: name,
          ip: n.address,
          mac: String(n.mac || '').toUpperCase()
        });
    });
  });
  return out;
}
// Hardware addresses as the sheet's TVs tab has them. The kernel's list also has the one
// that is not connected right now.
function macs() {
  var out = { wifi: '', eth: '' },
    names = {};
  addresses().forEach(function (a) {
    names[a.name] = a.mac;
  });
  try {
    fs.readdirSync('/sys/class/net').forEach(function (name) {
      try {
        names[name] = fs
          .readFileSync('/sys/class/net/' + name + '/address', 'utf8')
          .trim()
          .toUpperCase();
      } catch (_) {}
    });
  } catch (_) {}
  Object.keys(names).forEach(function (name) {
    if (
      !/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(names[name]) ||
      names[name] === '00:00:00:00:00:00'
    )
      return;
    if (/^wlan0|^wlp|^mlan0/.test(name)) out.wifi = names[name];
    else if (/^eth0|^enp/.test(name)) out.eth = names[name];
  });
  return out;
}
function boot() {
  var id = '';
  try {
    id = fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
  } catch (_) {}
  return { id: id, uptime: Math.round(os.uptime()) };
}
// Minutes after midnight on the TV's clock. Home tells the time zone.
function minutesNow(config, now) {
  return (
    (((Math.floor(now / 60000) - (config.zone || 0)) % 1440) + 1440) % 1440
  );
}
function quiet(config, now) {
  var a = config.quietStart,
    b = config.quietEnd,
    m = minutesNow(config, now);
  if (
    typeof config.quietLimit !== 'number' ||
    typeof a !== 'number' ||
    typeof b !== 'number' ||
    a === b
  )
    return false;
  if (now < 1767225600000) return false; // TV clock not set yet
  return a < b ? m >= a && m < b : m >= a || m < b;
}

// ------------------------------------------------------------------ SSAP
function createRemote(options) {
  var WebSocket = options.WebSocket || require('./websocket'),
    socket = null,
    ready = false,
    key = '',
    wanted = false,
    retry = null,
    tries = 0,
    pending = [],
    pairing = null,
    sequence = 0,
    state = 'off'; // off, connecting, ready, refused
  function report(next) {
    if (state === next) return;
    state = next;
    options.onState(next);
  }
  function drop() {
    var s = socket;
    socket = null;
    ready = false;
    if (s)
      try {
        s.terminate();
      } catch (_) {}
  }
  function again() {
    clearTimeout(retry);
    if (!wanted || !key || state === 'refused') return;
    retry = setTimeout(
      connect,
      Math.min(60000, 2000 * Math.pow(2, Math.min(tries++, 5)))
    );
  }
  function send(message) {
    try {
      socket.send(JSON.stringify(message));
      return true;
    } catch (_) {
      return false;
    }
  }
  function endPairing(result) {
    var done = pairing;
    pairing = null;
    if (done) {
      clearTimeout(done.timer);
      done.reply(result);
    }
  }
  function connect() {
    clearTimeout(retry);
    drop();
    var list = (options.addresses || addresses)().map(function (a) {
        return a.ip;
      }),
      index = 0;
    report('connecting');
    (function next() {
      if (index >= list.length) {
        endPairing({ returnValue: false, reason: 'no-network' });
        if (key) again();
        else report('off');
        return;
      }
      var ip = list[index++],
        s,
        opened = false,
        registered = false,
        timer;
      function failed() {
        if (socket !== s) return;
        clearTimeout(timer);
        drop();
        if (!opened) return next();
        if (!registered) endPairing({ returnValue: false, reason: 'closed' });
        if (!key) report('off');
        else if (state !== 'refused') {
          report('connecting');
          again();
        }
      }
      try {
        s = new WebSocket('wss://' + ip + ':3001', {
          localAddress: ip,
          rejectUnauthorized: false, // the TV's own certificate, on the TV's own address
          handshakeTimeout: 2500,
          maxPayload: 1024 * 1024,
          perMessageDeflate: false
        });
      } catch (_) {
        return next();
      }
      socket = s;
      timer = setTimeout(failed, 3000);
      s.on('error', failed);
      s.on('close', failed);
      s.on('open', function () {
        if (socket !== s) return;
        clearTimeout(timer);
        opened = true;
        var payload = {
          forcePairing: false,
          pairingType: 'PROMPT',
          manifest: MANIFEST
        };
        if (key) payload['client-key'] = key;
        send({ id: 'register', type: 'register', payload: payload });
      });
      s.on('message', function (raw) {
        if (socket !== s) return;
        var m;
        try {
          m = JSON.parse(String(raw));
        } catch (_) {
          return;
        }
        var p = (m && m.payload) || {};
        if (m.id === 'register') {
          if (m.type === 'registered') {
            registered = true;
            ready = true;
            tries = 0;
            if (typeof p['client-key'] === 'string' && p['client-key'])
              key = p['client-key'];
            report('ready');
            endPairing({ returnValue: true, key: key });
            send({
              id: 'volume',
              type: 'subscribe',
              uri: 'ssap://audio/getVolume',
              payload: {}
            });
            pending.splice(0).forEach(function (q) {
              request(q.uri, q.payload, q.done);
            });
          } else if (m.type === 'error' || (p.pairingType && !pairing)) {
            // The key is not accepted (any more). Never ask a guest: staff do it in the menu.
            key = '';
            report('refused');
            endPairing({ returnValue: false, reason: 'refused' });
            drop();
          }
          return;
        }
        if (m.id === 'volume') {
          var v = p.volumeStatus || p;
          if (typeof v.volume === 'number')
            options.onVolume(v.volume, !!(v.muteStatus || v.muted || v.mute));
          return;
        }
        for (var i = 0; i < calls.length; i++)
          if (calls[i].id === m.id) {
            var call = calls.splice(i, 1)[0];
            clearTimeout(call.timer);
            call.done(m.type !== 'error' && p.returnValue !== false);
            return;
          }
      });
    })();
  }
  var calls = [];
  function request(uri, payload, done) {
    done = done || function () {};
    if (!ready) {
      if (!key) return done(false);
      var waiting = { uri: uri, payload: payload, done: done };
      pending.push(waiting);
      setTimeout(function () {
        var at = pending.indexOf(waiting);
        if (at < 0) return;
        pending.splice(at, 1);
        done(false);
      }, 60000);
      return;
    }
    var call = { id: 'amadi-' + ++sequence, done: done };
    call.timer = setTimeout(function () {
      var at = calls.indexOf(call);
      if (at >= 0) calls.splice(at, 1);
      done(false);
    }, 5000);
    calls.push(call);
    send({ id: call.id, type: 'request', uri: uri, payload: payload });
  }
  return {
    state: function () {
      return state;
    },
    start: function (saved) {
      wanted = true;
      if (typeof saved === 'string' && saved && saved !== key) {
        key = saved;
        state = 'off';
      }
      if (key && !socket && !ready) connect();
    },
    // Shows the TV's own question. Only when staff ask for it.
    pair: function (reply) {
      if (pairing) return reply({ returnValue: false, reason: 'busy' });
      wanted = true;
      key = '';
      state = 'off';
      pairing = { reply: reply };
      pairing.timer = setTimeout(function () {
        endPairing({ returnValue: false, reason: 'timeout' });
        drop();
        report('off');
      }, 60000);
      connect();
    },
    volume: function (value, done) {
      request('ssap://audio/setVolume', { volume: value }, done);
    },
    off: function (done) {
      request('ssap://system/turnOff', {}, done);
    },
    stop: function () {
      wanted = false;
      clearTimeout(retry);
      endPairing({ returnValue: false, reason: 'stopped' });
      drop();
      report('off');
    }
  };
}

// ------------------------------------------------------------------ promos
function createPromos(options) {
  var dir = options.dir,
    https = options.https || require('https'),
    http = require('http'),
    server = null,
    port = 0,
    secret = require('crypto').randomBytes(16).toString('hex'),
    ready = {},
    list = [],
    busy = false;
  function get(url, onResponse, fail) {
    var over = false;
    function failed(e) {
      if (over) return;
      over = true;
      fail(e);
    }
    var req = https.get(
      { hostname: HOST, path: url, agent: false },
      function (res) {
        if (res.statusCode !== 200) {
          res.resume();
          return failed(Error('http-' + res.statusCode));
        }
        res.on('error', failed);
        res.on('aborted', function () {
          failed(Error('cut-off'));
        });
        onResponse(res, failed);
      }
    );
    req.on('error', failed);
    req.setTimeout(30000, function () {
      req.destroy();
      failed(Error('timeout'));
    });
  }
  function file(name) {
    return path.join(dir, name);
  }
  function size(name) {
    try {
      return fs.statSync(file(name)).size;
    } catch (_) {
      return -1;
    }
  }
  function check() {
    ready = {};
    list.forEach(function (p) {
      if (size(p.file + '.small') > 0 && size(p.file) === p.size)
        ready[p.file] = true;
    });
  }
  // Deleted or finished promos leave the TV.
  function clean() {
    var keep = {};
    list.forEach(function (p) {
      keep[p.file] = keep[p.file + '.small'] = true;
    });
    try {
      fs.readdirSync(dir).forEach(function (name) {
        if (!keep[name] && /^[0-9a-f]{32}(\.small)?(\.part)?$/.test(name))
          fs.unlinkSync(file(name));
      });
    } catch (_) {}
  }
  function fetchFile(url, name, bytes, done) {
    var part = file(name + '.part');
    get(
      url,
      function (res, failed) {
        var out = fs.createWriteStream(part, { mode: 384 }),
          got = 0;
        res.on('data', function (chunk) {
          got += chunk.length;
          if (bytes !== null && got > bytes) {
            res.destroy();
            failed(Error('too-long'));
          }
        });
        out.on('error', function (e) {
          res.destroy();
          failed(e);
        });
        out.on('finish', function () {
          if (!got || (bytes !== null && got !== bytes))
            return failed(Error('cut-off'));
          try {
            fs.renameSync(part, file(name));
          } catch (e) {
            return failed(e);
          }
          done(null);
        });
        res.pipe(out);
      },
      function (e) {
        try {
          fs.unlinkSync(part);
        } catch (_) {}
        done(e);
      }
    );
  }
  function free(done) {
    if (options.free) return options.free(done);
    require('child_process').execFile(
      'df',
      ['-Pk', dir],
      { timeout: 5000 },
      function (error, out) {
        var row = String(out || '')
            .trim()
            .split('\n')
            .pop()
            .split(/\s+/),
          kb = Number(row[3]);
        done(error || !isFinite(kb) || row.length < 6 ? null : kb * 1024);
      }
    );
  }
  // All that is missing, the first to start first.
  function download(done) {
    var ok = true,
      left = list
        .slice()
        .sort(function (a, b) {
          return a.start - b.start;
        })
        .filter(function (p) {
          return !ready[p.file];
        });
    (function next() {
      var p = left.shift();
      if (!p) return done(ok);
      free(function (bytes) {
        var used = list.reduce(function (sum, q) {
          return sum + (ready[q.file] ? q.size : 0);
        }, 0);
        // Never fill up the TV. Home streams what is not kept.
        if (
          bytes === null
            ? used + p.size > WITHOUT_FREE
            : bytes - p.size < KEEP_FREE
        )
          return next();
        fetchFile(
          '/api/tv/promo/' + p.file + '/small',
          p.file + '.small',
          null,
          function (e) {
            if (e) {
              ok = false;
              return next();
            }
            fetchFile('/api/tv/promo/' + p.file, p.file, p.size, function (e) {
              if (e) ok = false;
              else {
                ready[p.file] = true;
                options.onReady(state());
              }
              next();
            });
          }
        );
      });
    })();
  }
  function serve(req, res) {
    var match = /^\/([0-9a-f]{32})\/([0-9a-f]{32})(\.small)?$/.exec(
        req.url || ''
      ),
      promo =
        match &&
        list.filter(function (p) {
          return p.file === match[2];
        })[0];
    if (
      (req.method !== 'GET' && req.method !== 'HEAD') ||
      !match ||
      match[1] !== secret ||
      !promo ||
      !ready[promo.file]
    ) {
      res.writeHead(404);
      return res.end();
    }
    var name = match[2] + (match[3] || ''),
      total = size(name),
      range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''),
      from = 0,
      to = total - 1;
    if (range && (range[1] || range[2])) {
      if (range[1]) {
        from = Number(range[1]);
        if (range[2]) to = Math.min(to, Number(range[2]));
      } else from = Math.max(0, total - Number(range[2]));
      if (from > to) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + total });
        return res.end();
      }
    } else range = null;
    var headers = {
      'Content-Type':
        match[3] || promo.kind !== 'video' ? 'image/jpeg' : 'video/mp4',
      'Content-Length': to - from + 1,
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store'
    };
    if (range)
      headers['Content-Range'] = 'bytes ' + from + '-' + to + '/' + total;
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === 'HEAD') return res.end();
    var stream = fs.createReadStream(file(name), { start: from, end: to });
    stream.on('error', function () {
      res.destroy();
    });
    res.on('close', function () {
      stream.destroy();
    });
    stream.pipe(res);
  }
  function state() {
    return {
      base: port ? 'http://127.0.0.1:' + port + '/' + secret + '/' : '',
      ready: Object.keys(ready)
    };
  }
  return {
    state: state,
    start: function (done) {
      try {
        if (!fs.existsSync(path.dirname(dir)))
          fs.mkdirSync(path.dirname(dir), 448);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, 448);
      } catch (_) {}
      if (server) return done();
      server = http.createServer(serve);
      server.on('error', function () {
        server = null;
        port = 0;
        done();
      });
      server.listen(0, '127.0.0.1', function () {
        port = server.address().port;
        done();
      });
    },
    stop: function () {
      if (server) server.close();
      server = null;
      port = 0;
    },
    // The portal's answer as it is, for Home to read; downloads what is new.
    refresh: function (reply) {
      get(
        '/api/tv/promos',
        function (res, failed) {
          var text = '';
          res.setEncoding('utf8');
          res.on('data', function (chunk) {
            text += chunk;
            if (text.length > 1024 * 1024) res.destroy();
          });
          res.on('end', function () {
            var json;
            try {
              json = JSON.parse(text);
            } catch (_) {
              return failed(Error('not-json'));
            }
            if (!json || json.ok !== true || !Array.isArray(json.promos))
              return failed(Error('unexpected'));
            use(json);
            reply({ returnValue: true, list: json, media: state() });
          });
        },
        function (e) {
          reply({
            returnValue: false,
            errorText: String((e && e.message) || e)
          });
        }
      );
    },
    // What Home saved last time, for a TV that starts without internet.
    known: function (json) {
      if (json && Array.isArray(json.promos) && !list.length) use(json, true);
    }
  };
  function use(json, only) {
    list = json.promos.filter(function (p) {
      return (
        p &&
        NAME.test(p.file) &&
        typeof p.size === 'number' &&
        typeof p.start === 'number'
      );
    });
    check();
    if (only || busy) return;
    clean();
    busy = true;
    download(function () {
      busy = false;
    });
  }
}

// ------------------------------------------------------------------ service
module.exports = function (service, options) {
  var run = null, // { message, release }
    config = {},
    saidQuiet = 0,
    told = {},
    clock = null;
  function emit(event) {
    if (!run) return;
    event.returnValue = true;
    event.subscribed = true;
    try {
      run.message.respond(event);
    } catch (_) {}
  }
  function toast(text) {
    try {
      service.call(
        'luna://com.webos.notification/createToast',
        { message: text },
        function () {}
      );
    } catch (_) {}
  }
  var volume = null;
  var remote = createRemote({
    WebSocket: options.WebSocket,
    addresses: options.addresses,
    onState: function (state) {
      emit({ event: 'remote', state: state });
    },
    onVolume: function (value, muted) {
      volume = value;
      emit({ event: 'volume', volume: value, muted: muted });
      limit();
    }
  });
  var promos = createPromos({
    dir: path.join(options.dir, 'amadi-promos'),
    https: options.https,
    free: options.free,
    onReady: function (state) {
      emit({ event: 'media', media: state });
    }
  });
  // Quiet hours: brings the volume down to the limit when it is above it.
  function limit() {
    var now = Date.now();
    if (volume === null || !quiet(config, now) || volume <= config.quietLimit)
      return;
    remote.volume(config.quietLimit);
    if (now - saidQuiet < 10000) return;
    saidQuiet = now;
    if (config.visible) emit({ event: 'quiet' });
    else if (config.quietText) toast(config.quietText);
  }
  // Messages at a fixed time, while an app is in front. On its own screen Home draws them.
  function notices() {
    var now = Date.now();
    limit();
    if (config.visible) return;
    (Array.isArray(config.notices) ? config.notices : []).forEach(function (n) {
      if (!n || told[n.id] || now < n.at || now >= n.at + 60000) return;
      told[n.id] = true;
      toast(n.text);
      emit({ event: 'told', id: n.id });
    });
  }
  function allowed(message) {
    if (options.authorized(message)) return true;
    message.respond({ returnValue: false, errorText: 'caller-not-authorized' });
    return false;
  }
  function method(name, handler, cancel) {
    service.register(
      name,
      function (message) {
        if (allowed(message)) handler(message, message.payload || {});
      },
      cancel
    );
  }
  function end() {
    if (!run) return;
    clearInterval(clock);
    if (run.release) run.release();
    run = null;
    remote.stop();
    promos.stop();
  }
  method(
    'amadiRun',
    function (message, p) {
      if (!message.isSubscription)
        return message.respond({ returnValue: false });
      var before = run;
      run = {
        message: message,
        release: (before && before.release) || (options.hold && options.hold())
      };
      if (p.config && typeof p.config === 'object') config = p.config;
      clearInterval(clock);
      clock = setInterval(notices, 5000);
      promos.known(p.known);
      promos.start(function () {
        emit({
          event: 'hello',
          boot: boot(),
          macs: macs(),
          addresses: addresses(),
          media: promos.state(),
          remote: remote.state(),
          volume: volume
        });
        remote.start(p.key);
      });
    },
    function (message) {
      if (run && message.uniqueToken === run.message.uniqueToken) end();
    }
  );
  method('amadiConfig', function (message, p) {
    if (p.config && typeof p.config === 'object') config = p.config;
    message.respond({ returnValue: true });
    limit();
  });
  method('amadiPair', function (message) {
    remote.pair(function (result) {
      message.respond(result);
    });
  });
  method('amadiVolume', function (message, p) {
    if (typeof p.volume !== 'number' || !(p.volume >= 0 && p.volume <= 100))
      return message.respond({ returnValue: false });
    remote.volume(Math.round(p.volume), function (ok) {
      message.respond({ returnValue: ok });
    });
  });
  method('amadiOff', function (message) {
    remote.off(function (ok) {
      message.respond({ returnValue: ok });
    });
  });
  method('amadiPromos', function (message) {
    promos.refresh(function (reply) {
      message.respond(reply);
    });
  });
};
module.exports.quiet = quiet;
