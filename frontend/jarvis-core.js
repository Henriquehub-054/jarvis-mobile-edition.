/* Anima o núcleo do Jarvis e reage ao estado: parado, ouvindo, pensando e falando. */
(function () {
  "use strict";
  var root = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var assistant = "idle", voice = {};
  // deg/s da camada A, deg/s da camada B, batidas por segundo, amplitude do pulso, brilho
  var STATES = {
    idle:      [7, -4, 0.5, 0.06, 0.75],
    ready:     [10, -6, 0.7, 0.08, 0.85],
    listening: [22, -13, 1.4, 0.12, 1.0],
    thinking:  [70, -45, 1.0, 0.10, 1.0],
    speaking:  [30, -18, 2.4, 0.16, 1.0]
  };
  function currentState() {
    try { if (window.speechSynthesis && window.speechSynthesis.speaking) return "speaking"; } catch (_) { /* ignore */ }
    if (assistant === "solving" || voice.processing) return "thinking";
    if (voice.listening) return "listening";
    if (voice.active) return "ready";
    return "idle";
  }
  window.addEventListener("kalki:assistant-state", function (e) { assistant = (e.detail && e.detail.state) || "idle"; });
  window.addEventListener("kalki:voice-state", function (e) { voice = e.detail || {}; });
  if (reduce) return;
  var cur = STATES.idle.slice(), ra = 0, rb = 0, phase = 0, last = performance.now();
  function frame(now) {
    var dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!document.hidden) {
      var target = STATES[currentState()], k = 1 - Math.exp(-dt * 3);
      for (var i = 0; i < 5; i++) cur[i] += (target[i] - cur[i]) * k;
      ra = (ra + cur[0] * dt) % 360; rb = (rb + cur[1] * dt) % 360;
      phase += cur[2] * dt * Math.PI * 2;
      var wave = (Math.sin(phase) + 1) / 2;
      window.jarvisLevel = Math.max(0, Math.min(1, (cur[3] - 0.05) / 0.11));
      root.style.setProperty("--jc-ra", ra.toFixed(2) + "deg");
      root.style.setProperty("--jc-rb", rb.toFixed(2) + "deg");
      root.style.setProperty("--jc-p", (0.9 + wave * cur[3] * 4).toFixed(3));
      root.style.setProperty("--jc-g", (cur[4] * (0.7 + wave * 0.3)).toFixed(3));
      root.style.setProperty("--jc-s", (1 + (wave - 0.5) * cur[3] * 0.3).toFixed(4));
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
