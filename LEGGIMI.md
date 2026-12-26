# Ramo `motori` — non unire a main

File pesanti che Gian AI scarica sul dispositivo solo quando serve la profondità da una foto. L'app li prende per commit e ne controlla l'impronta SHA-256.

- `moge2.0`, `moge2.1`, `moge2.2`: MoGe-2 ViT-S (Microsoft, licenza MIT), 560x420, int8, convertito in piantalibera (rilascio `modelli-v1`).
- `ort.wasm`: `ort-wasm-simd-threaded.wasm` di onnxruntime-web 1.31.1 (Microsoft, licenza MIT).

[Claude] 2026-12-26
