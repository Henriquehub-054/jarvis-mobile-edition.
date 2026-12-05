plugins {
    id("com.android.application")
}

// O frontend vai DENTRO do APK (o workflow copia /frontend para assets). Sem GitHub Pages, sem site de terceiros.
val startUrl = "https://appassets.androidplatform.net/assets/frontend/index.html"

android {
    namespace = "com.growthos.jarvis"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.growthos.jarvis"
        minSdk = 26
        targetSdk = 35
        versionCode = 7
        versionName = "0.7.0"
        buildConfigField("String", "JARVIS_START_URL", "\"$startUrl\"")
    }

    signingConfigs {
        create("release") {
            val ks = System.getenv("KALKI_KEYSTORE")
            if (ks != null) {
                storeFile = file(ks)
                storePassword = System.getenv("KALKI_STORE_PASSWORD")
                keyAlias = System.getenv("KALKI_KEY_ALIAS")
                keyPassword = System.getenv("KALKI_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            if (System.getenv("KALKI_KEYSTORE") != null) signingConfig = signingConfigs.getByName("release")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("ai.picovoice:porcupine-android:3.0.3")
    testImplementation("junit:junit:4.13.2")
}
