window.kalkiAssistantState = window.kalkiAssistantState || "idle";
window.kalkiVoiceState = window.kalkiVoiceState || { active: false, listening: false, processing: false, status: "" };
function publishKalkiAssistantState(state) {
    window.kalkiAssistantState = state;
    window.dispatchEvent(new CustomEvent("kalki:assistant-state", { detail: { state } }));
    if (state === "solving") window.ensureKalkiEffects?.();
}

document.addEventListener("DOMContentLoaded", () => {
    const chatBox = document.getElementById("chat");
    const messageInput = document.getElementById("msg");
    const sendButton = document.getElementById("send");
    const clearButton = document.getElementById("clear-btn");
    const micButton = document.getElementById("mic-btn");
    const settingsToggle = document.getElementById("settings-toggle");
    const voiceSettings = document.getElementById("voice-settings");
    const apiKeyInput = document.getElementById("gemini-api-key");
    const apiKeyStatus = document.getElementById("gemini-key-status");
    const apiKeySettings = document.getElementById("gemini-api-settings");
    const saveApiKeyButton = document.getElementById("save-api-key");
    const clearApiKeyButton = document.getElementById("clear-api-key");
    const ttsAutoRead = document.getElementById("tts-auto-read");
    const ttsStopButton = document.getElementById("tts-stop-button");
    const ttsStatus = document.getElementById("tts-status");
    const ttsVoiceSelect = document.getElementById("tts-voice-select");
    const ttsVoiceHelp = document.getElementById("tts-voice-help");
    const voiceInputLanguage = document.getElementById("voice-input-language");
    const voiceModeStatus = document.getElementById("voice-mode-status");
    const desktopPairCodeInput = document.getElementById("desktop-pair-code");
    const desktopPairButton = document.getElementById("desktop-pair-button");
    const desktopUnpairButton = document.getElementById("desktop-unpair-button");
    const desktopAgentStatus = document.getElementById("desktop-agent-status");

    const MEMORY_KEY = "jarvis_chat_memory";
    const TTS_AUTO_READ_KEY = "kalki.tts.autoRead";
    const TTS_VOICE_KEY = "kalki.tts.voiceURI";
    const VOICE_INPUT_LANGUAGE_KEY = "kalki.voice.inputLanguage";
    const VOICE_STOP_PHRASES = new Set([
        "stop", "stop voice", "stop voice chat", "stop voice mode", "stop listening", "stop talking", "end voice chat", "end conversation", "voice off", "turn off voice", "turn off voice chat", "pause voice", "pause voice chat", "cancel voice", "cancel voice chat", "quit voice", "quit voice chat", "goodbye", "that's all", "that's enough",
        "aapu", "aapeyi", "aapey", "aapandi", "voice aapu", "voice aapeyi", "voice aapey", "voice aapandi", "chaalu", "chalu",
        "ఆపు", "ఆపేయి", "ఆపండి", "చాలు", "వాయిస్ ఆపు", "వాయిస్ ఆపేయి", "వాయిస్ ఆపండి", "మాట్లాడటం ఆపు", "మాట్లాడడం ఆపండి", "వినడం ఆపు", "వినడం ఆపండి"
    ]);
    const DESKTOP_AGENT_URL = "http://127.0.0.1:43187";
    let desktopSessionToken = null;
    let activeUtterance = null;
    let activeSpeakButton = null;
    let voiceConversationActive = false;
    let voiceTurnPending = false;
    let recognitionStarting = false;
    let voiceRestartTimer = null;
    const API_KEY_STORAGE = "jarvis_api_key";
    const BACKEND_BASE_URL = ""; // coloque aqui a URL do SEU backend (opcional). Vazio = tudo local, nada sai pro servidor de terceiros.
    const BACKEND_HEALTH_URL = BACKEND_BASE_URL ? BACKEND_BASE_URL + "/api/health" : "";
    const BACKEND_COMMAND_URL = BACKEND_BASE_URL ? BACKEND_BASE_URL + "/api/command" : "";
    const INTERACTION_URL = BACKEND_BASE_URL ? BACKEND_BASE_URL + "/api/interaction/analyze" : "";
    function conversationPreferences() { try { return Object.assign({}, JSON.parse(localStorage.getItem("kalki.preferences") || "{}"), JSON.parse(localStorage.getItem("kalki.conversation") || "{}")); } catch (_) { return {}; } }
    async function analyzeInteraction(text) {
        if (!INTERACTION_URL) return null;
        try { const prefs = conversationPreferences(); const r = await fetch(INTERACTION_URL, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({text, messages:readMemory().slice(-12), profile:{displayName:prefs.name||"", language:prefs.language||"auto", responseStyle:prefs.style||"short"}, preferences:{askFollowUps:prefs.followUps !== false}})}); return r.ok ? await r.json() : null; } catch (_) { return null; }
    }

    async function sendBackendCommand(text) {
        if (!BACKEND_COMMAND_URL) throw new Error("Backend não configurado.");
        const response = await fetch(BACKEND_COMMAND_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.ok) {
            throw new Error(data.message || "Backend command bridge unavailable.");
        }
        return data.result || {};
    }

    async function checkBackendStatus() {
        if (!BACKEND_HEALTH_URL) return;
        try {
            await fetch(BACKEND_HEALTH_URL, { cache: "no-store" });
        } catch (_) {
            // Keep connection diagnostics out of the conversation surface.
        }
    }

    // Fallback models: first one busy ayithe next model try avutundi
    const MODEL_NAMES = [
        "gemini-3.6-flash",
        "gemini-3.5-flash",
        "gemini-3.1-flash-lite"
    ];

    let recognition = null;
    let isListening = false;

    function readMemory() {
        try {
            return JSON.parse(localStorage.getItem(MEMORY_KEY) || "[]");
        } catch (error) {
            return [];
        }
    }

    function saveMemory(memory) {
        localStorage.setItem(
            MEMORY_KEY,
            JSON.stringify(memory.slice(-30))
        );
    }

    function addToMemory(sender, text, type) {
        const memory = readMemory();
        memory.push({ sender, text, type });
        saveMemory(memory);
    }

    function showMessage(sender, text, type, save = true) {
        if (!chatBox) return;

        const message = document.createElement("div");
        message.className = type === "user" ? "msg user" : "msg";

        const senderElement = document.createElement("strong");
        const displaySender = sender === "J.A.R.V.I.S" ? "Jarvis" : sender;
        senderElement.textContent = `${displaySender}: `;

        message.appendChild(senderElement);
        message.appendChild(document.createTextNode(text));
        const canSpeak = type === "ai" && sender !== "SYSTEM" && sender !== "YOU";
        let speakButton = null;
        if (canSpeak) {
            speakButton = document.createElement("button");
            speakButton.type = "button";
            speakButton.className = "speak-button";
            speakButton.textContent = "🔊 Ouvir";
            speakButton.setAttribute("aria-label", `Read ${displaySender}'s reply aloud`);
            speakButton.setAttribute("aria-pressed", "false");
            speakButton.addEventListener("click", () => {
                if (activeSpeakButton === speakButton && window.speechSynthesis?.speaking) stopSpeaking();
                else speak(text, speakButton);
            });
            message.appendChild(speakButton);
        }

        chatBox.appendChild(message);
        document.body.classList.toggle("has-conversation", chatBox.children.length > 0);
        chatBox.scrollTop = chatBox.scrollHeight;

        if (save) addToMemory(sender, text, type);
        if (save && canSpeak && (ttsAutoRead?.checked || voiceConversationActive)) speak(text, speakButton);
    }

    function loadSavedChat() {
        const memory = readMemory();
        const transientStatus = new Set([
            "System online. AI brain ready.",
            "Secure backend and WhatsApp bridge online. Explicit commands only.",
            "Backend online. WhatsApp bridge is not connected.",
            "Backend connection unavailable. Local AI mode active."
        ]);
        memory.forEach((item) => {
            if (transientStatus.has(String(item.text || "").trim())) return;
            const sender = item.sender === "J.A.R.V.I.S" ? "Jarvis" : item.sender;
            showMessage(sender || "Jarvis", item.text || "", item.type || "ai", false);
        });
    }

    function nativeKeyStore() {
        try { const n = window.JarvisNative; return n && n.hasSecureStore && n.hasSecureStore() ? n : null; }
        catch (_) { return null; }
    }

    function getApiKey() {
        const native = nativeKeyStore();
        if (native) {
            try {
                let key = (native.getApiKey() || "").trim();
                if (!key) { // migra uma chave antiga que estava em texto puro no localStorage
                    const legacy = (localStorage.getItem(API_KEY_STORAGE) || "").trim();
                    if (legacy) {
                        key = legacy;
                        if (native.saveApiKey(legacy)) localStorage.removeItem(API_KEY_STORAGE);
                    }
                }
                return key;
            } catch (_) { return ""; }
        }
        try { return (localStorage.getItem(API_KEY_STORAGE) || "").trim(); }
        catch (_) { return ""; }
    }

    function setApiKeyStatus(message, state = "") {
        if (!apiKeyStatus) return;
        apiKeyStatus.textContent = message;
        apiKeyStatus.classList.toggle("is-saved", state === "saved");
        apiKeyStatus.classList.toggle("is-error", state === "error");
    }

    function refreshApiKeyStatus() {
        if (apiKeyInput) apiKeyInput.value = ""; // Never place a saved secret back into the visible field.
        setApiKeyStatus(getApiKey()
            ? "Key saved locally · not verified with Google."
            : "Nenhuma chave salva neste celular.", getApiKey() ? "saved" : "");
    }

    function saveApiKey() {
        const value = apiKeyInput?.value.trim() || "";
        if (!value) {
            setApiKeyStatus("Cole primeiro a sua chave do Gemini. Nada foi salvo.", "error");
            apiKeyInput?.focus();
            return;
        }
        // Shape check only. This neither contacts Google nor authenticates the key.
        const plausibleGeminiKey = /^(?:AIza[A-Za-z0-9_-]{20,96}|AQ\.[A-Za-z0-9_-]{20,96})$/.test(value);
        if (!plausibleGeminiKey) {
            setApiKeyStatus("Use uma chave que começa com AIza… (Google AI Studio). Nada foi salvo.", "error");
            apiKeyInput?.focus();
            return;
        }
        try {
            const native = nativeKeyStore();
            if (native) {
                if (!native.saveApiKey(value)) throw new Error("keystore");
                localStorage.removeItem(API_KEY_STORAGE);
            } else {
                localStorage.setItem(API_KEY_STORAGE, value);
            }
            if (apiKeyInput) apiKeyInput.value = "";
            setApiKeyStatus("Key saved locally · format looks plausible only; Google has not verified it.", "saved");
        } catch (_) {
            setApiKeyStatus("Não consegui salvar. Confira o armazenamento do celular e tente de novo.", "error");
        }
    }

    function clearApiKey() {
        try { const n = nativeKeyStore(); if (n) n.clearApiKey(); localStorage.removeItem(API_KEY_STORAGE); }
        catch (_) { setApiKeyStatus("Não consegui apagar a chave.", "error"); return; }
        if (apiKeyInput) apiKeyInput.value = "";
        setApiKeyStatus("Saved key cleared from this browser/device.");
    }

    function openApiKeySettings() {
        if (voiceSettings) voiceSettings.hidden = false;
        if (settingsToggle) settingsToggle.setAttribute("aria-expanded", "true");
        document.body.classList.add("menu-open");
        setApiKeyStatus("Para o Jarvis conversar, cole sua chave do Gemini aqui.", "error");
        window.setTimeout(() => {
            apiKeySettings?.scrollIntoView({ behavior: "smooth", block: "center" });
            apiKeyInput?.focus({ preventScroll: true });
        }, 180);
    }

    async function askGemini(interaction = null) {
        const apiKey = getApiKey();

        if (!apiKey) {
            throw new Error("API key enter cheyyaledu.");
        }

        const contents = readMemory()
            .filter((item) => item.type === "user" || item.type === "ai")
            .slice(-20)
            .map((item) => ({
                role: item.type === "user" ? "user" : "model",
                parts: [{ text: item.text }]
            }));

        const apiBase =
            "https://generativelanguage.googleapis.com/v1beta/models/";

        let lastError = "AI connection failed.";

        for (const modelName of MODEL_NAMES) {
            try {
                const apiUrl = apiBase + modelName + ":generateContent";

                const response = await fetch(apiUrl, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "x-goog-api-key": apiKey
                    },
                    body: JSON.stringify({
                        systemInstruction: {
                            parts: [{
                                text: `You are Jarvis (by Henrique), a warm personal assistant who speaks naturally like a helpful friend, not a robotic list generator. Acknowledge statements, show empathy for emotions, ask at most one relevant follow-up when useful, clarify incomplete requests, and offer one sensible next step. Always answer in Brazilian Portuguese unless the user speaks another language (Telugu/English also fine if they use it). Never invent calendar, task, weather, connector, or memory facts. Never claim durable memory beyond the conversation supplied. External actions remain explicit and confirmation-gated; do not send, schedule, or act in the background. ${interaction?.guidance?.tone || "Match the user’s language naturally."} ${interaction?.guidance?.style === "detailed" ? "Give a helpful explanation." : "Prefer concise, human replies."} Recent-context available: ${Boolean(interaction?.signals?.continuityAvailable)}.`
                            }]
                        },
                        contents
                    })
                });

                const data = await response.json();

                if (response.ok) {
                    const reply =
                        data?.candidates?.[0]?.content?.parts?.[0]?.text;

                    if (reply) return reply;
                    lastError = "AI nundi reply raledu.";
                    continue;
                }

                lastError =
                    data?.error?.message || "AI connection failed.";

                const temporaryProblem =
                    /high demand|temporar|quota|rate|unavailable|overload|busy|deprecated|not found/i;

                if (!temporaryProblem.test(lastError)) {
                    break;
                }
            } catch (error) {
                lastError = error.message;
            }
        }

        throw new Error(lastError);
    }

    function resetSpeakButton() {
        if (activeSpeakButton?.isConnected) {
            activeSpeakButton.textContent = "🔊 Ouvir";
            activeSpeakButton.setAttribute("aria-pressed", "false");
        }
        activeSpeakButton = null;
        activeUtterance = null;
    }

    function stopSpeaking(resumeVoice = true) {
        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
        resetSpeakButton();
        if (resumeVoice && voiceConversationActive) scheduleVoiceListening(350);
    }

    function speak(text, button = null) {
        if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
            if (ttsStatus) ttsStatus.textContent = "Text-to-speech is not supported by this browser.";
            if (voiceConversationActive) scheduleVoiceListening(500);
            return;
        }
        stopSpeaking(false);
        if (voiceConversationActive && isListening && recognition) {
            try { recognition.stop(); } catch (_) { /* Already stopped by the browser. */ }
        }
        const utterance = new SpeechSynthesisUtterance(String(text));
        const voices = window.speechSynthesis.getVoices();
        const selectedVoice = getSelectedTtsVoice(voices);
        if (selectedVoice) {
            utterance.voice = selectedVoice;
            utterance.lang = selectedVoice.lang || "en-IN";
        } else {
            const hasTeluguScript = Array.from(String(text)).some((character) => {
                const codePoint = character.codePointAt(0) || 0;
                return codePoint >= 0x0C00 && codePoint <= 0x0C7F;
            });
            utterance.lang = hasTeluguScript ? "te-IN" : (voiceInputLanguage?.value || "pt-BR");
        }
        utterance.rate = 0.96;
        activeUtterance = utterance;
        activeSpeakButton = button;
        if (button) {
            button.textContent = "⏹ Parar";
            button.setAttribute("aria-pressed", "true");
        }
        utterance.onend = () => {
            if (activeUtterance !== utterance) return;
            resetSpeakButton();
            if (voiceConversationActive) scheduleVoiceListening(550);
        };
        utterance.onerror = () => {
            if (activeUtterance !== utterance) return;
            resetSpeakButton();
            if (voiceConversationActive) scheduleVoiceListening(700);
        };
        window.speechSynthesis.speak(utterance);
    }

    // Skill router: no background actions. A skill runs only after an explicit command.
    const SKILL_REGISTRY = {
        whatsapp: { name: "WhatsApp", keywords: /\bwhatsapp|message|reply|chat\b/i },
        youtube: { name: "YouTube", keywords: /\b(youtube|video)\b/i },
        search: { name: "Web Search", keywords: /\b(search|google|web|news|weather)\b/i },
        email: { name: "Email", keywords: /\b(email|mail|gmail|outlook)\b/i },
        calendar: { name: "Calendar", keywords: /\b(calendar|schedule|meeting|event)\b/i },
        tasks: { name: "Tasks and Reminders", keywords: /\b(task|reminder|todo)\b/i },
        drive: { name: "Cloud Files", keywords: /\b(drive|file|folder|upload|download)\b/i },
        documents: { name: "Documents", keywords: /\b(pdf|word|docx|excel|xlsx|spreadsheet|powerpoint|pptx)\b/i },
        travel: { name: "Travel", keywords: /\b(flight|hotel|travel|trip)\b/i },
        places: { name: "Places and Restaurants", keywords: /\b(restaurant|place|shop|directions)\b/i },
        prices: { name: "Price Comparison", keywords: /\b(price|cost|cheap|compare|buy)\b/i },
        media: { name: "Image and Media", keywords: /\b(image|photo|picture|edit)\b/i },
        automation: { name: "Multi-step Automation", keywords: /\b(automate|automation|workflow)\b/i },
        memory: { name: "Personal Memory", keywords: /\b(remember|memory|save this)\b/i }
    };

    function detectSkill(text) {
        return Object.entries(SKILL_REGISTRY)
            .find(([, skill]) => skill.keywords.test(text))?.[0] || null;
    }
    function normalizeVoiceStopPhrase(text) {
        return String(text || "").normalize("NFC").toLowerCase()
            .replace(/^\s*(?:kalki|కల్కి)[,\s]*/i, "")
            .replace(/[.,!?;:…]+/g, " ")
            .replace(/\s+/g, " ").trim()
            .replace(/\s+(?:please|now)$/i, "").trim();
    }
    function detectEverydayTool(text) {
        if (/\b(time|what time|samayam)\b/i.test(text)) return "time";
        if (/\b(weather|temperature|varsham)\b/i.test(text)) return "weather";
        if (/\b(timer|countdown|alarm)\b/i.test(text)) return "timer";
        if (/\b(dice|roll|coin|flip|head|tail)\b/i.test(text)) return "dice";
        if (/\b(joke|funny)\b/i.test(text)) return "joke";
        if (/\b(motivat|inspire|quote)\b/i.test(text)) return "motivation";
        if (/\b(tech news|ai news)\b/i.test(text)) return "techNews";
        if (/\b(translate|telugu lo)\b/i.test(text)) return "translate";
        if (/\b(currency|convert|exchange rate|rupees?|inr|dollar)\b/i.test(text)) return "currency";
        if (/\b(meaning|define|dictionary)\b/i.test(text)) return "meaning";
        if (/\b(password)\b/i.test(text)) return "password";
        if (/\b(wikipedia|wiki)\b/i.test(text)) return "wikipedia";
        if (/\b(open|launch)\s+(youtube|yt)\b/i.test(text)) return "openYouTube";
        if (/\b(open|launch)\s+google\b/i.test(text)) return "openGoogle";
        if (/\b(youtube)\b.*\b(song|search|play)\b/i.test(text)) return "youtubeSearch";
        if (/\b(bitcoin|btc)\b/i.test(text)) return "bitcoin";
        return null;
    }

    // Normalize common English–Telugu (and Telugu transliteration) phrases before routing.
    function normalizeCommand(text) {
        return text.trim()
            .replace(/\b(chey|cheyyi|cheyyandi|kavali)\b/gi, "do")
            .replace(/\b(teruvu|open\s+chey|open\s+cheyyi)\b/gi, "open")
            .replace(/\b(pampu|pampinch(u|andi)?|send\s+chey)\b/gi, "send")
            .replace(/\b(cheppu|chepp(u|andi)?|teliyajey)\b/gi, "tell me")
            .replace(/\b(latest)\s+AI\s+(news|vishayalu)\b/gi, "search latest AI news")
            .replace(/\s+/g, " ").trim();
    }

    function isExplicitAction(text) {
        return /\b(open|launch|start|send|reply|message|tell|search|find|create|add|schedule|show|read|do)\b/i.test(text)
            || /చెప్పు|పంపు|చూడు|వెతుకు|తెరువు|చేయి|చెయ్/i.test(text);
    }

    function openWhatsApp() {
        // Non-HTTP scheme is handled by the Android wrapper and cannot send a message.
        const whatsappUrl = "whatsapp://send";
        showMessage("J.A.R.V.I.S", "Abrindo o WhatsApp. Nenhuma mensagem foi enviada.", "ai");
        window.location.href = whatsappUrl;
    }
    function handleLocalCommand(text) {
        const command = normalizeCommand(text);
        if (/\b(open|launch|start)\s+(the\s+)?whatsapp\b/i.test(command)
            || /\bwhatsapp\s+(open|launch|start)\b/i.test(command)) {
            if (voiceConversationActive) stopVoiceConversation(true, "Voice chat stopped while opening WhatsApp.");
            openWhatsApp();
            return true;
        }
        return false;
    }

    function setDesktopAgentStatus(message, state = "") {
        if (!desktopAgentStatus) return;
        desktopAgentStatus.textContent = message;
        desktopAgentStatus.classList.toggle("is-saved", state === "connected");
        desktopAgentStatus.classList.toggle("is-error", state === "error");
    }

    function openVoiceSettingsPanel() {
        if (voiceSettings) voiceSettings.hidden = false;
        if (settingsToggle) settingsToggle.setAttribute("aria-expanded", "true");
        document.body.classList.add("menu-open");
    }

    async function pairDesktopAgent() {
        const code = desktopPairCodeInput?.value.trim() || "";
        if (code.length !== 8 || Array.from(code).some((character) => character < "0" || character > "9")) {
            setDesktopAgentStatus("Enter the 8-digit one-time code shown in the desktop agent terminal.", "error");
            desktopPairCodeInput?.focus();
            return;
        }
        if (!window.isSecureContext) {
            setDesktopAgentStatus("Open Jarvis over HTTPS on the same computer as the agent.", "error");
            return;
        }
        setDesktopAgentStatus("Connecting to the local desktop agent…");
        try {
            const response = await fetch(`${DESKTOP_AGENT_URL}/v1/pair`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ code })
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data.ok || !data.token) throw new Error(data.message || "Pairing failed.");
            desktopSessionToken = data.token;
            if (desktopPairCodeInput) desktopPairCodeInput.value = "";
            setDesktopAgentStatus("Paired for this browser session. Each desktop action still needs approval.", "connected");
            refreshPendingDesktopApprovals(true);
        } catch (error) {
            const message = error?.message && error.message !== "Failed to fetch"
                ? error.message
                : "Could not reach the agent. Start it on this computer, allow local-network access, and try again.";
            setDesktopAgentStatus(message, "error");
        }
    }

    function refreshPendingDesktopApprovals(connected) {
        chatBox?.querySelectorAll('.desktop-action-card[data-desktop-state="pending"]').forEach((card) => {
            const approve = card.querySelector(".desktop-approve-button");
            const status = card.querySelector(".desktop-action-status");
            if (approve) approve.disabled = !connected;
            if (status) status.textContent = connected
                ? "Nothing happens until you approve."
                : "Pair the desktop in Settings before approving.";
        });
    }

    function detectDesktopAction(text) {
        const normalized = normalizeCommand(text).replace(/[.!?]+$/g, "").trim();
        const names = "calculator|calc|notes|notepad|text editor|browser|web browser";
        const forward = normalized.match(new RegExp(`^(?:please\\s+)?(?:open|launch|start)\\s+(?:the\\s+)?(${names})(?:\\s+please)?$`, "i"));
        const reverse = normalized.match(new RegExp(`^(${names})\\s+(?:open|launch|start)$`, "i"));
        const requested = (forward?.[1] || reverse?.[1] || "").toLowerCase();
        if (!requested) return null;
        if (requested === "calculator" || requested === "calc") return { id: "calculator", label: "Calculator" };
        if (requested === "notes" || requested === "notepad" || requested === "text editor") return { id: "notes", label: "the text editor" };
        return { id: "browser", label: "a blank tab in your default browser" };
    }

    async function executeDesktopAction(action) {
        if (!desktopSessionToken) throw new Error("Pair this desktop in Settings first.");
        const response = await fetch(`${DESKTOP_AGENT_URL}/v1/command`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${desktopSessionToken}`
            },
            body: JSON.stringify({ action })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.ok) {
            if (response.status === 401) {
                desktopSessionToken = null;
                setDesktopAgentStatus("This browser lost its pairing. Restart the agent to create a fresh code.", "error");
                refreshPendingDesktopApprovals(false);
            }
            throw new Error(data.message || "Desktop action was not completed.");
        }
        return data.message || "Desktop action completed.";
    }

    function showDesktopApprovalCard(action) {
        if (!chatBox) return;
        const card = document.createElement("div");
        card.className = "msg desktop-action-card";
        card.dataset.desktopState = "pending";
        const title = document.createElement("strong");
        title.textContent = "Jarvis desktop action";
        const copy = document.createElement("p");
        copy.textContent = `Open ${action.label} on the paired computer?`;
        const status = document.createElement("p");
        status.className = "desktop-action-status";
        status.textContent = desktopSessionToken ? "Nothing happens until you approve." : "Pair the desktop in Settings before approving.";
        const actions = document.createElement("div");
        actions.className = "desktop-action-buttons";
        const approve = document.createElement("button");
        approve.type = "button";
        approve.className = "desktop-approve-button";
        approve.textContent = "Approve & open";
        approve.disabled = !desktopSessionToken;
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "desktop-cancel-button";
        cancel.textContent = "Cancel";
        actions.append(approve, cancel);
        card.append(title, copy, status, actions);
        if (!desktopSessionToken) {
            const settingsButton = document.createElement("button");
            settingsButton.type = "button";
            settingsButton.className = "desktop-settings-button";
            settingsButton.textContent = "Open Settings to pair";
            settingsButton.addEventListener("click", openVoiceSettingsPanel);
            card.appendChild(settingsButton);
        }
        cancel.addEventListener("click", () => { card.dataset.desktopState = "cancelled"; status.textContent = "Cancelled. Nothing was opened."; actions.remove(); });
        approve.addEventListener("click", async () => {
            approve.disabled = true;
            cancel.disabled = true;
            status.textContent = "Waiting for the local agent…";
            try {
                const result = await executeDesktopAction(action.id);
                card.dataset.desktopState = "completed";
                status.textContent = result;
            } catch (error) {
                status.textContent = error.message || "Desktop action failed. Nothing else was attempted.";
            }
        });
        chatBox.appendChild(card);
        document.body.classList.add("has-conversation");
        chatBox.scrollTop = chatBox.scrollHeight;
    }

    // ===== PT-TOOLS-BEGIN: ferramentas do Jarvis em português (rodam no celular, sem servidor) =====
    const ptFold = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
        .replace(/[?!;,]+/g, " ").replace(/\.+$/g, "").replace(/\s+/g, " ").trim();
    const PT_NUM_WORDS = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, quinze: 15, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60 };
    const PT_JOKES = [
        "O que o pato disse pra pata? Vem Quá!",
        "Por que o computador foi ao médico? Porque estava com um vírus.",
        "Por que o livro de matemática ficou triste? Porque tinha muitos problemas.",
        "O que a impressora falou pra outra? Essa folha é sua ou é impressão minha?",
        "Por que o jacaré tirou o filho da escola? Porque ele réptil de ano.",
        "Qual é o animal mais antigo? A zebra, porque é em preto e branco.",
        "O que o zero disse pro oito? Que cinto bonito!",
        "Qual é o cúmulo da paciência? Esperar o Wi-Fi do vizinho conectar."
    ];
    const PT_QUOTES = [
        "Pequenos passos todos os dias viram grandes resultados.",
        "Seu eu do futuro vai agradecer por você ter começado hoje.",
        "Não precisa ser perfeito, precisa ser feito.",
        "A disciplina leva você aonde a motivação não alcança.",
        "Cair faz parte. Levantar é o que conta.",
        "Um dia ruim não apaga o caminho que você já andou.",
        "Foco no próximo passo, não na escada inteira.",
        "Quem começa mal-feito já está na frente de quem nunca começou."
    ];
    const PT_WMO = { 0: "céu limpo", 1: "quase limpo", 2: "parcialmente nublado", 3: "nublado", 45: "neblina", 48: "neblina com geada", 51: "garoa fraca", 53: "garoa", 55: "garoa forte", 61: "chuva fraca", 63: "chuva", 65: "chuva forte", 71: "neve fraca", 73: "neve", 75: "neve forte", 80: "pancadas de chuva fracas", 81: "pancadas de chuva", 82: "pancadas de chuva fortes", 95: "trovoadas", 96: "trovoadas com granizo", 99: "trovoadas com granizo forte" };
    const PT_CITY_KEY = "mangos.city";

    function ptNumber(token) {
        if (!token) return NaN;
        const t = String(token).replace(",", ".");
        if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
        return PT_NUM_WORDS[t] ?? NaN;
    }
    function ptDurationSeconds(f) {
        if (/\bmeia hora\b/.test(f)) return 1800;
        const m = f.match(/(\d+(?:[.,]\d+)?|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|quinze|vinte|trinta|quarenta|cinquenta|sessenta)\s+(segundos?|minutos?|horas?)\b/);
        if (!m) return 0;
        const n = ptNumber(m[1]);
        if (!(n > 0)) return 0;
        return Math.round(n * (m[2].startsWith("hora") ? 3600 : m[2].startsWith("min") ? 60 : 1));
    }
    function ptDurationText(s) {
        if (s < 60) return s + (s === 1 ? " segundo" : " segundos");
        if (s < 3600) { const m = Math.round(s / 60); return m + (m === 1 ? " minuto" : " minutos"); }
        const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
        return h + (h === 1 ? " hora" : " horas") + (m ? " e " + m + " min" : "");
    }
    function ptClock(f) {
        const m = f.match(/\b(\d{1,2}):(\d{2})\b/) || f.match(/\b(\d{1,2})\s*h(?:oras?)?(?:\s*(\d{2}))?\b/) || f.match(/\bas\s+(\d{1,2})(?:\s+e\s+(\d{2}))?\b/);
        if (!m) return null;
        let h = Number(m[1]);
        const mi = Number(m[2] || 0);
        if (/\b(tarde|noite)\b/.test(f) && h < 12) h += 12;
        if (h > 23 || mi > 59) return null;
        return [h, mi];
    }
    function ptNative(name, ...args) {
        try {
            const bridge = window.JarvisNative;
            if (bridge && typeof bridge[name] === "function") return bridge[name](...args);
        } catch (_) { /* Bridge unavailable. */ }
        return undefined;
    }
    function ptOpenLink(url) {
        if (!/^https:\/\//i.test(url)) return false;
        if (ptNative("openUrl", url) !== undefined) return true;
        try { window.open(url, "_blank", "noopener"); return true; } catch (_) { return false; }
    }
    function ptOpenApp(key) {
        if (key === "whatsapp") { ptNative("openWhatsApp"); return; }
        if (key === "camera") { ptNative("openCamera"); return; }
        if (key === "settings") { try { window.JarvisAdvanced?.launchSafeIntent("open_settings"); } catch (_) { /* ignore */ } return; }
        if (ptNative("openApp", key) !== undefined) return;
        const web = { youtube: "https://www.youtube.com/", instagram: "https://www.instagram.com/", spotify: "https://open.spotify.com/", maps: "https://www.google.com/maps", chrome: "https://www.google.com/" };
        if (web[key]) ptOpenLink(web[key]);
    }
    async function ptFetchJson(url) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        try {
            const response = await fetch(url, { signal: controller.signal });
            if (!response.ok) throw new Error("HTTP " + response.status);
            return await response.json();
        } finally { clearTimeout(timer); }
    }
    const ptBRL = (v) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    const ptPick = (list) => list[Math.floor(Math.random() * list.length)];

    async function runPtTool(raw) {
        const f = ptFold(raw);
        if (!f) return null;

        // Timer / lembrete / alarme
        const dur = ptDurationSeconds(f);
        if (dur > 0 && /\b(timer|temporizador|cronometro|alarme|avis\w*|lembr\w*|daqui a|despert\w*|acord\w*)/.test(f)) {
            const ok = ptNative("setTimer", dur, "Jarvis");
            if (ok === false) return { message: "Não achei um app de relógio no celular para criar o timer." };
            if (ok === undefined) {
                window.setTimeout(() => {
                    const text = "⏰ Tempo acabou! (" + ptDurationText(dur) + ")";
                    showMessage("Jarvis", text, "ai");
                    if (!ttsAutoRead?.checked && !voiceConversationActive) speak(text);
                }, dur * 1000);
                return { message: "Pronto, aviso você em " + ptDurationText(dur) + ". Deixe o Jarvis aberto para eu avisar." };
            }
            return { message: "Timer de " + ptDurationText(dur) + " criado no relógio do celular." };
        }
        if (/\b(alarme|despert\w*|acord\w*)/.test(f) && !dur) {
            const clock = ptClock(f);
            if (clock) {
                const ok = ptNative("setAlarm", clock[0], clock[1], "Jarvis");
                const hh = String(clock[0]).padStart(2, "0") + ":" + String(clock[1]).padStart(2, "0");
                if (ok === undefined || ok === false) return { message: "Não consegui criar o alarme automaticamente. Abra o app de Relógio e crie um alarme para " + hh + "." };
                return { message: "Alarme criado para " + hh + "." };
            }
        }

        // Hora e data
        if (/\bque horas (sao|e)\b|\bhoras agora\b|\bhora certa\b|\b(diz|diga|fala|fale) (a )?hora\b/.test(f)) {
            return { message: "Agora são " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) + "." };
        }
        if (/\bque dia (e|eh) hoje\b|\bdata de hoje\b|\bqual (e )?a data\b|\bdia da semana\b/.test(f)) {
            return { message: "Hoje é " + new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + "." };
        }

        // Moeda, dado, piada, frase, senha
        if (/\bcara ou coroa\b|\b(jog\w+|gira\w*|lanca\w*) (uma )?moeda\b/.test(f)) {
            return { message: Math.random() < 0.5 ? "Deu cara!" : "Deu coroa!" };
        }
        if (/\b(jog\w+|rol\w+|lanca\w*) (um |o )?dado\b/.test(f)) {
            const sides = Math.min(1000, Math.max(2, Number((f.match(/dado de (\d+)/) || [])[1]) || 6));
            return { message: "Deu " + (1 + Math.floor(Math.random() * sides)) + " (dado de " + sides + " lados)." };
        }
        if (/\bpiada\b|\bme faz rir\b/.test(f)) return { message: ptPick(PT_JOKES) };
        if (/\bmotiva\w*|\bme inspira\b|\bme anima\b|\bfrase do dia\b/.test(f)) return { message: ptPick(PT_QUOTES) };
        if (/\b(gera\w*|cria\w*|faz|fazer)\b.*\bsenha\b/.test(f)) {
            const asked = Number((f.match(/(\d{1,2})\s*(?:caracteres|digitos|letras)?/) || [])[1]) || 16;
            const length = Math.min(64, Math.max(8, asked));
            const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*_-+=";
            const bytes = new Uint32Array(length);
            crypto.getRandomValues(bytes);
            let password = "";
            for (let i = 0; i < length; i += 1) password += chars[bytes[i] % chars.length];
            return { message: "Senha forte de " + length + " caracteres (não fica salva): " + password, speak: false };
        }

        // Brawl Stars (jogo)
        if (/\bbrawl( ?stars?)?\b/.test(f) && /\b(abr\w+|inicia\w*|jog\w+|bora|vamos|quero|chama\w*|abre)\b/.test(f)) {
            ptOpenApp("brawlstars");
            return { message: "Abrindo o Brawl Stars. Bom jogo!" };
        }

        // Abrir apps
        const appMatch = f.match(/^(?:por favor )?(?:abr(?:ir|a|e)|inicia(?:r)?|chama(?:r)?)\s+(?:o |a |os |as )?(?:app |aplicativo )?(?:do |da )?(whatsapp|zapzap|zap|instagram|insta|spotify|you ?tube|chrome|navegador|google maps|maps|mapas|camera|configuracoes|ajustes|google)(?: por favor)?$/);
        if (appMatch) {
            const name = appMatch[1];
            if (name === "google") { ptOpenLink("https://www.google.com/"); return { message: "Abrindo o Google." }; }
            const key = { zapzap: "whatsapp", zap: "whatsapp", insta: "instagram", "you tube": "youtube", navegador: "chrome", "google maps": "maps", mapas: "maps", configuracoes: "settings", ajustes: "settings" }[name] || name;
            ptOpenApp(key);
            return { message: "Abrindo " + name + ".", speak: false };
        }

        // YouTube e Google
        const verb = /\b(pesquis\w+|procur\w+|busc\w+|toc\w+|coloc\w+|poe|bota\w*|assist\w+)\b/;
        if (/you ?tube/.test(f) && verb.test(f)) {
            const q = f.replace(verb, " ").replace(/\b(no|na|do|o|um|uma) you ?tube\b/g, " ").replace(/you ?tube/g, " ").replace(/\b(por favor|pra mim|a musica|musica)\b/g, " ").replace(/\s+/g, " ").trim();
            if (q) { ptOpenLink("https://www.youtube.com/results?search_query=" + encodeURIComponent(q)); return { message: "Procurando “" + q + "” no YouTube. Nada foi reproduzido sozinho." }; }
            ptOpenApp("youtube");
            return { message: "Abrindo o YouTube." };
        }
        if (/\bgoogle\b|\bgoogla\b/.test(f) && /\b(pesquis\w+|procur\w+|busc\w+|googla)\b/.test(f)) {
            const q = f.replace(/\b(pesquis\w+|procur\w+|busc\w+|googla\w*)\b/, " ").replace(/\b(no |do )?google\b/g, " ").replace(/\b(por favor|pra mim)\b/g, " ").replace(/\s+/g, " ").trim();
            if (q) { ptOpenLink("https://www.google.com/search?q=" + encodeURIComponent(q)); return { message: "Pesquisando “" + q + "” no Google." }; }
        }

        // Mapas
        const mapMatch = f.match(/^(?:como (?:eu )?(?:chego|chegar|vou|ir)(?: la)? (?:em|no|na|para|pra|ate)|rota (?:para|pra|ate)|navegar (?:para|pra|ate)|me leva(?:r)? (?:para|pra|ate|no|na)|abr(?:ir|a|e) (?:o )?mapa (?:de|do|da))\s+(.+)$/);
        if (mapMatch) {
            ptOpenLink("https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(mapMatch[1]));
            return { message: "Abrindo a rota para " + mapMatch[1] + " no mapa." };
        }

        // WhatsApp com mensagem pronta (você confirma o envio)
        if (/\b(mand(?:ar|a|e)|envi(?:ar|a|e))\b/.test(f) && /\b(whatsapp|zap)\b/.test(f)) {
            const number = (f.replace(/[\s()-]/g, "").match(/(\d{10,13})/) || [])[1] || "";
            const textMatch = String(raw).match(/(?:dizendo|falando|escrevendo|mensagem|msg)\s*:?\s+(.+)$/i);
            const msg = textMatch ? textMatch[1].trim() : "";
            const url = "https://wa.me/" + number + (msg ? "?text=" + encodeURIComponent(msg) : "");
            ptOpenLink(url);
            return { message: "Abri o WhatsApp" + (msg ? " com a mensagem pronta" : "") + ". Nada foi enviado: é você quem confirma o envio." };
        }

        // Clima
        if (/\b(clima|previsao|vai chover|chovendo|temperatura (?:em|de|na|no|do|da|hoje|agora|aqui|amanha))\b/.test(f) && !/\b(ebulicao|fusao|corporal|cpu|processador|maquina)\b/.test(f)) {
            const cityMatch = String(raw).match(/\b(?:em|de|para|pra|no|na|do|da)\s+([\p{L}][\p{L}\s'-]*?)(?:\s+(?:hoje|amanh[ãa]|agora))?\s*[?.!]*$/iu);
            let city = cityMatch ? cityMatch[1].trim() : "";
            if (/^(hoje|amanh[ãa]|agora|aqui|tempo|clima|previs[ãa]o)$/i.test(city)) city = "";
            if (!city) { try { city = localStorage.getItem(PT_CITY_KEY) || ""; } catch (_) { city = ""; } }
            if (!city) return { message: "De qual cidade? Fale assim: “clima em Recife”." };
            try {
                const geo = await ptFetchJson("https://geocoding-api.open-meteo.com/v1/search?count=1&language=pt&name=" + encodeURIComponent(city));
                const place = geo.results && geo.results[0];
                if (!place) return { message: "Não encontrei a cidade “" + city + "”." };
                try { localStorage.setItem(PT_CITY_KEY, place.name); } catch (_) { /* optional */ }
                const w = await ptFetchJson("https://api.open-meteo.com/v1/forecast?latitude=" + place.latitude + "&longitude=" + place.longitude + "&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1");
                const c = w.current, d = w.daily;
                return { message: "Agora em " + place.name + ": " + Math.round(c.temperature_2m) + "°C (sensação " + Math.round(c.apparent_temperature) + "°C), " + (PT_WMO[c.weather_code] || "tempo variável") + ". Hoje: mínima " + Math.round(d.temperature_2m_min[0]) + "°C, máxima " + Math.round(d.temperature_2m_max[0]) + "°C, chance de chuva " + (d.precipitation_probability_max[0] ?? 0) + "%." };
            } catch (_) { return { message: "Não consegui buscar o clima agora. Confira a internet e tente de novo." }; }
        }

        // Wikipedia
        if (/\b(wikipedia|wiki)\b/.test(f)) {
            const m = String(raw).match(/(?:pesquis\w*|procur\w*|busc\w*)\s+(.+?)\s+(?:na|no)\s+wiki\w*/i) || String(raw).match(/wiki\w*\s*(?:sobre|de|do|da)?\s*(.+)$/i);
            const q = m ? m[1].trim() : "";
            if (!q) return { message: "Sobre o que você quer ver na Wikipédia?" };
            try {
                const data = await ptFetchJson("https://pt.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=" + encodeURIComponent(q) + "&gsrlimit=1&prop=extracts&exintro=1&explaintext=1&exchars=600&format=json&origin=*");
                const page = data.query && Object.values(data.query.pages)[0];
                if (!page || !page.extract) return { message: "Não achei nada na Wikipédia sobre “" + q + "”." };
                return { message: page.title + ": " + page.extract.trim() };
            } catch (_) { return { message: "Não consegui consultar a Wikipédia agora." }; }
        }

        // Bitcoin
        if (/\b(bitcoin|btc)\b/.test(f)) {
            try {
                const data = await ptFetchJson("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=brl,usd");
                return { message: "Bitcoin agora: " + ptBRL(data.bitcoin.brl) + " (US$ " + Number(data.bitcoin.usd).toLocaleString("pt-BR") + ")." };
            } catch (_) { return { message: "Não consegui buscar o preço do Bitcoin agora." }; }
        }

        // Cotação
        const cur = f.match(/\b(dolar|dolares|euro|euros|libra|libras)\b/);
        if (cur && /\b(cotacao|quanto|valor|vale|converter|converte|preco|hoje)\b/.test(f)) {
            const code = cur[1].startsWith("dolar") ? "USD" : cur[1].startsWith("euro") ? "EUR" : "GBP";
            const name = { USD: "dólar", EUR: "euro", GBP: "libra" }[code];
            const nm = f.match(/(\d+(?:[.,]\d+)?)/);
            const amount = nm ? Number(nm[1].replace(",", ".")) : 1;
            try {
                const data = await ptFetchJson("https://api.frankfurter.dev/v1/latest?base=" + code + "&symbols=BRL");
                return { message: amount.toLocaleString("pt-BR") + " " + name + (amount === 1 ? "" : "s") + " = " + ptBRL(amount * data.rates.BRL) + " (cotação do Banco Central Europeu, " + data.date + ")." };
            } catch (_) { return { message: "Não consegui buscar a cotação agora." }; }
        }
        return null;
    }
    // ===== PT-TOOLS-END =====

    async function sendMessage() {
        if (!messageInput || !sendButton) return;

        const userText = messageInput.value.trim();
        if (!userText) return;
        if (voiceConversationActive) {
            voiceTurnPending = true;
            if (isListening && recognition) {
                try { recognition.stop(); } catch (_) { /* Recognition may already have ended. */ }
            }
        }

        showMessage("YOU", userText, "user");
        messageInput.value = "";

        const commandText = normalizeCommand(userText);
        const spokenControl = normalizeVoiceStopPhrase(userText);
        if (voiceConversationActive && VOICE_STOP_PHRASES.has(spokenControl)) {
            stopVoiceConversation(true);
            showMessage("Jarvis", "Conversa por voz encerrada.", "ai");
            if (!ttsAutoRead?.checked) speak("Conversa por voz encerrada.");
            return;
        }
        const desktopAction = detectDesktopAction(commandText);
        if (desktopAction) {
            showDesktopApprovalCard(desktopAction);
            if (voiceConversationActive) {
                showMessage("Jarvis", "I paused voice listening. Please approve this desktop action on screen before it opens.", "ai");
                stopVoiceConversation(true, "Waiting for your on-screen approval.");
            }
            return;
        }
        const ptTool = await runPtTool(userText);
        if (ptTool) {
            showMessage("Jarvis", ptTool.message, "ai");
            if (ptTool.speak !== false && !ttsAutoRead?.checked && !voiceConversationActive) speak(ptTool.message);
            finishVoiceTurn();
            return;
        }
        const everydayTool = detectEverydayTool(commandText);
        const requestedSkill = detectSkill(commandText);
        if (BACKEND_COMMAND_URL && (everydayTool || requestedSkill) && isExplicitAction(commandText)) {
            if (requestedSkill === "whatsapp" && handleLocalCommand(commandText)) return;
            try {
                const result = await sendBackendCommand(commandText);
                showMessage("Jarvis", result.message || "Comando recebido.", "ai");
                if (result.url && result.executed && (result.tool === "openYouTube" || result.tool === "openGoogle" || result.tool === "youtubeSearch" || result.tool === "wikipedia")) window.open(result.url, "_blank", "noopener");
                if (result.notify && result.seconds) {
                    window.setTimeout(() => { const text = "⏰ Timer complete!"; showMessage("Jarvis", text, "ai"); if (!ttsAutoRead?.checked && !voiceConversationActive) speak(text); if (window.Notification && Notification.permission === "granted") new Notification("Jarvis", { body: text }); }, result.seconds * 1000);
                    if (window.Notification && Notification.permission === "default") Notification.requestPermission().catch(() => {});
                } else if (result.speak && !ttsAutoRead?.checked && !voiceConversationActive) speak(result.message || "Done");
            } catch (error) {
                console.error("JARVIS backend bridge error:", error);
                showMessage("SYSTEM", "Esse comando não está disponível no app.", "ai");
            } finally {
                finishVoiceTurn();
            }
            return;
        }

        if (handleLocalCommand(userText)) {
            finishVoiceTurn();
            return;
        }
        if (!getApiKey()) {
            showMessage("Jarvis", "Preciso da sua chave do Gemini para responder. Abri as Configurações para você colar a chave (grátis no Google AI Studio). Nada foi enviado ainda.", "ai");
            openApiKeySettings();
            if (voiceConversationActive) stopVoiceConversation(true, "Voice chat paused. Add your AI key in Settings to continue.");
            else finishVoiceTurn();
            return;
        }
        messageInput.disabled = true;
        sendButton.disabled = true;
        sendButton.textContent = "...";
        publishKalkiAssistantState("solving");

        try {
            const interaction = await analyzeInteraction(userText);
            if (interaction?.clarification?.question) { showMessage("Jarvis", interaction.clarification.question, "ai"); return; }
            const reply = await askGemini(interaction);
            showMessage("Jarvis", reply, "ai");
        } catch (error) {
            console.error("JARVIS AI Error:", error);
            showMessage("SYSTEM", error.message, "ai");
        } finally {
            publishKalkiAssistantState("idle");
            messageInput.disabled = false;
            sendButton.disabled = false;
            sendButton.textContent = "SEND";
            finishVoiceTurn();
            if (!voiceConversationActive) messageInput.focus();
        }
    }

    function clearChat() {
        stopSpeaking();
        localStorage.removeItem(MEMORY_KEY);
        if (chatBox) chatBox.replaceChildren();
        document.body.classList.remove("has-conversation");
        if (messageInput) messageInput.value = "";
    }

    function setVoiceModeStatus(message, active = voiceConversationActive) {
        const voiceState = {
            active: Boolean(active),
            listening: Boolean(active && isListening && !voiceTurnPending),
            processing: Boolean(active && voiceTurnPending),
            status: String(message || "")
        };
        window.kalkiVoiceState = voiceState;
        window.dispatchEvent(new CustomEvent("kalki:voice-state", { detail: voiceState }));
        if (active) window.ensureKalkiEffects?.();
        if (voiceModeStatus) {
            voiceModeStatus.textContent = message;
            voiceModeStatus.classList.toggle("is-active", active);
        }
        if (micButton) {
            micButton.textContent = active ? "⏹" : "🎙";
            micButton.setAttribute("aria-label", active ? "Stop voice conversation" : "Start voice conversation");
            micButton.setAttribute("title", active ? "Stop voice conversation" : "Start voice conversation");
            micButton.setAttribute("aria-pressed", String(active));
            micButton.classList.toggle("is-voice-active", active);
        }
    }

    function scheduleVoiceListening(delay = 500) {
        window.clearTimeout(voiceRestartTimer);
        if (!voiceConversationActive || voiceTurnPending || document.hidden) return;
        voiceRestartTimer = window.setTimeout(beginVoiceListening, delay);
    }

    function beginVoiceListening() {
        if (!voiceConversationActive || !recognition || isListening || recognitionStarting || voiceTurnPending || document.hidden) return;
        if (window.speechSynthesis?.speaking || window.speechSynthesis?.pending) {
            scheduleVoiceListening(450);
            return;
        }
        if (voiceInputLanguage && recognition.lang !== voiceInputLanguage.value) recognition.lang = voiceInputLanguage.value;
        recognitionStarting = true;
        try {
            recognition.start();
        } catch (_) {
            recognitionStarting = false;
            stopVoiceConversation(false, "Could not start the microphone. Check permission, then tap the mic to retry.");
        }
    }

    function finishVoiceTurn() {
        voiceTurnPending = false;
        if (!voiceConversationActive) return;
        if (window.speechSynthesis?.speaking || window.speechSynthesis?.pending) return;
        scheduleVoiceListening(550);
    }

    function startVoiceConversation() {
        if (!recognition) {
            setVoiceModeStatus("Este aparelho não reconhece voz nesse navegador.", false);
            return;
        }
        if (voiceConversationActive) return;
        stopSpeaking(false);
        voiceConversationActive = true;
        voiceTurnPending = false;
        if ("speechSynthesis" in window && "SpeechSynthesisUtterance" in window) {
            setVoiceModeStatus("Conversa por voz ligada. Já vou ouvir…", true);
            speak("Oi, eu sou o Jarvis. Pode falar.", null);
        } else {
            setVoiceModeStatus("Conversa por voz ligada. Pode falar.", true);
            beginVoiceListening();
        }
    }

    function stopVoiceConversation(keepSpeech = false, statusMessage = "Voice conversation stopped.") {
        const recognitionMayBeActive = isListening || recognitionStarting;
        voiceConversationActive = false;
        voiceTurnPending = false;
        recognitionStarting = false;
        window.clearTimeout(voiceRestartTimer);
        if (recognition && recognitionMayBeActive) {
            try { recognition.stop(); } catch (_) { /* Already stopped by the browser. */ }
        }
        if (!keepSpeech) stopSpeaking(false);
        setVoiceModeStatus(statusMessage, false);
    }

    function toggleVoice() {
        if (voiceConversationActive) stopVoiceConversation();
        else startVoiceConversation();
    }

    function setupVoice() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            setVoiceModeStatus("A conversa por voz precisa de reconhecimento de voz no aparelho.", false);
            return;
        }

        recognition = new SpeechRecognition();
        recognition.lang = voiceInputLanguage?.value || "pt-BR";
        recognition.continuous = false;
        recognition.interimResults = false;

        recognition.onstart = () => {
            recognitionStarting = false;
            isListening = true;
            if (!voiceConversationActive) {
                try { recognition.stop(); } catch (_) { /* Stop a late start after the user has exited voice mode. */ }
                return;
            }
            setVoiceModeStatus("Ouvindo… pode falar. Toque no botão para parar.", true);
        };

        recognition.onresult = (event) => {
            const text = Array.from(event.results || [])
                .filter((result) => result.isFinal)
                .map((result) => result[0]?.transcript || "")
                .join(" ").trim();
            if (!text || !messageInput || !voiceConversationActive) return;
            messageInput.value = text;
            voiceTurnPending = true;
            setVoiceModeStatus("Entendi. Pensando…", true);
            sendMessage();
        };

        recognition.onerror = (event) => {
            recognitionStarting = false;
            isListening = false;
            const code = event?.error || "unknown";
            if (code === "not-allowed" || code === "service-not-allowed" || code === "audio-capture") {
                stopVoiceConversation(false, "Microphone unavailable. Check the browser permission and tap the mic to retry.");
                return;
            }
            if (voiceConversationActive) {
                setVoiceModeStatus(code === "no-speech" ? "Não ouvi nada. Ouvindo de novo…" : "Pausa rápida na voz. Tentando de novo…", true);
                scheduleVoiceListening(850);
            }
        };

        recognition.onend = () => {
            recognitionStarting = false;
            isListening = false;
            if (!voiceConversationActive || voiceTurnPending || window.speechSynthesis?.speaking) return;
            setVoiceModeStatus("Ouvindo de novo…", true);
            scheduleVoiceListening(500);
        };

        document.addEventListener("visibilitychange", () => {
            if (document.hidden && voiceConversationActive) {
                stopVoiceConversation(false, "Voice chat stopped because Jarvis is in the background.");
            }
        });
        window.addEventListener("pagehide", () => {
            if (voiceConversationActive) stopVoiceConversation(false, "Voice chat stopped.");
        });
    }

    function installAndroidSharePreview() {
        const preview = document.getElementById("kalki-share-preview");
        const summary = document.getElementById("share-summary");
        const files = document.getElementById("share-files");
        const dismiss = document.getElementById("share-dismiss");
        if (!preview) return;
        let shared = null;
        function clearPreview() { shared = null; preview.hidden = true; if (files) files.replaceChildren(); }
        dismiss?.addEventListener("click", clearPreview);
        document.querySelectorAll("[data-share-action]").forEach((button) => button.addEventListener("click", () => {
            if (!shared) return;
            const action = button.dataset.shareAction;
            const subject = shared.title ? `\nTitle: ${shared.title}` : "";
            const body = shared.text ? `\nContent: ${shared.text}` : "\nContent: Shared file content is available for review in the originating app.";
            if (messageInput) { messageInput.value = `${action} this shared content.${subject}${body}\n\n[Draft — review and press Send to approve]`; messageInput.focus(); }
            showMessage("Jarvis", `${action} draft prepared. Review it in the composer; no action was sent or executed.`, "ai");
        }));
        window.addEventListener("kalki-share", (event) => {
            shared = event.detail || {};
            const type = shared.mimeType || "shared content";
            const text = shared.text ? shared.text : `Received ${type}`;
            if (summary) summary.textContent = text;
            if (files) {
                files.replaceChildren(...(Array.isArray(shared.files) ? shared.files.map((file) => {
                    const row = document.createElement("div");
                    row.textContent = `📎 ${file.name || "Shared item"} · ${file.mimeType || type}`;
                    return row;
                }) : []));
            }
            preview.hidden = false;
            preview.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
    }

    function voiceOptionValue(voice) {
        return voice.voiceURI || `${voice.name}::${voice.lang}`;
    }

    function getSelectedTtsVoice(voices) {
        const selected = ttsVoiceSelect?.value || "auto";
        if (selected === "auto") return null;
        return voices.find((voice) => voiceOptionValue(voice) === selected) || null;
    }

    function populateTtsVoiceOptions() {
        if (!ttsVoiceSelect) return;
        if (!("speechSynthesis" in window)) {
            const option = document.createElement("option");
            option.value = "auto";
            option.textContent = "Voz padrão do aparelho";
            ttsVoiceSelect.replaceChildren(option);
            ttsVoiceSelect.value = "auto";
            return;
        }

        const voices = window.speechSynthesis.getVoices();
        let saved = "";
        try { saved = localStorage.getItem(TTS_VOICE_KEY) || ""; } catch (_) { /* Use a session-only choice. */ }
        const previous = ttsVoiceSelect.value;
        const autoOption = document.createElement("option");
        autoOption.value = "auto";
        autoOption.textContent = "Automática pelo idioma da resposta";
        const options = [autoOption, ...voices.map((voice) => {
            const option = document.createElement("option");
            option.value = voiceOptionValue(voice);
            option.textContent = `${voice.name} · ${voice.lang || "device voice"}`;
            return option;
        })];
        ttsVoiceSelect.replaceChildren(...options);
        if (saved === "auto") {
            ttsVoiceSelect.value = "auto";
            if (ttsVoiceHelp) ttsVoiceHelp.textContent = "Jarvis will follow the browser’s language-based voice choice.";
            return;
        }

        const chosen = voices.find((voice) => voiceOptionValue(voice) === saved)
            || voices.find((voice) => voiceOptionValue(voice) === previous)
            || voices.find((voice) => voice.lang?.toLowerCase() === (voiceInputLanguage?.value || "pt-BR").toLowerCase())
            || voices.find((voice) => voice.lang?.toLowerCase().startsWith("pt"))
            || voices.find((voice) => voice.default)
            || voices[0];
        if (chosen) {
            ttsVoiceSelect.value = voiceOptionValue(chosen);
            try { localStorage.setItem(TTS_VOICE_KEY, ttsVoiceSelect.value); } catch (_) { /* Keep this choice for this page only. */ }
            if (ttsVoiceHelp) ttsVoiceHelp.textContent = `Jarvis will keep using ${chosen.name} (${chosen.lang}) on this device. Choose a Telugu voice if available for Telugu pronunciation.`;
        } else {
            ttsVoiceSelect.value = "auto";
            if (ttsVoiceHelp) ttsVoiceHelp.textContent = "No device voice list is available yet; Jarvis will use your browser’s default voice.";
        }
    }

    function initializeVoiceControls() {
        if (voiceInputLanguage) {
            let savedLanguage = "pt-BR";
            try { savedLanguage = localStorage.getItem(VOICE_INPUT_LANGUAGE_KEY) || savedLanguage; } catch (_) { /* Keep default. */ }
            if (!["pt-BR", "en-IN", "te-IN"].includes(savedLanguage)) savedLanguage = "pt-BR";
            voiceInputLanguage.value = savedLanguage;
            voiceInputLanguage.addEventListener("change", () => {
                const language = ["pt-BR", "te-IN"].includes(voiceInputLanguage.value) ? voiceInputLanguage.value : "en-IN";
                try { localStorage.setItem(VOICE_INPUT_LANGUAGE_KEY, language); } catch (_) { /* Session-only preference. */ }
                if (recognition) recognition.lang = language;
                if (voiceConversationActive) {
                    if (isListening && recognition) recognition.stop();
                    else scheduleVoiceListening(150);
                }
            });
        }
        ttsVoiceSelect?.addEventListener("change", () => {
            try { localStorage.setItem(TTS_VOICE_KEY, ttsVoiceSelect.value); } catch (_) { /* Use this page's selection only. */ }
            const voice = getSelectedTtsVoice(window.speechSynthesis?.getVoices?.() || []);
            if (ttsVoiceHelp) ttsVoiceHelp.textContent = voice
                ? `Jarvis will keep using ${voice.name} (${voice.lang}) on this device.`
                : "Jarvis will follow the browser’s language-based voice choice.";
        });
        if ("speechSynthesis" in window) {
            populateTtsVoiceOptions();
            window.speechSynthesis.onvoiceschanged = populateTtsVoiceOptions;
        } else {
            populateTtsVoiceOptions();
        }
    }

    if (ttsAutoRead) {
        try { ttsAutoRead.checked = localStorage.getItem(TTS_AUTO_READ_KEY) === "true"; }
        catch (_) { ttsAutoRead.checked = false; }
        if (ttsStatus) ttsStatus.textContent = ttsAutoRead.checked
            ? "Text replies will be read aloud automatically. Voice chat always speaks while active."
            : "O chat de texto fica em silêncio, a não ser que você toque em “Ouvir”. Na conversa por voz o Jarvis fala sozinho.";
        ttsAutoRead.addEventListener("change", () => {
            try { localStorage.setItem(TTS_AUTO_READ_KEY, String(ttsAutoRead.checked)); }
            catch (_) { /* The per-message speaker remains available if storage is disabled. */ }
            if (ttsStatus) ttsStatus.textContent = ttsAutoRead.checked
                ? "Text replies will be read aloud automatically. Voice chat always speaks while active."
                : "O chat de texto fica em silêncio, a não ser que você toque em “Ouvir”. Na conversa por voz o Jarvis fala sozinho.";
        });
    }
    ttsStopButton?.addEventListener("click", () => {
        stopSpeaking();
        if (ttsStatus) ttsStatus.textContent = "Fala interrompida.";
    });
    if (!("speechSynthesis" in window) && ttsStatus) {
        ttsStatus.textContent = "Este aparelho não tem leitura em voz alta.";
    }
    desktopPairButton?.addEventListener("click", pairDesktopAgent);
    desktopPairCodeInput?.addEventListener("keydown", (event) => {
        if (event.key === "Enter") { event.preventDefault(); pairDesktopAgent(); }
    });
    desktopUnpairButton?.addEventListener("click", async () => {
        if (!desktopSessionToken) {
            setDesktopAgentStatus("No active pairing in this page. Restart the agent if it is still paired elsewhere.");
            return;
        }
        try {
            const response = await fetch(`${DESKTOP_AGENT_URL}/v1/disconnect`, {
                method: "POST",
                headers: { "Content-Type": "application/json", "Authorization": `Bearer ${desktopSessionToken}` },
                body: JSON.stringify({})
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data.ok) throw new Error(data.message || "Could not disconnect.");
            desktopSessionToken = null;
            setDesktopAgentStatus(data.message || "Disconnected. The agent created a new one-time code.");
            refreshPendingDesktopApprovals(false);
        } catch (_) {
            desktopSessionToken = null;
            setDesktopAgentStatus("Could not reach the agent. This page cleared its token; restart the agent to reset pairing.", "error");
            refreshPendingDesktopApprovals(false);
        }
    });

    settingsToggle?.addEventListener("click", () => {
        const open = voiceSettings?.hasAttribute("hidden");
        if (voiceSettings) voiceSettings.hidden = !open;
        settingsToggle.setAttribute("aria-expanded", String(open));
    });
    saveApiKeyButton?.addEventListener("click", saveApiKey);
    clearApiKeyButton?.addEventListener("click", clearApiKey);
    apiKeyInput?.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); saveApiKey(); } });

    if (sendButton) sendButton.addEventListener("click", sendMessage);
    if (clearButton) clearButton.addEventListener("click", clearChat);
    if (micButton) micButton.addEventListener("click", toggleVoice);

    if (messageInput) {
        messageInput.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
                event.preventDefault();
                sendMessage();
            }
        });
    }

    installAndroidSharePreview();
    initializeVoiceControls();
    setupVoice();
    loadSavedChat();
    refreshApiKeyStatus();
    checkBackendStatus();
    console.log("JARVIS AI fallback system loaded successfully.");
});
