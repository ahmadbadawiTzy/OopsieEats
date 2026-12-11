# FigCraft Known Limitations

Tanggal: 2026-12-03  
Sumber: Observasi langsung pada sesi headless FigCraft MCP.

1. **Top-Level Styling Arguments Ditolak**: `create_node` menolak properti styling di level root (`fill`, `stroke`, `strokeWidth`). Semua properti styling wajib berada di dalam `props: { ... }`.
2. **Penamaan Properti Stroke**: Menggunakan `strokeWeight`, bukan `strokeWidth`.
3. **Headless Session Isolation**: Mode headless memulai sesi `"Untitled"` di memori (`path: null`). Untuk mengedit file `.figcraft` yang ada, wajib memanggil `open_file` terlebih dahulu.
4. **Minimized/Covered Window**: Pada mode desktop non-headless, `ui.screenshot` tidak dapat mengambil gambar jika jendela diminimize (gunakan `screenshot` / `ui.render` yang merender langsung dari engine).
5. **Strict Unknown Property Rejection**: Parameter atau properti yang tidak dikenal langsung menghasilkan error dan membatalkan eksekusi node tersebut.
