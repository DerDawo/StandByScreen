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
        include("components/**", "src/**", "images/**")
    }
    into(webAssetsDir.map { it.dir("web") })
}

android {
    namespace = "de.derdawo.standbyscreen"
    compileSdk = 35

    defaultConfig {
        applicationId = "de.derdawo.standbyscreen"
        minSdk = 26
        targetSdk = 35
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
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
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
