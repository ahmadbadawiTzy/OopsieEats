# FigCraft MCP Capability Map

Tanggal: 2026-12-03  
Sumber: Inspeksi langsung `/home/ahmadbadawi/.gemini/antigravity/mcp/figcraft/*.json` & `instructions.md`

## 1. Inventaris Lengkap 19 MCP Tools FigCraft

| Kategori | Tool MCP | Fungsi Utama | Mutasi / Undoable | Batch Support |
|---|---|---|---|---|
| **Document** | `open_file` | Membuka `.figcraft`, `.json`, `.fig`, `.sketch` | Ya (session) | Tidak |
| **Document** | `save_file` | Menyimpan dokumen aktif ke `.figcraft` | Ya (disk) | Tidak |
| **Document** | `inspect_document` | Membaca struktur dokumen, halaman, layer tree, styles, variables | Tidak (read-only) | Tidak |
| **Node / Layer** | `create_node` | Membuat layer (`FRAME`, `TEXT`, `RECTANGLE`, dll.) | Ya (undoable) | Via `batch` |
| **Node / Layer** | `get_node` | Membaca 1 layer beserta children hingga `depth` | Tidak (read-only) | Tidak |
| **Node / Layer** | `set_properties` | Mengubah properti 1+ layer sebagai 1 undo step | Ya (undoable) | Multi-`ids` |
| **Node / Layer** | `select` | Mengganti seleksi aktif dengan `ids` | Ya (UI state) | Multi-`ids` |
| **Text** | `type_text` | Mengetik teks ke layer `TEXT` | Ya (undoable) | Tidak |
| **Command & Batch** | `list_commands` | Mencari command ID, parameter, shortcut | Tidak (read-only) | Tidak |
| **Command & Batch** | `run_command` | Menjalankan 1 command by ID dengan JSON params | Tergantung command | Tidak |
| **Command & Batch** | `batch` | Menjalankan banyak command berurutan sebagai 1 undo step | Ya (1 undo step) | **Ya** |
| **History** | `undo` / `redo` | Undo / redo perubahan terakhir | Ya | Tidak |
| **Input / UI** | `inspect_ui` | Membaca state UI, zoom, window list | Tidak (read-only) | Tidak |
| **Input / UI** | `pointer` / `key` | Simulasi mouse/keyboard di canvas | Ya | Tidak |
| **Rendering / Export** | `screenshot` | Render PNG halaman atau layer tertentu untuk inspeksi visual | Tidak (read-only) | Multi-`ids` |
| **Rendering / Export** | `export` | Ekspor layer ke `png`, `jpg`, `svg`, `webp`, dll. | Ya (disk) | Multi-`ids` |
| **Collaboration** | `wait_for_changes` | Menunggu event komentar baru (`after`, `timeoutMs`) | Tidak (read-only) | Tidak |
