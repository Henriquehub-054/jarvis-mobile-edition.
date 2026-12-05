package com.growthos.jarvis;

import static org.junit.Assert.*;
import org.junit.Test;

public class WakePhraseTest {
    @Test public void bareWakeReturnsEmptyCommand() {
        assertEquals("", WakePhrase.parseWake("hey jarvis"));
        assertEquals("", WakePhrase.parseWake("oi kalki"));
        assertEquals("", WakePhrase.parseWake("olá jervis"));
    }
    @Test public void inlineCommandIsExtracted() {
        assertEquals("abre o YouTube", WakePhrase.parseWake("Hey Jarvis, abre o YouTube"));
        assertEquals("que horas são", WakePhrase.parseWake("ei jarvis que horas são"));
        assertEquals("set a timer", WakePhrase.parseWake("HEY KALKI! set a timer"));
    }
    @Test public void nonWakeTextIsIgnored() {
        assertNull(WakePhrase.parseWake("jarvis abre o youtube"));
        assertNull(WakePhrase.parseWake("hey google"));
        assertNull(WakePhrase.parseWake("hey jarvisfoo"));
        assertNull(WakePhrase.parseWake(""));
        assertNull(WakePhrase.parseWake(null));
    }
    @Test public void stopPhrases() {
        assertTrue(WakePhrase.isStop("stop jarvis"));
        assertTrue(WakePhrase.isStop("para jarvis agora"));
        assertTrue(WakePhrase.isStop("parar kalki"));
        assertTrue(WakePhrase.isStop("stop kalki"));
        assertFalse(WakePhrase.isStop("stop"));
        assertFalse(WakePhrase.isStop("don't stop jarvis"));
        assertFalse(WakePhrase.isStop("pare o jarvis"));
        assertFalse(WakePhrase.isStop(null));
    }
    @Test public void whatsappShortcut() {
        assertTrue(WakePhrase.isOpenWhatsApp("whatsapp open"));
        assertTrue(WakePhrase.isOpenWhatsApp("WhatsApp launch chey"));
        assertFalse(WakePhrase.isOpenWhatsApp("open whatsapp"));
        assertFalse(WakePhrase.isOpenWhatsApp("whatsapp open now"));
        assertFalse(WakePhrase.isOpenWhatsApp(null));
    }
}
