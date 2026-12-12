/* x.ai-style status page renderer. Reads data/status.json (built by scripts/build-xai-site.mjs),
   then refreshes open incidents + last-check time live from the GitHub API (best effort). */
(function () {
  "use strict";
  var TZ = "Asia/Kuala_Lumpur";
  var STATE_LABEL = { up: "Operational", degraded: "Degraded performance", down: "Outage", none: "No data" };
  var BADGE_LABEL = { up: "Operational", degraded: "Degraded", down: "Down" };
  var data = null;
  var openIncidents = null; // live override (array) or null
  var lastCheck = null;

  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  var fmtDate = new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" });
  var fmtDateTime = new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  function utcDay(d) { // "2026-11-08" bucket -> readable (the bucket itself is a UTC day)
    var p = d.split("-");
    return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])));
  }
  function dur(min) {
    min = Math.max(1, Math.round(min));
    if (min < 60) return min + " min";
    var h = Math.floor(min / 60), m = min % 60;
    if (h < 24) return h + "h" + (m ? " " + m + "m" : "");
    var d = Math.floor(h / 24);
    return d + "d" + (h % 24 ? " " + (h % 24) + "h" : "");
  }
  function ago(ms) { return dur(ms / 60000) + " ago"; }

  // ---------- theme ----------
  $("theme").addEventListener("click", function () {
    var next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("status-theme", next); } catch (e) {}
  });

  // ---------- derived state ----------
  function worst(list) {
    var rank = { up: 0, degraded: 1, down: 2 };
    return list.reduce(function (a, s) { return rank[s] > rank[a] ? s : a; }, "up");
  }
  function activeIncidents() {
    if (openIncidents) return openIncidents;
    return data.incidents.filter(function (i) { return i.state === "open"; });
  }

  // ---------- banner ----------
  var ICON = {
    up: '<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="var(--ok)"/><path d="M12 20.5l5.5 5.5L28.5 14.5" fill="none" stroke="#0d0d0d" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    degraded: '<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="var(--warn)"/><path d="M20 11v11" stroke="#0d0d0d" stroke-width="3" stroke-linecap="round"/><circle cx="20" cy="28" r="2" fill="#0d0d0d"/></svg>',
    down: '<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="var(--bad)"/><path d="M14 14l12 12M26 14L14 26" stroke="#0d0d0d" stroke-width="3" stroke-linecap="round"/></svg>'
  };
  function renderBanner() {
    var host = $("banner");
    host.textContent = "";
    var open = activeIncidents();
    var overall = worst(data.services.map(function (s) { return s.status; }));
    var affected = data.services.filter(function (s) { return s.status !== "up"; });

    if (open.length) {
      var card = el("section", "card ongoing");
      card.setAttribute("aria-label", "Ongoing incidents");
      card.appendChild(el("h2", null, "Ongoing incidents"));
      var ul = el("ul");
      open.forEach(function (i) {
        var li = el("li");
        var a = el("a");
        a.href = i.url; a.rel = "noopener";
        var t = el("div");
        t.appendChild(el("div", "inc-t", i.title));
        t.appendChild(el("div", "meta", "Started " + fmtDateTime.format(new Date(i.createdAt)) + " MYT"));
        a.appendChild(t);
        li.appendChild(a); ul.appendChild(li);
      });
      card.appendChild(ul);
      host.appendChild(card);
      return;
    }
    var state = overall;
    var head = state === "up" ? "No active incidents" : state === "degraded" ? "Degraded performance" : "Service disruption";
    var downs = affected.filter(function (s) { return s.status === "down"; }).map(function (s) { return s.name; });
    var slows = affected.filter(function (s) { return s.status === "degraded"; }).map(function (s) { return s.name; });
    var parts = [];
    if (downs.length) parts.push(downs.join(", ") + (downs.length > 1 ? " are" : " is") + " unreachable");
    if (slows.length) parts.push(slows.join(", ") + (slows.length > 1 ? " are" : " is") + " responding slowly");
    var sub = state === "up" ? "We are not aware of any posted incidents impacting our services." : parts.join(". ") + ".";
    var b = el("section", "card banner");
    var ic = el("span", "banner-ic"); ic.innerHTML = ICON[state];
    var tx = el("span", "banner-t");
    tx.appendChild(el("span", "banner-h", head));
    tx.appendChild(el("span", "banner-p", sub));
    b.appendChild(ic); b.appendChild(tx);
    host.appendChild(b);
  }

  // ---------- services ----------
  var strips = []; // {el, svc}
  function renderGroups() {
    var host = $("groups");
    host.textContent = "";
    strips = [];
    var groups = [];
    data.services.forEach(function (s) {
      var g = groups.filter(function (x) { return x.name === s.group; })[0];
      if (!g) { g = { name: s.group, items: [] }; groups.push(g); }
      g.items.push(s);
    });
    groups.forEach(function (g) {
      var card = el("section", "card group-card");
      var hid = "g-" + g.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      card.setAttribute("aria-labelledby", hid);
      var h = el("div", "group-h");
      var h2 = el("h2", null, g.name); h2.id = hid;
      var gs = worst(g.items.map(function (s) { return s.status; }));
      h.appendChild(h2);
      h.appendChild(el("span", "badge " + gs, BADGE_LABEL[gs]));
      card.appendChild(h);
      g.items.forEach(function (s) { card.appendChild(renderRow(s)); });
      host.appendChild(card);
    });
  }

  function renderRow(s) {
    var row = el("div", "row"); row.id = s.slug;
    var head = el("div", "row-h");
    var name = el("div", "row-name");
    var a = el("a", null, s.name); a.href = s.url; a.rel = "noopener";
    name.appendChild(a);
    if (s.responseTime) name.appendChild(el("span", "rt", s.responseTime + " ms"));
    head.appendChild(name);
    head.appendChild(el("span", "badge " + s.status, BADGE_LABEL[s.status] || s.status));
    row.appendChild(head);

    var strip = el("div", "strip");
    strip.tabIndex = 0;
    strip.setAttribute("role", "group");
    var issues = s.days.filter(function (d) { return d.s === "down" || d.s === "degraded"; }).length;
    strip.setAttribute("aria-label", s.name + ", last " + s.days.length + " days. " +
      (issues ? issues + " day" + (issues > 1 ? "s" : "") + " with downtime. " : "No downtime. ") + "Use the left and right arrow keys to read each day.");
    s.days.forEach(function (d, i) {
      var b = el("span", "bar " + d.s);
      b.dataset.i = i;
      b.setAttribute("aria-hidden", "true");
      strip.appendChild(b);
    });
    row.appendChild(strip);

    var f = el("div", "strip-f");
    f.appendChild(el("span", null, s.days.length + " days ago"));
    f.appendChild(el("span", "mid", s.uptime90 == null ? "No data" : s.uptime90.toFixed(2) + "% uptime"));
    f.appendChild(el("span", null, "Today"));
    row.appendChild(f);
    strips.push({ el: strip, svc: s, active: -1 });
    return row;
  }

  // ---------- tooltip ----------
  var tip = $("tip"), live = $("live");
  var current = null; // {rec, i}
  function incidentsOn(slug, day) {
    var start = Date.parse(day + "T00:00:00Z"), end = start + 86400000;
    return data.incidents.filter(function (i) {
      if (!i.services.some(function (x) { return x.slug === slug; })) return false;
      var a = Date.parse(i.createdAt), b = i.closedAt ? Date.parse(i.closedAt) : Date.now();
      return a < end && b >= start;
    });
  }
  function describe(svc, d) {
    var label = STATE_LABEL[d.s];
    var line = d.s === "up" ? label : d.s === "none" ? "No monitoring data" : label + " · " + dur(d.m) + " down";
    return { date: utcDay(d.d), line: line, inc: incidentsOn(svc.slug, d.d) };
  }
  function showTip(rec, i) {
    var barEl = rec.el.children[i];
    if (!barEl) return;
    if (current) current.rec.el.children[current.i].classList.remove("is-on");
    current = { rec: rec, i: i };
    barEl.classList.add("is-on");
    var info = describe(rec.svc, rec.svc.days[i]);
    tip.textContent = "";
    var b = el("b", null, info.date);
    tip.appendChild(b);
    var dot = el("span", "dot"); dot.style.background = ({ up: "var(--ok)", degraded: "var(--warn)", down: "var(--bad)", none: "var(--faint)" })[rec.svc.days[i].s];
    var l = el("span"); l.appendChild(dot); l.appendChild(document.createTextNode(info.line));
    tip.appendChild(l);
    info.inc.slice(0, 3).forEach(function (n) { tip.appendChild(el("span", "t-i", "#" + n.number + " " + n.title)); });
    tip.hidden = false;
    var r = barEl.getBoundingClientRect(), tr = tip.getBoundingClientRect();
    var x = Math.min(Math.max(8, r.left + r.width / 2 - tr.width / 2), window.innerWidth - tr.width - 8);
    var y = r.top - tr.height - 10;
    if (y < 8) y = r.bottom + 10;
    tip.style.left = x + "px"; tip.style.top = y + "px";
    live.textContent = rec.svc.name + ", " + info.date + ": " + info.line + (info.inc.length ? ". " + info.inc[0].title : "");
  }
  function hideTip() {
    if (current) current.rec.el.children[current.i].classList.remove("is-on");
    current = null; tip.hidden = true;
  }
  function recFor(node) { return strips.filter(function (r) { return r.el === node; })[0]; }
  function barAt(strip, clientX) {
    var rect = strip.getBoundingClientRect();
    var n = strip.children.length;
    var i = Math.floor(((clientX - rect.left) / rect.width) * n);
    return Math.min(n - 1, Math.max(0, i));
  }
  var groupsEl = $("groups");
  groupsEl.addEventListener("pointermove", function (e) {
    var s = e.target.closest && e.target.closest(".strip");
    if (!s) { hideTip(); return; }
    var rec = recFor(s);
    if (rec) showTip(rec, barAt(s, e.clientX));
  });
  groupsEl.addEventListener("pointerleave", hideTip);
  groupsEl.addEventListener("pointerdown", function (e) {
    var s = e.target.closest && e.target.closest(".strip");
    if (s && e.pointerType !== "mouse") { var rec = recFor(s); if (rec) showTip(rec, barAt(s, e.clientX)); }
  });
  document.addEventListener("pointerdown", function (e) {
    if (!(e.target.closest && e.target.closest(".strip"))) hideTip();
  });
  groupsEl.addEventListener("focusin", function (e) {
    if (e.target.classList && e.target.classList.contains("strip")) {
      var rec = recFor(e.target); if (!rec) return;
      if (rec.active < 0) rec.active = rec.svc.days.length - 1;
      showTip(rec, rec.active);
    }
  });
  groupsEl.addEventListener("focusout", function (e) { if (e.target.classList && e.target.classList.contains("strip")) hideTip(); });
  groupsEl.addEventListener("keydown", function (e) {
    if (!(e.target.classList && e.target.classList.contains("strip"))) return;
    var rec = recFor(e.target); if (!rec) return;
    var n = rec.svc.days.length, i = rec.active < 0 ? n - 1 : rec.active;
    if (e.key === "ArrowLeft") i = Math.max(0, i - 1);
    else if (e.key === "ArrowRight") i = Math.min(n - 1, i + 1);
    else if (e.key === "Home") i = 0;
    else if (e.key === "End") i = n - 1;
    else if (e.key === "Escape") { hideTip(); return; }
    else return;
    e.preventDefault();
    rec.active = i; showTip(rec, i);
  });
  window.addEventListener("scroll", hideTip, { passive: true });

  // ---------- incidents ----------
  function renderIncidents() {
    var host = $("incidents");
    host.textContent = "";
    var cutoff = Date.now() - data.windowDays * 86400000;
    var past = data.incidents.filter(function (i) { return i.state !== "open" && Date.parse(i.createdAt) >= cutoff; });
    if (!past.length) {
      host.appendChild(el("p", "inc-empty", "No incidents reported in the last " + data.windowDays + " days."));
      return;
    }
    var lastDay = "";
    past.slice(0, 30).forEach(function (i) {
      var day = fmtDate.format(new Date(i.createdAt));
      if (day !== lastDay) { host.appendChild(el("div", "inc-day", day)); lastDay = day; }
      var a = el("a", "inc"); a.href = i.url; a.rel = "noopener";
      var t = el("div", "inc-t");
      t.appendChild(document.createTextNode(i.title));
      t.appendChild(el("span", "tag ok", "Resolved"));
      a.appendChild(t);
      var mins = i.closedAt ? (Date.parse(i.closedAt) - Date.parse(i.createdAt)) / 60000 : 0;
      var meta = fmtDateTime.format(new Date(i.createdAt)) + (i.closedAt ? " → " + fmtDateTime.format(new Date(i.closedAt)) + " MYT · lasted " + dur(mins) : " MYT");
      a.appendChild(el("div", "inc-m", meta));
      host.appendChild(a);
    });
  }

  // ---------- updated line ----------
  function renderUpdated() {
    var p = $("updated");
    p.textContent = "";
    var t = lastCheck || Date.parse(data.generatedAt);
    p.appendChild(document.createTextNode("Updated " + fmtDateTime.format(new Date(t)) + " MYT"));
    if (lastCheck && Date.now() - lastCheck > 30 * 60000) {
      p.appendChild(el("span", "stale", " · last check was " + ago(Date.now() - lastCheck) + ", monitoring may be delayed"));
    }
  }

  function renderAll() { renderUpdated(); renderBanner(); renderGroups(); renderIncidents(); }

  // ---------- live refresh (best effort, unauthenticated GitHub API) ----------
  function live_() {
    var repo = data.site.repo;
    var h = { headers: { Accept: "application/vnd.github+json" } };
    fetch("https://api.github.com/repos/" + repo + "/issues?labels=status&state=open&per_page=20", h)
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (list) {
        openIncidents = list.filter(function (i) { return !i.pull_request; }).map(function (i) {
          return { number: i.number, title: i.title.replace(/^[^\p{L}\p{N}]+/u, "").trim(), url: i.html_url, createdAt: i.created_at, state: "open", services: [] };
        });
        renderBanner();
      }).catch(function () {});
    fetch("https://api.github.com/repos/" + repo + "/actions/workflows/uptime.yml/runs?per_page=1&status=success", h)
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (j) {
        var run = j.workflow_runs && j.workflow_runs[0];
        if (run) { lastCheck = Date.parse(run.updated_at); renderUpdated(); }
      }).catch(function () {});
  }

  // ---------- boot ----------
  fetch("data/status.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (d) {
      data = d;
      $("nav-github").href = "https://github.com/" + d.site.repo;
      $("foot-issues").href = "https://github.com/" + d.site.repo + "/issues?q=label%3Astatus";
      renderAll();
      live_();
    })
    .catch(function (err) {
      $("updated").textContent = "Couldn't load status data (" + err.message + "). Try again in a moment.";
      var b = el("section", "card banner");
      var tx = el("span", "banner-t");
      tx.appendChild(el("span", "banner-h", "No data"));
      tx.appendChild(el("span", "banner-p", "We couldn't load the current status. Try again in a moment."));
      b.appendChild(tx);
      $("banner").appendChild(b);
    });
})();
