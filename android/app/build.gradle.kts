plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
}

android {
    namespace = "gh.gfs.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "gh.gfs.app"
        minSdk = 26 // Android 8; our target phone (M1) is Android 10
        targetSdk = 35
        versionCode = 4
        versionName = "0.2.1"
        buildConfigField("String", "API_URL", "\"${providers.gradleProperty("gfsApiUrl").get()}\"")
        buildConfigField("boolean", "TEST_BUILD", "false") // true shows the server address box
    }
    buildTypes {
        debug { buildConfigField("boolean", "TEST_BUILD", "true") }
        // For trying the app on a real phone. Android runs a debug build slowly on purpose; this one runs at full speed,
        // has the server address box, and installs over a debug build because it carries the same signature.
        create("trial") {
            signingConfig = signingConfigs.getByName("debug")
            buildConfigField("boolean", "TEST_BUILD", "true")
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
        }
    }
    sourceSets["trial"].res.srcDir("src/debug/res") // plain HTTP to a computer on the same Wi-Fi
    buildFeatures {
        compose = true
        buildConfig = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions.unitTests.isIncludeAndroidResources = true
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }
// Table definitions are written here and committed, so a later version can migrate drafts instead of losing them.
ksp { arg("room.schemaLocation", "$projectDir/schemas") }

dependencies {
    implementation(project(":core"))
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.room.runtime)
    implementation(libs.androidx.room.ktx)
    ksp(libs.androidx.room.compiler)
    implementation(libs.androidx.work.runtime.ktx)

    // Runs on the computer (Robolectric), so no phone or emulator is needed.
    testImplementation(libs.junit4)
    testImplementation(libs.okhttp.mockwebserver)
    testImplementation(libs.robolectric)
    testImplementation(libs.androidx.test.core)
    testImplementation(libs.androidx.test.ext.junit)
    testImplementation(libs.androidx.work.testing)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(platform(libs.androidx.compose.bom))
    testImplementation(libs.androidx.compose.ui.test.junit4)
    debugImplementation(libs.androidx.compose.ui.test.manifest)
}

tasks.withType<Test> { testLogging { events("passed", "failed", "skipped"); showStandardStreams = true } }
