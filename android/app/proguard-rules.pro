# Métodos expostos ao JavaScript precisam manter o nome após o R8.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.growthos.jarvis.MainActivity$NativeBridge { *; }
-keep class com.growthos.jarvis.AdvancedIntelligenceBridge { *; }

# Porcupine usa JNI
-keep class ai.picovoice.** { *; }
-dontwarn ai.picovoice.**
