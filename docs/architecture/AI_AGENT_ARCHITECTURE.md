# AI Agent Architecture — OopsieEats

Tanggal: 2026-12-03  
Branch: `feat/ui-ux-refinement`

## 1. Tujuan & Prinsip Arsitektur
Arsitektur AI Agent OopsieEats dirancang dengan pendekatan **Hybrid Deterministic + Optional Cloud LLM Orchestration** yang:
1. **Offline-First**: Seluruh fungsi inti (deteksi 29 kelas makanan YOLO, kalkulasi nutrisi TKPI, riwayat makan, dan rekomendasi dasar) berjalan 100% lokal tanpa internet atau API key.
2. **Modular & Resource-Efficient**: Memisahkan orkestrasi agent dari eksekusi model/tool sehingga tidak membebani memori, baterai, atau latency perangkat mobile.
3. **Provider-Agnostic**: Tidak terikat pada satu vendor LLM atau runtime ML tertentu.
4. **Data Minimization**: Data profil dan riwayat makan pengguna tidak dikirim ke cloud tanpa kebutuhan eksplisit dan persetujuan pengguna.

---

## 2. High-Level Architecture

```mermaid
flowchart TB
    UI["Presentation Layer (Scanner, Dashboard, Chat/Assistant)"] --> Orch["AgentOrchestrator"]
    Orch --> Validator["InputValidator & ContextManager"]
    Orch --> Classifier["IntentClassifier (Deterministic First)"]
    Classifier -->|Simple / Core Task| DirectExec["Direct Tool Execution"]
    Classifier -->|Complex / Conversational| Planner["TaskPlanner"]
    DirectExec --> Registry["ToolRegistry"]
    Planner --> Registry
    Registry --> T1["FoodRecognitionTool (YOLO TFLite)"]
    Registry --> T2["TKPIQueryTool (Local JSON / Firestore)"]
    Registry --> T3["NutritionLookupTool (Deterministic Calc)"]
    Registry --> T4["FoodHistoryTool (Firestore / Local)"]
    Registry --> T5["MealRecommendationTool (Rule + Optional LLM)"]
    Registry --> T6["UserNutritionProfileTool"]
    T1 --> LocalCV["LocalCVProvider (YoloDetector)"]
    T5 --> CloudLLM["OptionalCloudLLMProvider (BYOK / Disabled by Default)"]
    Orch --> Resp["AIResponseLayer (Structured Result)"]
    Resp --> UI
```

---

## 3. Komponen Utama

### 3.1. `AgentOrchestrator`
- Menerima `AgentRequest` dari UI/Provider.
- Mengoordinasikan validasi input, klasifikasi intent, pemilihan jalur (direct vs planned), eksekusi tool, dan pembentukan `AgentResponse` terstruktur.

### 3.2. `IntentClassifier` (Deterministic-First)
- Menggunakan pendekatan **deterministik** (tipe input: gambar vs teks, keyword/pattern matching, dan route asal) untuk mengklasifikasikan tugas ke 6 kategori:
  1. `food_recognition` (input gambar)
  2. `nutrition_analysis` (kalkulasi makro/kalori)
  3. `food_history` (kueri riwayat makan)
  4. `food_recommendation` (saran makanan harian)
  5. `meal_planning` (rencana makan)
  6. `general_nutrition_qa` (pertanyaan bebas — kandidat Cloud LLM jika tersedia)
- **Alasan**: Menghindari pemanggilan LLM untuk klasifikasi intent menghemat latency (0ms vs >800ms), biaya, dan baterai.

### 3.3. `ToolRegistry`
- Menyimpan daftar tool modular dengan kontrak input/output JSON-like yang tervalidasi, permission boundary, dan error contract yang seragam.

### 3.4. `ModelProviderAbstraction`
- Memisahkan business logic dari implementasi spesifik:
  - `VisionModelProvider` -> implementasi saat ini: `TfliteYoloProvider` (29 kelas).
  - `TextReasoningProvider` -> implementasi opsional: `CloudLlmProvider` (dengan fallback `DeterministicRuleProvider` saat offline/tanpa API key).

### 3.5. `ContextManager`
- Mengambil konteks minimal yang dibutuhkan (`UserNutritionProfile`, target kalori harian, riwayat makan hari ini) dari repository lokal/Firestore.
- Menerapkan *data minimization*: tidak pernah menyertakan PII (email, UID, foto mentah) ke payload cloud.

### 3.6. `AIResponseLayer`
- Mengembalikan `AgentResponse` terstruktur dengan status eksplisit:
  - `success`
  - `partial_result` (misal: makanan terdeteksi, tapi data TKPI tidak ditemukan / `unmapped`)
  - `invalid_input`
  - `low_confidence` (confidence `< 0.30`)
  - `tool_failure`
  - `model_unavailable`
