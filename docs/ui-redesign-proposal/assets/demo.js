// 设计方案演示交互：盖章、重新盖章、取号、柜口暂停、暂停服务牌、冲正。
(function () {
  function retrigger(el) {
    if (!el) return;
    el.classList.remove("is-new");
    void el.offsetWidth;
    el.classList.add("is-new");
  }

  function toggleService() {
    document.querySelectorAll("[data-svc]").forEach(function (sign) {
      var closed = sign.classList.toggle("closed");
      var title = sign.querySelector("[data-svc-text]");
      var sub = sign.querySelector("[data-svc-sub]");
      if (title) title.textContent = closed ? "暂停服务" : "营业中";
      if (sub) sub.textContent = closed ? "学生端已停止录入、提交、提示、授权与接力" : "冻结后全班停止录入、提交、提示、授权与接力";
    });
  }

  document.addEventListener("click", function (event) {
    var target = event.target.closest("[data-action],[data-win]");
    if (!target) return;

    var action = target.getAttribute("data-action");
    if (action === "stamp") {
      var stamp = document.querySelector("[data-stamp]");
      if (!stamp) return;
      stamp.classList.add("is-on");
      retrigger(stamp);
      return;
    }
    if (action === "restamp") {
      document.querySelectorAll("[data-restamp]").forEach(retrigger);
      return;
    }
    if (action === "ticket") {
      var no = document.querySelector("[data-ticket-no]");
      var stub = document.querySelector("[data-ticket-stub]");
      if (no) no.textContent = "A013";
      if (stub) stub.textContent = "已取号 · 请到 03 号柜口办理";
      return;
    }
    if (action === "svc") {
      toggleService();
      return;
    }
    if (action === "reverse") {
      var rev = document.querySelector("[data-rev]");
      if (!rev) return;
      rev.classList.add("is-on");
      retrigger(rev);
      return;
    }
    if (target.hasAttribute("data-win")) {
      target.classList.toggle("is-closed");
    }
  });
})();
