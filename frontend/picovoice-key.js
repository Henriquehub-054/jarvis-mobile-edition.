(() => {
  const input = document.getElementById("picovoice-access-key");
  const status = document.getElementById("picovoice-key-status");
  const save = document.getElementById("save-picovoice-key");
  const clear = document.getElementById("clear-picovoice-key");
  if (!input || !status || !save || !clear) return;

  const native = () => {
    try { const n = window.JarvisNative; return n && n.hasPicovoiceKey ? n : null; }
    catch (_) { return null; }
  };
  const say = (text, state = "") => {
    status.textContent = text;
    status.classList.toggle("is-saved", state === "saved");
    status.classList.toggle("is-error", state === "error");
  };
  const refresh = () => {
    const n = native();
    if (!n) return say("Disponível só no app Android.", "error");
    if (n.hasPicovoiceKey()) say("AccessKey salva com criptografia. Desligue e ligue a wake word para aplicar.", "saved");
    else say("Nenhuma AccessKey salva.");
  };

  save.addEventListener("click", () => {
    const n = native();
    if (!n) return say("Disponível só no app Android.", "error");
    const value = input.value.trim();
    if (!/^[A-Za-z0-9+/=]{40,120}$/.test(value)) return say("Formato inválido. Copie a AccessKey inteira do Picovoice Console.", "error");
    if (!n.savePicovoiceKey(value)) return say("Não consegui salvar. Tente de novo.", "error");
    input.value = "";
    refresh();
  });
  clear.addEventListener("click", () => {
    const n = native();
    if (n) n.clearPicovoiceKey();
    input.value = "";
    refresh();
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); save.click(); } });
  refresh();
})();
