package com.growthos.jarvis;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Lógica pura (sem Android) de wake phrase, parada e atalhos de voz, para poder ser testada com JUnit. */
final class WakePhrase {
    private static final Pattern WAKE = Pattern.compile(
            "^(?:hey|hai|hi|ei|ou|oi|olá)\\s+(?:kalki|kalkee|kalky|jarvis|jaarvis|jarv(?:i|e)s|jervis)\\b[,:;.!?\\s]*(.*)$",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern STOP = Pattern.compile(
            "^(?:stop|para|parar|pare|స్టాప్)\\s+(?:kalki|కల్కి|jarvis|జార్విస్)\\b.*$",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern OPEN_WHATSAPP = Pattern.compile("whats?app\\s+(?:open|launch|start)(?:\\s+chey)?\\s*");

    private WakePhrase() { }

    /** @return null se não há wake phrase; "" se só acordou; senão o comando que veio junto. */
    static String parseWake(String text) {
        if (text == null) return null;
        Matcher m = WAKE.matcher(text.trim());
        if (!m.matches()) return null;
        String command = m.group(1);
        return command == null ? "" : command.trim();
    }

    static boolean isStop(String value) {
        if (value == null) return false;
        String t = value.trim();
        return STOP.matcher(t).matches() || t.equalsIgnoreCase("stop kalki");
    }

    static boolean isOpenWhatsApp(String value) {
        return value != null && OPEN_WHATSAPP.matcher(value.trim().toLowerCase(Locale.ROOT)).matches();
    }
}
