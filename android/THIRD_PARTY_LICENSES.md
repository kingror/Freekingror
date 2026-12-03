# RORN Commercial Dependency & License Compliance Notice

All runtime and build dependencies declared in `gradle/libs.versions.toml` and resolved from active
Google (`maven.google.com`) and Maven Central (`repo.maven.apache.org`) repositories are audited for
closed-source commercial distribution on Google Play.

## Copyleft Exclusion Policy
- **Zero GPL / AGPL / Strong Copyleft** libraries (no FFmpeg GPL builds, no x264, no JitPack copyleft forks).
- Hardware video decoding, GL effect composition, and encoding are implemented directly using
  Android platform APIs (`MediaCodec`, OpenGL ES 2.0) and **AndroidX Media3** (Apache-2.0).

## Verified Dependencies & Licenses
| Component | Group / Artifact | License | Source Repository |
| --- | --- | --- | --- |
| Kotlin Standard Library & Compose Compiler | `org.jetbrains.kotlin.*` | Apache-2.0 | Maven Central |
| Kotlinx Coroutines | `org.jetbrains.kotlinx:kotlinx-coroutines-android` | Apache-2.0 | Maven Central |
| AndroidX Core / Activity / Lifecycle | `androidx.core`, `androidx.activity`, `androidx.lifecycle` | Apache-2.0 | Google Maven |
| Jetpack Compose BOM & Material 3 | `androidx.compose:compose-bom` | Apache-2.0 | Google Maven |
| AndroidX Media3 (ExoPlayer, Transformer, Effect) | `androidx.media3:media3-*` | Apache-2.0 | Google Maven |
| AndroidX Room & KSP | `androidx.room:*`, `com.google.devtools.ksp` | Apache-2.0 | Google Maven |
| AndroidX WorkManager | `androidx.work:work-runtime-ktx` | Apache-2.0 | Google Maven |
| Google Play In-App Updates | `com.google.android.play:app-update-ktx` | Android Software Development Kit License | Google Maven |
| JUnit 4 (Test-only, excluded from APK/AAB) | `junit:junit` | EPL-1.0 (testImplementation only) | Maven Central |
