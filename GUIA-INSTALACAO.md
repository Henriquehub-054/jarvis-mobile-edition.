# Guia: onde colocar cada arquivo (KALKI / Jarvis 0.7.0)

A estrutura do zip é a mesma do seu projeto (`android/` + `frontend/`). Copie por cima, mantendo os caminhos.

## 1. Arquivos para copiar

**Android** (pasta `android/app/src/main/java/com/growthos/jarvis/`)
| Arquivo | Ação |
|---|---|
| `MainActivity.java` | substitui o antigo |
| `WakeWordService.java` | substitui o antigo |
| `SecureKeyStore.java` | novo |
| `WakePhrase.java` | novo |
| `AdvancedIntelligenceBridge.java` | não mudou |

**Android, outras pastas**
| Arquivo | Destino | Ação |
|---|---|---|
| `AndroidManifest.xml` | `android/app/src/main/` | substitui |
| `build.gradle.kts` | `android/app/` | substitui |
| `proguard-rules.pro` | `android/app/` | substitui |
| `WakePhraseTest.java` | `android/app/src/test/java/com/growthos/jarvis/` | novo (crie as pastas) |
| pasta `porcupine/` (com `LEIA-ME.txt`) | `android/app/src/main/assets/` | nova |

**Frontend** (pasta `frontend/`)
| Arquivo | Ação |
|---|---|
| `index.html` | substitui |
| `script.js` | substitui |
| `picovoice-key.js` | novo |
| `patch (1).zip` | **apague** se estiver aí |

**Raiz do projeto**
| Arquivo | Ação |
|---|---|
| `tests/api-key-store.test.js` | novo |
| `.github/workflows/tests.yml` | novo |

## 2. Picovoice (wake word "Ei Jarvis")
1. Crie uma conta em https://console.picovoice.ai e copie sua **AccessKey** (não coloque no código nem no GitHub).
2. No Console, abra **Porcupine** e crie uma wake word: idioma **Português**, frase **Ei Jarvis**, plataforma **Android**. Treine e baixe o `.ppn`.
3. Renomeie para `ei-jarvis_android.ppn` e coloque em `android/app/src/main/assets/porcupine/`.
4. Baixe o modelo de português `porcupine_params_pt.pv` (repositório oficial Picovoice/porcupine, em `lib/common/`) e coloque na mesma pasta.
5. Confira os limites e termos do plano grátis no Console antes de distribuir o app.

## 3. Build e instalação
1. Copie o frontend para dentro do app: `cp -r frontend android/app/src/main/assets/frontend` (seu workflow já faz isso).
2. `cd android && gradle --no-daemon assembleDebug`
3. `adb install -r app/build/outputs/apk/debug/app-debug.apk`
4. Rode os testes: `node --test tests/*.test.js` e `gradle -p android :app:testDebugUnitTest`.

## 4. Primeiro uso no celular
1. Abra o app, vá nas configurações, cole a **AccessKey** no campo "Wake word offline (Picovoice)" e toque em **Salvar chave**.
2. Ligue a wake word (aceite microfone e notificações). Se já estava ligada, desligue e ligue de novo.
3. Diga **"Ei Jarvis"**. Ele responde "Pois não, chefe" e escuta um comando.
4. Sem a AccessKey ou sem o `.ppn`, o app volta sozinho pro modo antigo (reconhecedor do Android).

## 5. Se der problema
- **Erro de build em `ai.picovoice`**: veja se há versão mais nova de `porcupine-android` no Maven Central e ajuste o número no `build.gradle.kts` (hoje 3.0.3).
- **Não acorda com "Ei Jarvis"**: suba a sensibilidade em `setSensitivity(0.7f)` no `WakeWordService` (0.8 ou 0.9) ou confira se o `.pv` é o de português.
- **Tela em branco / sem dados**: abra o Chrome em `chrome://inspect` só em build debug e veja se a CSP bloqueou algum host (ajuste o `connect-src` do `index.html`).
