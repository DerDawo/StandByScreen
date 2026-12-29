plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Die Web-App (index.html, script.js, components/, src/ ...) liegt im Repo-Root
// und bleibt die einzige Quelle. Beim Build wird sie in die APK-Assets kopiert.
val webRoot = rootDir.parentFile
val webAssetsDir = layout.buildDirectory.dir("generated/webassets")

val copyWebAssets by tasks.registering(Sync::class) {
    from(webRoot) {
        include("index.html", "script.js", "styles.css", "manifest.json", "CHANGELOG.md")
        include("components/**", "src/**", "images/**", "changelog/**")
    }
    into(webAssetsDir.map { it.dir("web") })
}

android {
    namespace = "de.derdawo.standbyscreen"
    compileSdk = 36

    defaultConfig {
        applicationId = "de.derdawo.standbyscreen"
        minSdk = 26
        targetSdk = 36  // Google Play verlangt seit 31.08.2026 mindestens 36
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        // Sichtbare Version (SemVer) aus dem Git-Tag, gesetzt von der CI (android.yml)
        versionName = System.getenv("APP_VERSION_NAME") ?: "1.0.0-dev"
        // Git-Tree-Hash von android/ (aus der CI). Daran erkennt die App, ob eine neuere
        // APK wirklich nativen Code ändert oder nur die Web-App (die kommt ohne APK).
        buildConfigField("String", "NATIVE_TREE", "\"${System.getenv("NATIVE_TREE") ?: ""}\"")
    }

    // Release-Schlüssel kommt aus der CI (GitHub-Secrets, siehe android.yml). Fehlt er
    // (lokal, Pull Requests aus Forks), wird mit dem Debug-Schlüssel aus dem Repo signiert.
    val releaseKeystore = System.getenv("RELEASE_KEYSTORE_FILE")?.let { file(it) }?.takeIf { it.exists() }

    signingConfigs {
        // Fester Debug-Schlüssel im Repo, damit lokale Builds sich gegenseitig
        // aktualisieren können (kein Geheimnis, Passwort "android").
        getByName("debug") {
            storeFile = file("debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
        if (releaseKeystore != null) {
            create("release") {
                storeFile = releaseKeystore
                storePassword = System.getenv("RELEASE_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("RELEASE_KEY_ALIAS")
                keyPassword = System.getenv("RELEASE_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("debug")
        }
        release {
            // Kein R8: die App ist klein, ein Schrumpfen lohnt sich nicht
            isMinifyEnabled = false
            // Signatur kommt vom Flavor (unten)
        }
    }

    // Zwei Verteilwege aus demselben Code:
    //  - github: APK aus den GitHub-Releases, aktualisiert sich selbst (auch die APK)
    //  - play:   App-Bundle (AAB) für Google Play. App-Updates kommen nur über Play, daher
    //            ohne Selbst-Installation und ohne die Berechtigungen, die Play einschränkt
    //            (siehe src/play/AndroidManifest.xml). Web-Updates gibt es weiter, aber nur,
    //            wenn sie zum nativen Stand der installierten App passen.
    flavorDimensions += "store"
    productFlavors {
        create("github") {
            dimension = "store"
            isDefault = true
            buildConfigField("boolean", "PLAY_STORE", "false")
            // Debug-Schlüssel wie bisher: Updates installieren sich über die vorhandene App
            signingConfig = signingConfigs.getByName("debug")
        }
        create("play") {
            dimension = "store"
            // Eigene App-ID für Google Play: "de.derdawo.standbyscreen" ist dort schon vergeben.
            // Klassen und Namespace bleiben gleich, nur die installierte App heißt anders.
            applicationId = "de.derdawo.lumo"
            buildConfigField("boolean", "PLAY_STORE", "true")
            // Release-Schlüssel (Upload-Schlüssel für die Play Console), lokal ersatzweise Debug
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }

    // Sprachen der App. Android trägt sie auch in die Systemeinstellung „App-Sprachen“ ein
    // (Ersatzsprache in res/resources.properties).
    androidResources {
        generateLocaleConfig = true
        localeFilters += listOf("ar", "cs", "de", "en", "es", "fr", "hi", "it", "ja", "ko", "nl", "pl", "pt", "ru", "tr", "uk", "b+zh+Hans")
    }
    // Google Play soll alle Sprachen mitliefern, sonst fehlt eine, die nur für Lumo gewählt ist
    bundle {
        language { enableSplit = false }
    }

    buildFeatures {
        buildConfig = true
    }

    sourceSets["main"].assets.srcDir(webAssetsDir)

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

tasks.named("preBuild") { dependsOn(copyWebAssets) }

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.core:core-splashscreen:1.0.1")
    implementation("androidx.webkit:webkit:1.12.1")
}
