/* Phone storage for The Self Love Bank. Every tap stays in localStorage.
   The original profile keeps slb.v1. A named player gets a prefixed key and a blank ledger. */
(function () {
  "use strict";
  var KEY = "slb.v1";
  var L = window.SLBLogic;
  var me = document.currentScript;
  var queryPlayer = "";
  try { queryPlayer = new URLSearchParams(location.search).get("player") || ""; }
  catch (e) { queryPlayer = ""; }
  var standalone = false;
  try {
    standalone = window.navigator.standalone === true ||
      !!(window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
  } catch (e2) { standalone = false; }
  var storedPlayer = "";
  if (!L.normalizePlayer(queryPlayer) && standalone) {
    try { storedPlayer = localStorage.getItem(L.LAST_PLAYER_KEY) || ""; }
    catch (e3) { storedPlayer = ""; }
  }
  var player = L.resolvePlayer(queryPlayer, { standalone: standalone, lastPlayer: storedPlayer });
  if (L.normalizePlayer(queryPlayer)) {
    try { localStorage.setItem(L.LAST_PLAYER_KEY, player); }
    catch (e4) {}
  }
  var ledgerKey = L.profileKey(KEY, player);
  var tasksKey = L.profileKey("slb.tasks.v1", player);
  var namedTasks = (me && me.getAttribute("data-tasks")) || "tasks.json";
  var tasksUrl = L.tasksUrlFor(player, namedTasks);

  if (player && document.querySelector) {
    var link = document.querySelector('link[rel="manifest"]');
    if (link) link.setAttribute("href", "manifest.webmanifest?player=" + encodeURIComponent(player));
  }

  function loadOverlay() {
    try {
      var raw = localStorage.getItem(tasksKey);
      if (!raw) return L.blankTaskOverlay();
      return L.ensureTaskOverlay(JSON.parse(raw));
    } catch (e) {
      return L.blankTaskOverlay();
    }
  }

  function saveOverlay(overlay) {
    var next = L.ensureTaskOverlay(overlay);
    localStorage.setItem(tasksKey, JSON.stringify(next));
    api.overlay = next;
    return next;
  }

  function load() {
    try {
      var raw = localStorage.getItem(ledgerKey);
      if (!raw) return L.blank();
      return L.ensureShape(JSON.parse(raw));
    } catch (e) {
      return L.blank();
    }
  }

  function save(state) {
    localStorage.setItem(ledgerKey, JSON.stringify(state));
  }

  var api = {
    KEY: ledgerKey,
    BASE_KEY: KEY,
    TASKS_KEY: tasksKey,
    player: player,
    byId: {},
    tasks: null,
    baseTasks: null,
    overlay: null,
    load: load,
    save: save,
    loadOverlay: loadOverlay,
    saveOverlay: saveOverlay,
    ready: null
  };

  function indexTasks(data) {
    api.baseTasks = data;
    api.overlay = loadOverlay();
    var domains = L.applyTaskOverlay(data, api.overlay);
    api.tasks = {
      game: data.game,
      version: data.version,
      house_rules: data.house_rules,
      domains: domains
    };
    api.byId = {};
    domains.forEach(function (d) {
      (d.tasks || []).forEach(function (t) {
        t.domainId = d.id;
        api.byId[t.id] = t;
      });
    });
    return api;
  }

  api.reindex = function () {
    if (!api.baseTasks) return api;
    return indexTasks(api.baseTasks);
  };

  api.ready = fetch(tasksUrl).then(function (r) {
    if (!r.ok) throw new Error("tasks");
    return r.json();
  }).then(indexTasks).catch(function () {
    api.byId = {};
    return api;
  });

  function ctx() {
    return { byId: api.byId, scoring: window.SONG_SCORING };
  }

  api.practice = function (opts) {
    var s = load();
    var result = L.logPractice(s, opts, ctx());
    save(s);
    return result;
  };

  api.skill = function (id, on) {
    var s = load();
    var result = L.setSkill(s, id, on, window.SONG_SCORING, new Date());
    save(s);
    return result;
  };

  api.voiceTest = function (when) {
    var s = load();
    var result = L.creditVoiceTest(s, window.SONG_SCORING, when || new Date());
    save(s);
    return result;
  };

  api.undoPractice = function (id) {
    var s = load();
    L.undoPractice(s, id);
    save(s);
    return load();
  };

  window.SLB = api;
})();
