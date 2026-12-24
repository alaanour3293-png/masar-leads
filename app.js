/* مسار — متابعة العملاء (نسخة تجريبية)
   بيانات تجريبية على المتصفح فقط (localStorage). مفيش سيرفر ومفيش أرقام حقيقية. */
(function () {
  "use strict";

  var STAGES = [
    { key: "new", label: "جديد" },
    { key: "contacted", label: "تم التواصل" },
    { key: "visit", label: "زيارة محجوزة" },
    { key: "negotiating", label: "تفاوض" },
    { key: "won", label: "تم البيع" },
    { key: "lost", label: "خسرناها" }
  ];
  var STAGE_LABEL = {};
  STAGES.forEach(function (s) { STAGE_LABEL[s.key] = s.label; });

  var MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  var WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  var KEY = "masar-leads-v1";

  /* ---------------- helpers ---------------- */
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function todayISO() { var d = new Date(); d.setHours(0, 0, 0, 0); return iso(d); }
  function parseISO(s) { var p = String(s).split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function addDays(s, n) { var d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); }
  function dayDiff(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000); }
  function fmtDate(s) { var d = parseISO(s); return WEEKDAYS[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()]; }
  function fmtShort(s) { var d = parseISO(s); return d.getDate() + " " + MONTHS[d.getMonth()]; }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function nowTime() {
    var d = new Date();
    var h = d.getHours(), m = pad(d.getMinutes());
    var suffix = h < 12 ? "ص" : "م";
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ":" + m + " " + suffix;
  }
  function monthKey() { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1); }
  function currentMonthName() { return MONTHS[new Date().getMonth()] + " " + new Date().getFullYear(); }

  function relDue(s) {
    if (!s) return { text: "مفيش ميعاد", cls: "none" };
    var d = dayDiff(todayISO(), s);
    if (d < 0) {
      var n = -d;
      return { text: n === 1 ? "متأخر يوم" : "متأخر " + n + " أيام", cls: "late" };
    }
    if (d === 0) return { text: "النهاردة", cls: "today" };
    if (d === 1) return { text: "بكرة", cls: "" };
    if (d <= 6) return { text: "بعد " + d + " أيام", cls: "" };
    return { text: fmtShort(s), cls: "" };
  }

  /* ---------------- state ---------------- */
  var state = {
    ws: "training",
    q: "",
    stage: "all",
    dueToday: false,
    openResched: null,
    data: null
  };

  function wsMeta() { return SEED.workspaces[state.ws]; }
  function leads() { return state.data.ws[state.ws] || []; }
  function findLead(id) {
    var all = leads();
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }
  function isDue(l) { return l.next && l.next <= todayISO() && l.stage !== "won" && l.stage !== "lost"; }
  function isClosed(l) { return l.stage === "won" || l.stage === "lost"; }

  /* ---------------- storage ---------------- */
  function buildFromSeed() {
    var out = { v: SEED.version, ws: {} };
    var t = todayISO();
    Object.keys(SEED.workspaces).forEach(function (k) {
      out.ws[k] = SEED.workspaces[k].leads.map(function (l, idx) {
        var lead = {
          id: k + "-" + idx,
          name: l.n,
          phone: l.p,
          interest: l.i,
          source: l.s,
          stage: l.st,
          created: addDays(t, l.cr),
          next: (l.nx === null || l.nx === undefined) ? null : addDays(t, l.nx),
          wonAt: l.st === "won" ? addDays(t, Math.min(l.cr + 4, 0)) : null,
          notes: (l.notes || []).map(function (n) { return { at: addDays(t, n[0]), time: "", text: n[1] }; })
        };
        if (lead.stage === "won" || lead.stage === "lost") lead.next = null;
        return lead;
      });
    });
    return out;
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var d = JSON.parse(raw);
        if (d && d.v === SEED.version && d.ws) return d;
      }
    } catch (e) { /* ignore */ }
    var fresh = buildFromSeed();
    persist(fresh);
    return fresh;
  }
  function persist(d) {
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* ignore */ }
  }
  function save() { persist(state.data); }

  /* ---------------- whatsapp ---------------- */
  function buildMsg(lead, kind) {
    var meta = wsMeta();
    var tpl = (meta.templates && meta.templates[kind]) || "";
    var first = String(lead.name).split(" ")[0];
    return tpl
      .replace(/\{name\}/g, first)
      .replace(/\{business\}/g, meta.business)
      .replace(/\{interest\}/g, lead.interest)
      .replace(/\{date\}/g, lead.next ? fmtDate(lead.next) : "الميعاد الجاي");
  }
  function waURL(lead, kind) {
    var digits = String(lead.phone).replace(/\D/g, "");
    var intl = digits.charAt(0) === "0" ? "2" + digits : digits;
    return "https://wa.me/" + intl + "?text=" + encodeURIComponent(buildMsg(lead, kind));
  }
  function pickTemplate(lead) {
    if (lead.stage === "visit" || lead.stage === "negotiating") return "reminder";
    return "cold";
  }

  function addNote(lead, text) {
    lead.notes.unshift({ at: todayISO(), time: nowTime(), text: text });
  }

  /* ---------------- toast ---------------- */
  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2600);
  }

  /* ---------------- sheets ---------------- */
  function closeSheet() {
    document.getElementById("sheet-root").innerHTML = "";
  }
  function openSheet(html) {
    document.getElementById("sheet-root").innerHTML =
      '<div class="sheet-backdrop" data-act="close-sheet">' +
        '<div class="sheet" role="dialog" aria-modal="true" onclick="event.stopPropagation()">' + html + "</div>" +
      "</div>";
  }

  function bizSheet() {
    var rows = Object.keys(SEED.workspaces).map(function (k) {
      var w = SEED.workspaces[k];
      return '<button class="biz-option' + (k === state.ws ? " on" : "") + '" data-act="switch-biz" data-ws="' + k + '">' +
        "<span><strong>" + esc(w.business) + "</strong><small>" + esc(w.label) + " · " + esc(w.place) + "</small></span>" +
        (k === state.ws ? '<span class="stage s-won">مفتوح</span>' : "") +
      "</button>";
    }).join("");
    openSheet(
      '<div class="sheet-head"><h3>النشاط</h3><button class="sheet-close" data-act="close-sheet" aria-label="إغلاق">×</button></div>' +
      '<p class="sub" style="margin:0 0 10px">نفس الأداة، تلات نشاطات. بدّل وشوف كل واحد ببياناته.</p>' +
      rows
    );
  }

  function addLeadSheet() {
    var opts = ["فيسبوك", "إنستجرام", "واتساب", "توصية", "جوجل", "زيارة للمكان", "تيك توك"]
      .map(function (s) { return "<option>" + s + "</option>"; }).join("");
    openSheet(
      '<div class="sheet-head"><h3>عميل جديد</h3><button class="sheet-close" data-act="close-sheet" aria-label="إغلاق">×</button></div>' +
      '<div class="field"><label for="f-name">الاسم</label><input id="f-name" placeholder="مثال: أحمد سامي" autocomplete="off"></div>' +
      '<div class="field"><label for="f-phone">الموبايل</label><input id="f-phone" inputmode="tel" placeholder="01xxxxxxxxx" autocomplete="off"></div>' +
      '<div class="field"><label for="f-interest">عايز إيه</label><input id="f-interest" placeholder="مثال: دورة فيزياء ٣ ثانوي" autocomplete="off"></div>' +
      '<div class="field"><label for="f-source">جاي منين</label><select id="f-source">' + opts + "</select></div>" +
      '<div class="field"><label for="f-next">الميعاد الجاي</label><input id="f-next" type="date" value="' + addDays(todayISO(), 1) + '">' +
        '<div class="hint">سيبها بكرة، وغيّرها بعدين من صفحة العميل.</div></div>' +
      '<button class="btn btn-primary btn-block" data-act="save-lead">احفظ العميل</button>'
    );
  }

  /* ---------------- views ---------------- */
  function tabActive(route) {
    ["leads", "today", "reports"].forEach(function (t) {
      var el = document.querySelector('.tab[data-tab="' + t + '"]');
      if (el) el.classList.toggle("on", t === route);
    });
  }
  function updateBadge() {
    var n = leads().filter(isDue).length;
    var b = document.getElementById("badge-today");
    if (!b) return;
    b.textContent = n;
    b.hidden = n === 0;
  }

  function stageChip(key) {
    return '<span class="stage s-' + key + '">' + STAGE_LABEL[key] + "</span>";
  }

  function subText() {
    var all = leads();
    var due = all.filter(isDue).length;
    return all.length + " عميل في السجل · " + due + " مستني رد";
  }

  function leadCard(l) {
    var d = relDue(l.next);
    return '<a class="lead-card" href="#/lead/' + l.id + '">' +
      '<div class="lead-top"><div><div class="lead-name">' + esc(l.name) + "</div>" +
        '<div class="lead-interest">' + esc(l.interest) + "</div></div>" +
        '<span class="due ' + d.cls + '">' + d.text + "</span></div>" +
      '<div class="lead-meta">' + stageChip(l.stage) +
        '<span class="src">' + esc(l.source) + "</span>" +
        '<span class="src">' + esc(l.phone) + "</span>" +
      "</div></a>";
  }

  function filteredLeads() {
    var q = state.q.trim();
    var out = leads().filter(function (l) {
      if (state.stage !== "all" && l.stage !== state.stage) return false;
      if (state.dueToday && !isDue(l)) return false;
      if (q && (l.name + " " + l.phone + " " + l.interest + " " + l.source).indexOf(q) === -1) return false;
      return true;
    });
    out.sort(function (a, b) {
      var an = a.next || "9999-12-31", bn = b.next || "9999-12-31";
      if (an !== bn) return an < bn ? -1 : 1;
      return a.name.localeCompare(b.name, "ar");
    });
    return out;
  }

  function leadListHTML() {
    var list = filteredLeads();
    if (!list.length) {
      return '<div class="empty"><div class="big">🔎</div><strong>مفيش نتايج</strong>' +
        "<p>جرّب فلتر تاني، أو امسح البحث.</p></div>";
    }
    return '<div class="lead-list">' + list.map(leadCard).join("") + "</div>";
  }

  function chipsHTML() {
    var all = leads();
    var due = all.filter(isDue).length;
    var html = '<div class="chips">' +
      '<button class="chip' + (state.dueToday ? " today-on" : "") + '" data-act="toggle-today">مستحق النهاردة <span class="count">' + due + "</span></button>" +
      '<button class="chip' + (state.stage === "all" && !state.dueToday ? " active" : "") + '" data-act="filter-stage" data-stage="all">الكل <span class="count">' + all.length + "</span></button>";
    STAGES.forEach(function (s) {
      var n = all.filter(function (l) { return l.stage === s.key; }).length;
      if (!n) return;
      html += '<button class="chip' + (state.stage === s.key ? " active" : "") + '" data-act="filter-stage" data-stage="' + s.key + '">' +
        s.label + ' <span class="count">' + n + "</span></button>";
    });
    return html + "</div>";
  }

  function viewLeads() {
    return '<div class="page-head"><div><h1 class="h1">العملاء</h1>' +
        '<p class="sub" id="leads-sub">' + subText() + "</p></div></div>" +
      '<div class="search"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' +
        '<input id="q" type="search" placeholder="دوّر باسم أو رقم أو اللي عايزه" value="' + esc(state.q) + '" autocomplete="off"></div>' +
      chipsHTML() +
      '<div id="lead-list">' + leadListHTML() + "</div>" +
      '<button class="fab" data-act="add-lead" aria-label="عميل جديد">+</button>';
  }

  function todayRow(l) {
    var d = relDue(l.next);
    var open = state.openResched === l.id;
    var html = '<div class="row">' +
      '<div class="row-main"><div class="row-who">' +
        '<a href="#/lead/' + l.id + '"><div class="lead-name">' + esc(l.name) + "</div></a>" +
        '<div class="lead-interest">' + esc(l.interest) + "</div>" +
        '<div class="lead-meta">' + stageChip(l.stage) + '<span class="src">' + esc(l.phone) + "</span>" +
          '<span class="due ' + d.cls + '">' + d.text + "</span></div>" +
      "</div></div>" +
      '<div class="row-actions">' +
        '<button class="btn btn-wa btn-sm" data-act="wa" data-id="' + l.id + '" data-kind="' + pickTemplate(l) + '">واتساب</button>' +
        '<button class="btn btn-sm" data-act="toggle-resched" data-id="' + l.id + '">' + (open ? "إلغاء" : "تأجيل") + "</button>" +
      "</div>" +
      (open ? '<div class="reschedule">' +
        '<button class="btn" data-act="resched" data-id="' + l.id + '" data-days="1">بكرة</button>' +
        '<button class="btn" data-act="resched" data-id="' + l.id + '" data-days="3">بعد ٣ أيام</button>' +
        '<button class="btn" data-act="resched" data-id="' + l.id + '" data-days="7">الأسبوع الجاي</button>' +
      "</div>" : "") +
      "</div>";
    return html;
  }

  function viewToday() {
    var due = leads().filter(isDue);
    var late = due.filter(function (l) { return l.next < todayISO(); })
      .sort(function (a, b) { return a.next < b.next ? -1 : 1; });
    var now = due.filter(function (l) { return l.next === todayISO(); })
      .sort(function (a, b) { return a.name.localeCompare(b.name, "ar"); });

    var html = '<div class="page-head"><div><h1 class="h1">النهاردة</h1>' +
      '<p class="sub">' + (due.length ? late.length + " متأخر · " + now.length + " ميعادهم النهاردة" : "مفيش حد مستني رد") + "</p></div></div>";

    if (!due.length) {
      return html + '<div class="empty"><div class="big">✅</div><strong>مفيش حد مستني رد النهاردة</strong>' +
        "<p>كل العملاء ليهم ميعاد جاي. ارتاح، أو افتح العملاء وشوف اللي جاي.</p></div>";
    }
    if (late.length) {
      html += '<div class="group-title late">متأخر <span class="pill">' + late.length + "</span></div>" + late.map(todayRow).join("");
    }
    if (now.length) {
      html += '<div class="group-title today">ميعادهم النهاردة <span class="pill">' + now.length + "</span></div>" + now.map(todayRow).join("");
    }
    return html;
  }

  function bar(label, value, max, cls, extra) {
    var pct = max > 0 ? Math.round((value / max) * 100) : 0;
    return '<div class="bar-row"><div class="bar-top"><span>' + esc(label) + "</span><span>" +
      value + (extra ? " · " + extra : "") + '</span></div><div class="bar ' + (cls || "") + '">' +
      '<i style="width:' + pct + '%"></i></div></div>';
  }

  function viewReports() {
    var all = leads();
    var mk = monthKey();
    var thisMonth = all.filter(function (l) { return String(l.created).slice(0, 7) === mk; });
    var wonMonth = all.filter(function (l) { return l.stage === "won" && l.wonAt && String(l.wonAt).slice(0, 7) === mk; });
    var won = all.filter(function (l) { return l.stage === "won"; }).length;
    var lost = all.filter(function (l) { return l.stage === "lost"; }).length;
    var closed = won + lost;
    var rate = closed ? Math.round((won / closed) * 100) : 0;

    var bySource = {};
    all.forEach(function (l) {
      var s = l.source;
      if (!bySource[s]) bySource[s] = { leads: 0, won: 0 };
      bySource[s].leads++;
      if (l.stage === "won") bySource[s].won++;
    });
    var srcKeys = Object.keys(bySource).sort(function (a, b) {
      return bySource[b].leads - bySource[a].leads;
    });
    var best = srcKeys.slice().sort(function (a, b) {
      return bySource[b].won - bySource[a].won || bySource[b].leads - bySource[a].leads;
    })[0];
    var maxSrc = Math.max.apply(null, srcKeys.map(function (k) { return bySource[k].leads; }));

    var stageCounts = {};
    STAGES.forEach(function (s) { stageCounts[s.key] = all.filter(function (l) { return l.stage === s.key; }).length; });
    var maxStage = Math.max.apply(null, STAGES.map(function (s) { return stageCounts[s.key]; }));

    var html = '<div class="page-head"><div><h1 class="h1">التقارير</h1>' +
      '<p class="sub">' + currentMonthName() + " · من البيانات التجريبية</p></div></div>";

    html += '<div class="stats">' +
      '<div class="stat"><b>' + thisMonth.length + '</b><span>عميل جديد الشهر ده</span></div>' +
      '<div class="stat green"><b>' + wonMonth.length + '</b><span>صفقات كسبتها الشهر ده</span></div>' +
      '<div class="stat gold"><b>' + rate + '%</b><span>نسبة الفوز من ' + closed + " صفقة مقفولة</span></div>" +
      '<div class="stat"><b style="font-size:15px;line-height:1.9">' + esc(best || "—") + "</b><span>أفضل مصدر عملاء</span></div>" +
      "</div>";

    html += '<div class="card"><h2>العملاء جايين منين</h2>' +
      srcKeys.map(function (k) {
        return bar(k, bySource[k].leads, maxSrc, "", bySource[k].won + " كسبناها");
      }).join("") + "</div>";

    html += '<div class="card"><h2>المراحل</h2>' +
      STAGES.map(function (s) { return bar(s.label, stageCounts[s.key], maxStage, s.key === "won" ? "green" : ""); }).join("") +
      "</div>";

    html += '<p class="demo-note">الأرقام دي من البيانات التجريبية اللي جوه الأداة — مش عملاء حقيقيين. ' +
      'أول ما تسجّل عملاءك، الأرقام بتتحسب منهم.</p>' +
      '<button class="btn btn-block" data-act="reset">رجّع البيانات التجريبية زي الأول</button>';

    return html;
  }

  function noteHTML(n) {
    var when = n.at === todayISO() ? "النهاردة" : fmtDate(n.at);
    return '<li class="note"><p>' + esc(n.text) + "</p><time>" + when + (n.time ? " · " + n.time : "") + "</time></li>";
  }

  function viewLead(id) {
    var l = findLead(id);
    if (!l) return '<div class="empty"><strong>العميل مش موجود</strong><p>ارجع للعملاء واختار واحد.</p></div>';
    var d = relDue(l.next);
    var meta = wsMeta();

    var html = '<a class="back" href="#/leads">→ كل العملاء</a>' +
      '<div class="hero">' +
        "<h1>" + esc(l.name) + "</h1>" +
        '<p class="sub">' + esc(l.interest) + " · " + esc(l.source) + "</p>" +
        '<div class="hero-actions">' +
          '<a class="btn btn-wa" href="' + waURL(l, pickTemplate(l)) + '" target="_blank" rel="noopener" data-act="wa-link" data-id="' + l.id + '" data-kind="' + pickTemplate(l) + '">واتساب</a>' +
          '<a class="btn" href="tel:' + esc(l.phone) + '">اتصال</a>' +
        "</div>" +
      "</div>";

    html += '<div class="card"><h2>المرحلة</h2><div class="seg">' +
      STAGES.map(function (s) {
        return '<button class="' + (l.stage === s.key ? "on" : "") + '" data-act="stage" data-id="' + l.id + '" data-stage="' + s.key + '">' + s.label + "</button>";
      }).join("") + "</div></div>";

    html += '<div class="card"><h2>الميعاد الجاي</h2>' +
      '<div class="date-line"><span class="val ' + d.cls + '">' + (l.next ? fmtDate(l.next) + " · " + d.text : "مفيش ميعاد محدد") + "</span></div>" +
      '<div class="field" style="margin-top:10px;margin-bottom:0"><input type="date" value="' + (l.next || "") + '" data-act="set-date" data-id="' + l.id + '"></div>' +
      '<div class="quick">' +
        '<button class="btn" data-act="resched" data-id="' + l.id + '" data-days="1">بكرة</button>' +
        '<button class="btn" data-act="resched" data-id="' + l.id + '" data-days="3">بعد ٣ أيام</button>' +
        '<button class="btn" data-act="resched" data-id="' + l.id + '" data-days="7">الأسبوع الجاي</button>' +
        '<button class="btn" data-act="resched" data-id="' + l.id + '" data-days="14">بعد أسبوعين</button>' +
      "</div></div>";

    html += '<div class="card"><h2>رسايل جاهزة</h2><div class="tpl">' +
      '<div class="tpl-item"><div><strong>تذكير بالميعاد</strong><p>' + esc(meta.templates.reminder.replace(/\{name\}/g, String(l.name).split(" ")[0]).replace(/\{business\}/g, meta.business).replace(/\{interest\}/g, l.interest).replace(/\{date\}/g, l.next ? fmtDate(l.next) : "الميعاد")) + "</p></div>" +
        '<button class="btn btn-wa btn-sm" data-act="wa" data-id="' + l.id + '" data-kind="reminder">ابعت</button></div>' +
      '<div class="tpl-item"><div><strong>«لسه مهتم؟»</strong><p>' + esc(meta.templates.cold.replace(/\{name\}/g, String(l.name).split(" ")[0]).replace(/\{business\}/g, meta.business).replace(/\{interest\}/g, l.interest)) + "</p></div>" +
        '<button class="btn btn-wa btn-sm" data-act="wa" data-id="' + l.id + '" data-kind="cold">ابعت</button></div>' +
      "</div><p class=\"hint\" style=\"font-size:11px;color:#6b7a8d;margin:8px 0 0\">بيفتح واتساب برسالة مكتوبة، وتقدر تعدّلها قبل ما تبعت.</p></div>";

    html += '<div class="card"><h2>السجل</h2>' +
      '<ul class="timeline">' + l.notes.map(noteHTML).join("") + "</ul>" +
      '<div class="note-form"><textarea id="note-input" placeholder="اكتب اللي حصل… مثل: اتصلت، قال يكلمني بعد الضهر" rows="2"></textarea>' +
        '<button class="btn btn-primary" data-act="add-note" data-id="' + l.id + '">أضف</button></div>' +
      "</div>";

    html += '<p class="demo-note">اتسجل معاك في ' + fmtDate(l.created) + " · جاي من " + esc(l.source) + " · نسخة تجريبية بأسماء وأرقام وهمية.</p>";
    return html;
  }

  /* ---------------- router ---------------- */
  function render() {
    var hash = location.hash.replace(/^#/, "") || "/leads";
    var view = document.getElementById("view");
    var route = "leads";

    if (hash.indexOf("/lead/") === 0) {
      var id = hash.slice("/lead/".length);
      view.innerHTML = viewLead(id);
      route = "leads";
    } else if (hash === "/today") {
      view.innerHTML = viewToday();
      route = "today";
    } else if (hash === "/reports") {
      view.innerHTML = viewReports();
      route = "reports";
    } else {
      view.innerHTML = viewLeads();
      route = "leads";
    }
    tabActive(route);
    updateBadge();
    var bn = document.getElementById("biz-name");
    if (bn) bn.textContent = wsMeta().label;
    window.scrollTo(0, 0);
  }

  /* ---------------- actions ---------------- */
  function refreshList() {
    var el = document.getElementById("lead-list");
    if (el) el.innerHTML = leadListHTML();
    var sub = document.getElementById("leads-sub");
    if (sub) sub.textContent = subText();
  }

  function setStage(l, stage) {
    l.stage = stage;
    if (stage === "won") { l.wonAt = todayISO(); l.next = null; }
    if (stage === "lost") { l.next = null; }
    if ((stage === "contacted" || stage === "visit" || stage === "negotiating") && !l.next) {
      l.next = addDays(todayISO(), 2);
    }
    save();
  }

  document.addEventListener("click", function (e) {
    var el = e.target.closest("[data-act]");
    if (!el) return;
    var act = el.getAttribute("data-act");

    if (act === "close-sheet") { closeSheet(); return; }

    if (act === "filter-stage") {
      state.stage = el.getAttribute("data-stage");
      state.dueToday = false;
      render();
      return;
    }
    if (act === "toggle-today") {
      state.dueToday = !state.dueToday;
      if (state.dueToday) state.stage = "all";
      render();
      return;
    }
    if (act === "add-lead") { addLeadSheet(); return; }
    if (act === "switch-biz") {
      state.ws = el.getAttribute("data-ws");
      state.q = ""; state.stage = "all"; state.dueToday = false; state.openResched = null;
      closeSheet();
      render();
      toast("اتبدّل للنشاط: " + wsMeta().business);
      return;
    }
    if (act === "save-lead") {
      var name = document.getElementById("f-name").value.trim();
      var phone = document.getElementById("f-phone").value.trim();
      var interest = document.getElementById("f-interest").value.trim();
      var source = document.getElementById("f-source").value;
      var next = document.getElementById("f-next").value;
      if (!name || !phone) { toast("الاسم والموبايل مطلوبين"); return; }
      var lead = {
        id: state.ws + "-new-" + Date.now(),
        name: name, phone: phone,
        interest: interest || "استفسار عام",
        source: source, stage: "new",
        created: todayISO(), next: next || addDays(todayISO(), 1),
        wonAt: null,
        notes: [{ at: todayISO(), time: nowTime(), text: "اتسجل من " + source }]
      };
      leads().push(lead);
      save(); closeSheet(); render();
      location.hash = "#/lead/" + lead.id;
      toast("اتضاف العميل");
      return;
    }
    if (act === "wa" || act === "wa-link") {
      var lead1 = findLead(el.getAttribute("data-id"));
      if (!lead1) return;
      var kind = el.getAttribute("data-kind");
      addNote(lead1, kind === "reminder" ? "اتبعتله تذكير واتساب" : "اتبعتله رسالة متابعة على واتساب");
      save();
      if (act === "wa") {
        window.open(waURL(lead1, kind), "_blank", "noopener");
        render();
        toast("الرسالة اتفتحت في واتساب واتسجلت في السجل");
      }
      return;
    }
    if (act === "toggle-resched") {
      var id2 = el.getAttribute("data-id");
      state.openResched = state.openResched === id2 ? null : id2;
      render();
      return;
    }
    if (act === "resched") {
      var lead2 = findLead(el.getAttribute("data-id"));
      if (!lead2) return;
      var days = Number(el.getAttribute("data-days"));
      lead2.next = addDays(todayISO(), days);
      addNote(lead2, "اتأجل الميعاد الجاي " + (days === 1 ? "لبكرة" : "بعد " + days + " يوم"));
      save(); state.openResched = null; render();
      toast(days === 1 ? "اتأجل لبكرة" : "اتأجل بعد " + days + " يوم");
      return;
    }
    if (act === "stage") {
      var lead3 = findLead(el.getAttribute("data-id"));
      if (!lead3) return;
      setStage(lead3, el.getAttribute("data-stage"));
      render();
      toast("المرحلة بقت: " + STAGE_LABEL[lead3.stage]);
      return;
    }
    if (act === "add-note") {
      var lead4 = findLead(el.getAttribute("data-id"));
      var box = document.getElementById("note-input");
      if (!lead4 || !box) return;
      var text = box.value.trim();
      if (!text) { toast("اكتب الملاحظة الأول"); return; }
      addNote(lead4, text);
      save(); render();
      toast("اتضافت في السجل");
      return;
    }
    if (act === "reset") {
      localStorage.removeItem(KEY);
      state.data = buildFromSeed();
      save();
      state.stage = "all"; state.dueToday = false; state.q = "";
      render();
      toast("رجعت البيانات التجريبية");
      return;
    }
  });

  document.addEventListener("change", function (e) {
    var el = e.target;
    if (el && el.getAttribute && el.getAttribute("data-act") === "set-date") {
      var l = findLead(el.getAttribute("data-id"));
      if (!l) return;
      l.next = el.value || null;
      save(); render();
      toast(l.next ? "الميعاد بقى " + fmtDate(l.next) : "اتشال الميعاد");
    }
  });

  document.addEventListener("input", function (e) {
    if (e.target && e.target.id === "q") {
      state.q = e.target.value;
      refreshList();
    }
  });

  window.addEventListener("hashchange", render);

  /* ---------------- boot ---------------- */
  state.data = load();
  render();
})();
