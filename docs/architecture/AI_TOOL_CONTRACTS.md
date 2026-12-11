# AI Tool Contracts — OopsieEats

Tanggal: 2026-12-03  
Branch: `feat/ui-ux-refinement`

Setiap tool dalam `ToolRegistry` wajib mengimplementasikan kontrak standar:
- **Input Schema** (validasi tipe & batas nilai sebelum eksekusi).
- **Output Schema** (structured result).
- **Error Contract** (`ToolError` dengan kode spesifik: `invalid_input`, `not_found`, `model_unavailable`, `network_error`, `internal_error`).
- **Permission Boundary** (`local_only`, `read_user_data`, `optional_cloud`).

---

## 1. `FoodRecognitionTool`
- **Permission**: `local_only` (on-device TFLite)
- **Input**: `{ imageBytes: Uint8List, confidenceThreshold: double (default 0.25), iouThreshold: double (default 0.45) }`
- **Output**: `{ detections: List<{ classId: int, className: String, confidence: double, bbox: Rect, lowConfidence: bool }> }`
- **Validasi**: `imageBytes.isNotEmpty`, ukuran max 10 MB, format JPEG/PNG valid.
- **Catatan**: Wajib menjaga kompatibilitas **29 kelas makanan YOLO** (`classes.txt`).

## 2. `TKPIQueryTool`
- **Permission**: `local_only` (Firestore cache + fallback `assets/data/seed_foods.json`)
- **Input**: `{ query: String, matchByYoloClass: bool }`
- **Output**: `{ status: 'mapped' | 'unmapped' | 'nutrition_unavailable', foodData: FoodNutrition? }`
- **Validasi**: `query.trim().isNotEmpty`.

## 3. `NutritionLookupTool`
- **Permission**: `local_only` (deterministik)
- **Input**: `{ foodId: String, portionGrams: double }`
- **Output**: `{ calories: double, protein: double, carbs: double, fat: double, fiber: double }`
- **Validasi**: `portionGrams > 0 && portionGrams <= 5000`.

## 4. `FoodHistoryTool`
- **Permission**: `read_user_data` (scoped ke `uid` pengguna aktif)
- **Input**: `{ dateRange: DateTimeRange, limit: int (max 50) }`
- **Output**: `{ meals: List<MealSummary>, totalCalories: double }`
- **Validasi**: `uid` terautentikasi, tidak boleh mengakses data user lain.

## 5. `UserNutritionProfileTool`
- **Permission**: `read_user_data` (scoped ke `uid` pengguna aktif)
- **Input**: `{}`
- **Output**: `{ dailyCalorieTarget: double, macroTargets: MacroTargets, dietaryGoal: String }`
- **Data Minimization**: Tidak mengembalikan PII (email, nama lengkap, tanggal lahir mentah) ke context LLM.

## 6. `MealRecommendationTool`
- **Permission**: `local_only` (default) / `optional_cloud` (jika user mengaktifkan Cloud AI)
- **Input**: `{ remainingCalories: double, remainingMacros: MacroTargets, recentFoods: List<String> }`
- **Output**: `{ recommendations: List<{ foodName: String, reason: String, estimatedCalories: double }>, source: 'deterministic' | 'cloud_llm' }`
