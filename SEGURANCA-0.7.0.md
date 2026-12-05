# KALKI / Jarvis 0.7.0: pacote de segurança

## O que mudou
1. **Chave do Gemini no Android Keystore**: nova classe `SecureKeyStore` (AES-256-GCM). O `script.js` usa a bridge nativa e migra sozinho a chave antiga do `localStorage` (que é apagada depois).
2. **WebView preso ao próprio app**: qualquer navegação para fora de `appassets.androidplatform.net` abre no navegador, nunca dentro do WebView com as bridges. Esquemas permitidos fora: https, mailto, tel, sms.
3. **Permissão de microfone** só é concedida à origem do app (antes valia qualquer https).
4. **CSP estrita** no `index.html` (sem `eval`, sem plugins, sem frames externos, `connect-src` só com as APIs usadas, script inline protegido por hash).
5. **Alarme e timer** agora mostram a tela do relógio para o usuário confirmar (removido `EXTRA_SKIP_UI`).
6. WebView: `allowContentAccess=false`, geolocalização off, debugging off, cookies de terceiros off.
7. Removido o deep link morto do GitHub Pages no manifest.
8. Removido o `patch (1).zip` (2,4 MB) dos assets do frontend.
9. Release com R8 + shrinkResources, regras de keep para as bridges e assinatura por variáveis de ambiente (`KALKI_KEYSTORE`, `KALKI_STORE_PASSWORD`, `KALKI_KEY_ALIAS`, `KALKI_KEY_PASSWORD`).
10. Versão 0.7.0 (code 7), alinhada com `nativeVersion`.

## Build
```bash
cp -r frontend android/app/src/main/assets/frontend   # o frontend vai dentro do APK
cd android && gradle --no-daemon assembleDebug
# release assinado: exporte as 4 variáveis KALKI_* e rode assembleRelease
```

## Limites honestos
- Não foi compilado aqui (sem Android SDK). Compile e teste num aparelho antes de distribuir.
- A bridge `getApiKey` ainda entrega a chave ao JS na hora da chamada ao Gemini. A proteção é em repouso. Para proteção total, use um proxy seu.
- O `connect-src` pode precisar de ajuste se o frontend chamar um host que não estava nas strings do código.
- `effects/index.html` (iframe) e `admin/connectors/settings.html` ainda não têm CSP própria.

## Testes (novo)
- `tests/api-key-store.test.js`: 6 testes do cofre de chave e migração (rodam com `node --test tests/*.test.js`; passaram aqui).
- `android/app/src/test/.../WakePhraseTest.java`: 5 testes JUnit da wake phrase, parada e atalho do WhatsApp. A lógica saiu do `WakeWordService` para `WakePhrase.java` (sem Android) para ser testável. Não rodei o JUnit aqui (sem JDK de compilação/SDK); conferi os 24 casos com regex equivalente em Python e não houve divergência.
- `.github/workflows/tests.yml`: roda os dois conjuntos a cada push (`gradle -p android :app:testDebugUnitTest`).
