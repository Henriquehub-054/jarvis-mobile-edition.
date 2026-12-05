package com.growthos.jarvis;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;

import ai.picovoice.porcupine.PorcupineException;
import ai.picovoice.porcupine.PorcupineManager;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Explicitly enabled, user-visible microphone foreground service; never started at boot.
 *
 * Android's SpeechRecognizer is an utterance recognizer, not a true always-on keyword
 * engine. On Android 12+ this requests the platform on-device recognizer when available
 * (no app secret and lower latency); otherwise it falls back to the platform recognizer.
 * This is not a bundled hotword model and availability depends on the device language pack.
 */
public final class WakeWordService extends Service {
    public static final String ACTION_COMMAND = "com.growthos.jarvis.WAKE_COMMAND";
    public static final String EXTRA_COMMAND = "command";
    public static final String ACTION_STOP = "com.growthos.jarvis.STOP_WAKE";
    private static final String CHANNEL = "jarvis_wake_word";
    private static final int NOTIFICATION_ID = 812;
    private static final long RESTART_DELAY_MS = 55L;
    private static final long RETRY_DELAY_MS = 300L;
    private static final long DUPLICATE_CALLBACK_WINDOW_MS = 650L;
    private static final String ACK = "Pois não, chefe";
    // Arquivos do Picovoice (você gera/baixa no Console e coloca em app/src/main/assets/porcupine/)
    private static final String KEYWORD_ASSET = "porcupine/ei-jarvis_android.ppn";
    private static final String MODEL_ASSET = "porcupine/porcupine_params_pt.pv";
    private static final long ACK_LISTEN_DELAY_MS = 1200L;
    private static final long COMMAND_TIMEOUT_MS = 12000L;

