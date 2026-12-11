# FigCraft Execution Optimization & Error Recovery

Tanggal: 2026-12-03

## 1. Dependency-Aware Execution Graph
```mermaid
flowchart TD
    A["inspect_document (depth: 1)"] --> B["Page & Design System Setup"]
    B --> C["Reusable Components"]
    C --> D["Screen Frames (Auto-Layout)"]
    D --> E["Prototype Interactions"]
    E --> F["screenshot (Visual QA)"]
    F -->|Defect Found| G["set_properties (Fix)"]
    G --> F
    F -->|Pass| H["save_file (.figcraft)"]
```

## 2. Aturan Efisiensi
- **Batching**: Gunakan `batch` untuk urutan command yang sudah pasti (1 undo step, hemat round-trip).
- **Bounded Inspection**: Gunakan `depth: 1` atau `get_node(id)` daripada membaca seluruh tree berulang kali.
- **No Blind Retries**: Jika tool mengembalikan `unknown arguments` atau `unknown properties`, baca daftar properti yang valid dari pesan error lalu perbaiki argumen.
- **Idempotency**: Simpan `id` hasil `create_node` dan gunakan untuk `set_properties` atau `parent` berikutnya agar tidak membuat node duplikat.
