// 效果图交互：入场与重播、数字滚动、聚光、磁吸、药丸导航、选择轮盘与关卡联动、关卡筛选、扫光核验。
(function () {
  "use strict";
  var root = document.documentElement;
  var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var all = function (sel, rootEl) { return Array.prototype.slice.call((rootEl || document).querySelectorAll(sel)); };

  /* 画布按窗口宽度等比缩放（1500 设计稿，与正式版设计宽度一致） */
  function fit() {
    root.style.setProperty("--s", Math.min(1, (window.innerWidth - 40) / 1500).toFixed(4));
  }
  fit();
  window.addEventListener("resize", fit);

  function go(id) {
    var f = document.getElementById(id);
    if (f) f.querySelector(".cap").scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }

  /* ---------- toast ---------- */
  var timers = {};
  function showToast(board, text, warn) {
    var t = board && board.querySelector(".toast");
    if (!t) return;
    t.querySelector("span").textContent = text;
    t.classList.toggle("warn", !!warn);
    t.classList.add("show");
    clearTimeout(timers[board.id]);
    timers[board.id] = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  /* ---------- 入场与重播 ---------- */
  function countUp(el) {
    var to = parseFloat(el.getAttribute("data-count")) || 0;
    if (reduce) { el.textContent = String(to); return; }
    var t0 = performance.now(), dur = 1100;
    (function frame(t) {
      var p = Math.min(1, (t - t0) / dur);
      el.textContent = String(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) requestAnimationFrame(frame);
    })(t0);
  }
  function enter(board) {
    board.classList.remove("in");
    void board.offsetWidth;
    board.classList.add("in");
    all("[data-count]", board).forEach(countUp);
    if (board.id === "b2") setTimeout(verify, 1500);
  }
  var boards = all(".board");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        enter(en.target);
        io.unobserve(en.target);
      });
    }, { rootMargin: "300px 0px" });
    boards.forEach(function (b) { io.observe(b); });
  } else {
    boards.forEach(enter);
  }
  all("[data-replay]").forEach(function (btn) {
    btn.addEventListener("click", function () { enter(btn.closest(".frame").querySelector(".board")); });
  });

  /* ---------- 聚光：卡片高光跟随光标 ---------- */
  document.addEventListener("pointermove", function (e) {
    var el = e.target.closest && e.target.closest(".spot");
    if (!el) return;
    var r = el.getBoundingClientRect();
    el.style.setProperty("--mx", (((e.clientX - r.left) / r.width) * 100).toFixed(1) + "%");
    el.style.setProperty("--my", (((e.clientY - r.top) / r.height) * 100).toFixed(1) + "%");
  });

  /* ---------- 磁吸按钮 ---------- */
  all(".magnet").forEach(function (el) {
    el.addEventListener("pointermove", function (e) {
      if (reduce) return;
      var r = el.getBoundingClientRect();
      var dx = (e.clientX - (r.left + r.width / 2)) * 0.2, dy = (e.clientY - (r.top + r.height / 2)) * 0.3;
      el.style.transform = "translate(" + dx.toFixed(1) + "px," + dy.toFixed(1) + "px)";
    });
    el.addEventListener("pointerleave", function () { el.style.transform = ""; });
  });

  /* ---------- 通用滑块：药丸导航 / 案例列表 / 资料页签 ---------- */
  function bindSlider(box, onPick) {
    if (!box) return;
    var ind = box.querySelector(".ind"), btns = all("button", box);
    function pick(btn, fire) {
      btns.forEach(function (b) { b.classList.toggle("is-active", b === btn); });
      ind.style.left = btn.offsetLeft + "px";
      ind.style.top = btn.offsetTop + "px";
      ind.style.width = btn.offsetWidth + "px";
      ind.style.height = btn.offsetHeight + "px";
      if (fire && onPick) onPick(btn);
    }
    btns.forEach(function (b) { b.addEventListener("click", function () { pick(b, true); }); });
    pick(box.querySelector(".is-active") || btns[0], false);
    window.addEventListener("resize", function () { pick(box.querySelector(".is-active"), false); });
  }

  /* ---------- 药丸导航 ---------- */
  all("[data-nav]").forEach(function (nav) {
    var board = nav.closest(".board");
    bindSlider(nav, function (btn) {
      var target = btn.getAttribute("data-go");
      if (target) go(target);
      else showToast(board, btn.getAttribute("data-say"));
    });
  });

  /* ---------- 01：选择轮盘（内环 案例套次 / 外环 业务模块）与关卡区域（业务领域层 + 关卡）联动 ---------- */
  var b1 = document.getElementById("b1");
  var rows = all("#b1 .row");
  var wheel = document.getElementById("wheel");
  function setText(id, t) { var el = document.getElementById(id); if (el) el.textContent = t; }
  function hot(ids, on) {
    ids.forEach(function (id) { var el = document.getElementById(id); if (el) el.classList.toggle("is-hot", on); });
  }
  function setCount(id, n) {
    var el = document.getElementById(id);
    if (!el) return;
    el.setAttribute("data-count", n);
    countUp(el);
  }

  function applyCase(idx) {
    rows.forEach(function (row) {
      var n = +row.getAttribute("data-n");
      var done = +row.getAttribute("data-done").split(",")[idx];
      var score = +row.getAttribute("data-score").split(",")[idx];
      window.SBMock.buildTrack(row.querySelector(".track"), n, done);
      row.querySelector(".dnc").textContent = done + "/" + n;
      row.querySelector(".sc").textContent = done ? String(score) : "—";
      row.querySelector(".bt").textContent = done ? "继续实训" : "进入实训";
      row.classList.toggle("is-doing", done > 0);
      var pill = row.querySelector(".pill");
      pill.className = "pill " + (done ? "doing" : "idle");
      pill.textContent = done ? "进行中" : "未开始";
      row.querySelector(".act .btn").classList.toggle("primary", done > 0);
      row.classList.remove("flash");
      void row.offsetWidth;
      row.classList.add("flash");
    });
  }

  function parse(key) {
    return (wheel.getAttribute("data-" + key) || "").split(",").filter(Boolean).map(function (t) { return t.split("|"); });
  }
  var DATA = { cases: parse("cases"), mods: parse("mods") };
  var RING = {}, cur = { cases: 0, mods: 0 };
  all(".ring", wheel).forEach(function (g) {
    var key = g.getAttribute("data-ring");
    RING[key] = { el: g, step: 360 / DATA[key].length, rot: 0, segs: all(".seg", g) };
  });

  /* 把第 i 段转到 12 点方向（走最短弧）；转到下半圈的段改用反向文字路径，保持文字正向 */
  function spin(key, i) {
    var r = RING[key];
    if (!r) return;
    cur[key] = i;
    r.rot += (((-i * r.step - r.rot) % 360) + 540) % 360 - 180;
    r.el.style.transform = "rotate(" + r.rot.toFixed(2) + "deg)";
    r.segs.forEach(function (sg, k) {
      var c = (((-90 + k * r.step + r.rot) % 360) + 360) % 360;
      sg.classList.toggle("is-active", k === i);
      sg.classList.toggle("bot", c > 15 && c < 165);
    });
  }

  var q = document.getElementById("q"), domain = "all", total = 23;
  var moreBtn = b1.querySelector(".shown .btn");
  var TABS = all("#domains .dtab").map(function (t) {
    return { el: t, key: t.getAttribute("data-domain"), name: t.getAttribute("data-name"), n: +t.getAttribute("data-n") };
  });
  function applyFilter() {
    var kw = ((q && q.value) || "").trim().toLowerCase(), vis = 0;
    rows.forEach(function (row) {
      var ok = (domain === "all" || row.getAttribute("data-domain") === domain) &&
        (!kw || row.getAttribute("data-name").toLowerCase().indexOf(kw) >= 0);
      row.classList.toggle("is-hidden", !ok);
      if (ok) vis++;
    });
    setText("shownN", vis);
    setText("shownT", total);
    if (moreBtn) moreBtn.setAttribute("data-tip", "加载其余 " + Math.max(0, total - vis) + " 个实训关卡");
  }

  RING.cases.segs.forEach(function (sg, i) {
    sg.addEventListener("click", function () {
      var it = DATA.cases[i];
      spin("cases", i);
      setText("sumCase", it[0]);
      setText("sumCase2", it[0]);
      setText("sumCase3", it[0]);
      setText("caseDesc", "权重 " + it[1] + " · " + it[2]);
      applyCase(i);
      showToast(b1, "已切换到「" + it[0] + "」· 权重 " + it[1] + " · 节点内容随套次重新加载");
    });
    sg.addEventListener("pointerenter", function () { hot(["pathCase", "sumCase2", "sumCase3"], true); });
    sg.addEventListener("pointerleave", function () { hot(["pathCase", "sumCase2", "sumCase3"], false); });
  });
  RING.mods.segs.forEach(function (sg, i) {
    sg.addEventListener("click", function () {
      var it = DATA.mods[i];
      if (i) {
        showToast(b1, "「" + it[0] + "」· 已办结 " + it[1] + " 节点 · 尚未开始", true);
        return;
      }
      spin("mods", i);
      setText("sumMod", it[0]);
      setText("sumMod2", it[0]);
      setText("sumMod3", it[0]);
      setText("modDesc", "已办结 " + it[1] + " 节点");
      showToast(b1, "柜面业务 · 23 个实训关卡 · 107 个业务节点");
    });
    sg.addEventListener("pointerenter", function () { hot(["pathMod", "sumMod2", "sumMod3"], true); });
    sg.addEventListener("pointerleave", function () { hot(["pathMod", "sumMod2", "sumMod3"], false); });
  });
  TABS.forEach(function (t) {
    t.el.addEventListener("click", function () {
      domain = t.key;
      total = t.n;
      TABS.forEach(function (x) { x.el.classList.toggle("is-active", x === t); });
      setText("sumDomain2", t.name);
      setText("sumDomain3", t.name);
      setText("hubName", t.name);
      setCount("hubNum", t.n);
      setCount("dockN", t.n);
      applyFilter();
      showToast(b1, t.key === "all" ? "已显示全部 8 个业务领域 · 23 个关卡" : "已筛选「" + t.name + "」· " + t.n + " 个关卡");
    });
    t.el.addEventListener("pointerenter", function () {
      rows.forEach(function (r) { r.classList.toggle("is-hot", r.getAttribute("data-domain") === t.key); });
      hot(["sumDomain2", "sumDomain3"], true);
    });
    t.el.addEventListener("pointerleave", function () {
      rows.forEach(function (r) { r.classList.remove("is-hot"); });
      hot(["sumDomain2", "sumDomain3"], false);
    });
  });

  function tabOf(name) {
    for (var i = 0; i < TABS.length; i++) if (TABS[i].key === name) return TABS[i];
    return null;
  }
  rows.forEach(function (row) {
    var t = tabOf(row.getAttribute("data-domain"));
    row.addEventListener("pointerenter", function () { if (t) t.el.classList.add("is-hot"); });
    row.addEventListener("pointerleave", function () { if (t) t.el.classList.remove("is-hot"); });
    row.addEventListener("click", function (e) {
      if (e.target.closest && e.target.closest(".act")) return;
      if (row.querySelector(".nodes")) { row.classList.toggle("open"); return; }
      showToast(b1, "「" + row.querySelector(".nm>b").textContent + "」· " + row.getAttribute("data-n") + " 个节点 · 尚未开始", true);
    });
  });

  spin("cases", 0);
  spin("mods", 0);
  if (q) q.addEventListener("input", applyFilter);

  /* ---------- 02：步骤、案例、右栏页签与手风琴、字段联动 ---------- */
  var b2 = document.getElementById("b2");
  all("#b2 .step").forEach(function (li) {
    li.addEventListener("click", function () {
      var kind = li.getAttribute("data-step");
      if (kind === "done") showToast(b2, "已办结节点 · " + li.querySelector(".tx b").textContent + "（可查看，不可修改）", true);
      else if (kind === "blocked") showToast(b2, "上一节点还没办结，暂不能进入", true);
      else showToast(b2, "当前节点 · 单位客户信息建立");
    });
  });
  bindSlider(document.getElementById("cases3"), function (btn) {
    showToast(b2, "已切换到「" + btn.querySelector("b").textContent + "」· 节点内容随套次重新加载");
  });
  var know = document.getElementById("know");
  all("[data-know]").forEach(function (b) {
    b.addEventListener("click", function (e) {
      e.stopPropagation();
      if (know) know.classList.add("open");
    });
  });
  if (know) {
    know.addEventListener("click", function (e) {
      if (e.target === know || (e.target.closest && e.target.closest("[data-know-close]"))) know.classList.remove("open");
    });
  }
  all("[data-jump]").forEach(function (b) {
    b.addEventListener("click", function () {
      var toMats = b.getAttribute("data-jump") === "mats";
      var el = toMats ? document.querySelector("#b2 .mats") : document.getElementById("voucher");
      if (!el) return;
      el.classList.remove("ping");
      void el.offsetWidth;
      el.classList.add("ping");
      showToast(b2, toMats ? "案例资料 · 右栏「案例情景」" : "业务单据 · 单位客户信息建立登记表");
    });
  });
  all("#b2 .acc .ah").forEach(function (ah) {
    ah.addEventListener("click", function () { ah.parentNode.classList.toggle("open"); });
  });
  all("[data-more]").forEach(function (b) {
    b.addEventListener("click", function () {
      var on = b.classList.toggle("on");
      b.firstChild.textContent = on ? "收起案情" : "展开案情";
      b.parentNode.querySelector(".story").classList.toggle("on", on);
    });
  });
  function link(key) {
    all("#b2 .ktb tr").forEach(function (tr) { tr.classList.toggle("is-link", tr.getAttribute("data-k") === key); });
  }
  all("#b2 .field").forEach(function (f) {
    var k = f.getAttribute("data-k");
    f.addEventListener("focus", function () { link(k); });
    f.addEventListener("click", function () { link(k); });
    f.addEventListener("blur", function () { link(null); });
  });
  all("#b2 .ktb tr").forEach(function (tr) {
    tr.addEventListener("click", function () {
      var f = document.querySelector('#b2 .field[data-k="' + tr.getAttribute("data-k") + '"]');
      if (f) f.focus();
    });
  });
  all("[data-hint]").forEach(function (b) {
    b.addEventListener("click", function (e) {
      e.stopPropagation();
      var used = b.classList.toggle("used");
      b.textContent = used ? "已用提示" : "提示";
    });
  });

  /* ---------- 02：提交核验 —— 扫光后逐字段落结果 ---------- */
  var voucher = document.getElementById("voucher");
  function verify() {
    if (!voucher) return;
    voucher.classList.remove("is-verified");
    void voucher.offsetWidth;
    voucher.classList.add("is-scanning");
    setTimeout(function () {
      voucher.classList.remove("is-scanning");
      voucher.classList.add("is-verified");
      showToast(b2, "核验完成：7 项正确，1 项与案例资料不符", true);
    }, 1150);
  }
  all("[data-verify]").forEach(function (b) { b.addEventListener("click", verify); });

  /* ---------- 通用提示 ---------- */
  all("[data-tip],.tools [data-say]").forEach(function (el) {
    el.addEventListener("click", function () { showToast(el.closest(".board"), el.getAttribute("data-tip") || el.getAttribute("data-say")); });
  });
})();