    private enum Mode { WAKE, COMMAND }
    private final Handler handler = new Handler(Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private TextToSpeech tts;
    private Mode mode = Mode.WAKE;
    private boolean listening;
    private boolean stopping;
    private boolean ttsReady;
    private String pendingSpeech;
    private long session;
    private long handledSession = -1L;
    private String lastCallbackText = "";
    private long lastCallbackAt;
    private final Runnable startRunnable = this::startRecognition;
    private final Runnable commandTimeout = this::onCommandTimeout;
    private PorcupineManager porcupine;
    private boolean usingPorcupine;

    @Override public void onCreate() {
        super.onCreate();
        createChannel();
        startForeground(NOTIFICATION_ID, notification());
        tts = new TextToSpeech(this, status -> {
            ttsReady = status == TextToSpeech.SUCCESS;
            if (ttsReady) {
                int result = tts.setLanguage(new Locale("pt", "BR"));
                if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED)
                    tts.setLanguage(new Locale("en", "US"));
                if (pendingSpeech != null) { tts.speak(pendingSpeech, TextToSpeech.QUEUE_FLUSH, null, "kalki-ack"); pendingSpeech = null; }
            }
        });
        if (!SpeechRecognizer.isRecognitionAvailable(this)) return;
        if (Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(this))
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this);
        else recognizer = SpeechRecognizer.createSpeechRecognizer(this);
        recognizer.setRecognitionListener(new RecognitionListener() {
            @Override public void onResults(Bundle results) { handle(results); }
            @Override public void onPartialResults(Bundle results) { handlePartial(results); }
            @Override public void onError(int error) { listening = false; scheduleRestart(RETRY_DELAY_MS); }
            @Override public void onEndOfSpeech() { listening = false; if (!usingPorcupine) scheduleRestart(RESTART_DELAY_MS); }
            @Override public void onReadyForSpeech(Bundle b) { }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEvent(int t, Bundle b) { }
            @Override public void onRmsChanged(float r) { }
        });
        initPorcupine();
        startWakeEngine();
    }

    /** Liga o Porcupine só se houver AccessKey salva e o arquivo .ppn nos assets; senão usa o modo antigo. */
    private void initPorcupine() {
        usingPorcupine = false;
        try {
            String key = new SecureKeyStore(this, "kalki_picovoice_v1", "picovoice_key").get();
            if (key.isEmpty() || !assetExists(KEYWORD_ASSET)) return;
            PorcupineManager.Builder b = new PorcupineManager.Builder()
                    .setAccessKey(key)
                    .setKeywordPath(KEYWORD_ASSET)
                    .setSensitivity(0.7f);
            if (assetExists(MODEL_ASSET)) b.setModelPath(MODEL_ASSET);
            porcupine = b.build(getApplicationContext(), keywordIndex -> handler.post(this::onPorcupineWake));
            usingPorcupine = true;
        } catch (PorcupineException | RuntimeException e) {
            porcupine = null; usingPorcupine = false;
        }
    }

    private boolean assetExists(String path) {
        try { getAssets().open(path).close(); return true; } catch (IOException e) { return false; }
    }

    private void startWakeEngine() {
        if (usingPorcupine && porcupine != null) {
            try { porcupine.start(); return; } catch (Exception e) { usingPorcupine = false; }
        }
        scheduleRestart(0L);
    }

    private void onPorcupineWake() {
        if (stopping || !usingPorcupine || mode == Mode.COMMAND) return;
        try { porcupine.stop(); } catch (Exception ignored) { }
        speak(ACK); mode = Mode.COMMAND;
        handler.removeCallbacks(startRunnable);
        handler.postDelayed(() -> { if (!stopping && mode == Mode.COMMAND) startRecognition(); }, ACK_LISTEN_DELAY_MS);
        handler.removeCallbacks(commandTimeout);
        handler.postDelayed(commandTimeout, COMMAND_TIMEOUT_MS);
    }

    private void onCommandTimeout() {
        if (stopping || mode != Mode.COMMAND) return;
        mode = Mode.WAKE; listening = false;
        try { recognizer.cancel(); } catch (Exception ignored) { }
        resumePorcupine();
    }

    private void resumePorcupine() {
        if (stopping || porcupine == null) return;
        handler.removeCallbacks(commandTimeout);
        mode = Mode.WAKE; listening = false;
        try { if (recognizer != null) recognizer.cancel(); } catch (Exception ignored) { }
        try { porcupine.start(); }
        catch (Exception e) { usingPorcupine = false; scheduleRestart(RETRY_DELAY_MS); }
    }

    private Intent speechIntent() {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR");
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "pt-BR");
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 850L);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 650L);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 250L);
        if (Build.VERSION.SDK_INT >= 31) i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        return i;
    }
    private void scheduleRestart(long delayMs) {
        if (stopping || recognizer == null) return;
        handler.removeCallbacks(startRunnable);
        if (usingPorcupine) { handler.postDelayed(this::resumePorcupine, delayMs); return; }
        handler.postDelayed(startRunnable, delayMs);
    }
    private void startRecognition() {
        if (stopping || recognizer == null || listening) return;
        try { session++; handledSession = -1L; lastCallbackText = ""; listening = true; recognizer.startListening(speechIntent()); }
        catch (Exception ignored) { listening = false; scheduleRestart(RETRY_DELAY_MS); }
    }
    private String text(Bundle b) {
        ArrayList<String> list = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return list == null || list.isEmpty() || list.get(0) == null ? "" : list.get(0).trim();
    }
    private void handlePartial(Bundle b) {
        if (mode != Mode.WAKE || handledSession == session) return;
        String value = text(b); if (value.isEmpty()) return;
        String wakeCmd = WakePhrase.parseWake(value);
        if (wakeCmd != null) { handledSession = session; listening = false; try { recognizer.cancel(); } catch (Exception ignored) { }
            onWake(wakeCmd); scheduleRestart(RESTART_DELAY_MS); }
    }
    private void handle(Bundle b) {
        listening = false; if (handledSession == session) { scheduleRestart(RESTART_DELAY_MS); return; }
        String value = text(b); long now = android.os.SystemClock.elapsedRealtime();
        if (value.equalsIgnoreCase(lastCallbackText) && now - lastCallbackAt < DUPLICATE_CALLBACK_WINDOW_MS) { scheduleRestart(RESTART_DELAY_MS); return; }
        lastCallbackText = value; lastCallbackAt = now; handledSession = session;
        if (mode == Mode.WAKE) { String wakeCmd = WakePhrase.parseWake(value); if (wakeCmd != null) onWake(wakeCmd); }
        else { mode = Mode.WAKE; if (!value.isEmpty()) { if (isStop(value)) stopWithSpeech(); else emit(value); } }
        scheduleRestart(RESTART_DELAY_MS);
    }
    private void onWake(String command) {
        speak(ACK); mode = Mode.WAKE;
        if (command != null && !command.isEmpty()) { if (isStop(command)) stopWithSpeech(); else emit(command); }
        else mode = Mode.COMMAND;
    }
    private boolean isStop(String value) { return WakePhrase.isStop(value); }
    private void emit(String command) {
        if (command == null || command.trim().isEmpty()) return;
        mode = Mode.WAKE; sendBroadcast(new Intent(ACTION_COMMAND).setPackage(getPackageName()).putExtra(EXTRA_COMMAND, command.trim()));
    }
    private void speak(String value) { if (ttsReady && tts != null) tts.speak(value, TextToSpeech.QUEUE_FLUSH, null, "kalki-ack"); else pendingSpeech = value; }
    private void stopWithSpeech() { speak("Parando, chefe"); stopping = true; handler.removeCallbacksAndMessages(null); stopSelf(); }

    private Notification notification() {
        Intent stop = new Intent(this, WakeWordService.class).setAction(ACTION_STOP);
        PendingIntent pi = PendingIntent.getService(this, 1, stop, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.kalki_logo)
                .setContentTitle("Jarvis ativo")
                .setContentText("Ouvindo · diga “Ei Jarvis”")
                .setOngoing(true).setCategory(Notification.CATEGORY_SERVICE)
                .addAction(new Notification.Action.Builder(null, "Parar Jarvis", pi).build()).build();
    }
    private void createChannel() { ((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(new NotificationChannel(CHANNEL, "Microfone do Jarvis", NotificationManager.IMPORTANCE_LOW)); }
    @Override public int onStartCommand(Intent intent, int flags, int id) {
        if (ACTION_STOP.equals(intent == null ? null : intent.getAction())) { stopping = true; handler.removeCallbacksAndMessages(null); stopSelf(); }
        return START_STICKY;
    }
    @Override public void onDestroy() {
        stopping = true; handler.removeCallbacksAndMessages(null);
        if (porcupine != null) {
            try { porcupine.stop(); } catch (Exception ignored) { }
            try { porcupine.delete(); } catch (Exception ignored) { }
            porcupine = null;
        }
        if (recognizer != null) { try { recognizer.cancel(); } catch (Exception ignored) { } recognizer.destroy(); }
        if (tts != null) { tts.stop(); tts.shutdown(); } super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
