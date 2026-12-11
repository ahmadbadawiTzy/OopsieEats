# AI Agent Execution Flow — OopsieEats

Tanggal: 2026-12-03  
Branch: `feat/ui-ux-refinement`

## 1. Alur Eksekusi Utama (Hybrid Fast-Path vs Planned-Path)

Tidak semua permintaan perlu melewati LLM atau multi-step planning. Tugas inti seperti *Food Recognition* menggunakan **Fast-Path (Direct Tool Execution)** agar tetap instan dan offline-first.

```mermaid
flowchart TD
    Start(["User Request (Image / Text / Action)"]) --> Validate{"Input Validation"}
    Validate -->|Invalid| ErrInvalid["Return: invalid_input"]
    Validate -->|Valid| Intent["IntentClassifier (Deterministic)"]

    Intent -->|Image / Scan| FastPath["Fast-Path: Direct Tool Execution"]
    FastPath --> YOLO["FoodRecognitionTool (YOLO TFLite)"]
    YOLO -->|Model Unavailable| ErrModel["Return: model_unavailable"]
    YOLO -->|Detections| CheckConf{"Confidence >= 0.30?"}
    CheckConf -->|No| LowConf["Flag: low_confidence"]
    CheckConf -->|Yes| TKPI["TKPIQueryTool + NutritionLookupTool"]
    LowConf --> TKPI
    TKPI -->|All Mapped| Success["Return: success"]
    TKPI -->|Some Unmapped| Partial["Return: partial_result"]

    Intent -->|Text / Complex Query| CheckNet{"Cloud LLM Enabled & Online?"}
    CheckNet -->|No / Offline| LocalRule["DeterministicRuleProvider + Local Tools"]
    LocalRule --> Success
    CheckNet -->|Yes| CloudPlan["TaskPlanner + ContextManager (Minimized)"]
    CloudPlan --> ExecTools["Execute Selected Tools"]
    ExecTools -->|Tool Error| ToolFail["Return: tool_failure + Fallback"]
    ExecTools -->|OK| GenResp["Generate Structured Response"]
    GenResp --> Success
```

---

## 2. Alur Penanganan Kegagalan (Failure Handling)

```mermaid
flowchart LR
    ToolCall["Tool Execution"] -->|FormatException / Corrupt Image| E1["invalid_input + Log"]
    ToolCall -->|TFLite Isolate Error| E2["model_unavailable + Log"]
    ToolCall -->|Firestore Offline| E3["Fallback to assets/data/seed_foods.json"]
    ToolCall -->|Cloud Timeout / No Key| E4["Fallback to DeterministicRuleProvider"]
```
