/* Atalhos (chips), faixa de voz com onda e cronômetro. */
(function () {
  "use strict";
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".chip[data-cmd]");
    if (!b) return;
    var input = document.getElementById("msg");
    if (!input) return;
    input.value = b.dataset.cmd;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    if (b.dataset.send === "1") {
      var send = document.getElementById("send");
      if (send) send.click();
    } else {
      input.focus();
      var n = input.value.length;
      try { input.setSelectionRange(n, n); } catch (_) { /* ignore */ }
    }
  });

  var strip = document.getElementById("voice-strip");
  var canvas = document.getElementById("voice-wave");
  var timeEl = document.getElementById("voice-time");
  if (!strip || !canvas) return;
  var ctx = canvas.getContext("2d");
  var active = false, startedAt = 0, timer = 0, raf = 0;

  function fmt(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
  }
  function draw(now) {
    var t = now / 1000, w = canvas.width, h = canvas.height;
    var level = typeof window.jarvisLevel === "number" ? window.jarvisLevel : 0.2;
    var amp = (0.14 + level * 0.86) * h * 0.36;
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = 2.2;
    for (var i = 0; i < 6; i++) {
      var g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, "rgba(255,196,90," + (0.15 + i * 0.1) + ")");
      g.addColorStop(0.5, "rgba(255,110,50," + (0.35 + i * 0.1) + ")");
      g.addColorStop(1, "rgba(229,36,107," + (0.15 + i * 0.1) + ")");
      ctx.strokeStyle = g;
      ctx.beginPath();
      for (var x = 0; x <= w; x += 6) {
        var u = x / w, env = Math.sin(Math.PI * u);
        var y = h / 2 + Math.sin(u * 7 + t * (1.4 + i * 0.35) + i * 0.9) * amp * env * (0.45 + i * 0.11);
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    raf = requestAnimationFrame(draw);
  }
  function setActive(on) {
    if (on === active) return;
    active = on;
    strip.hidden = !on;
    document.body.classList.toggle("jarvis-voice", on);
    window.clearInterval(timer);
    cancelAnimationFrame(raf);
    if (on) {
      startedAt = Date.now();
      timeEl.textContent = "00:00";
      timer = window.setInterval(function () { timeEl.textContent = fmt(Math.floor((Date.now() - startedAt) / 1000)); }, 1000);
      raf = requestAnimationFrame(draw);
    }
  }
  window.addEventListener("kalki:voice-state", function (e) { setActive(Boolean(e.detail && e.detail.active)); });
})();
