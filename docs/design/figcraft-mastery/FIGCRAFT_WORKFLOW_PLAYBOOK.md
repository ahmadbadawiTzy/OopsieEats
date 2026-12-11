# FigCraft Workflow Playbook

Tanggal: 2026-12-03

## 1. Alur Kerja Standar (SOP)
1. **Inspect Document**: Selalu panggil `inspect_document(depth: 1)` sebelum memodifikasi dokumen apa pun.
2. **Design System First**: Definisikan warna, tipografi, dan radius konsisten sebelum membuat screen.
3. **Frame & Auto-Layout**: Gunakan `layout: "vertical" | "horizontal"`, `padding`, `gap`, dan `sizingH`/`sizingV` (`fill`/`hug`/`fixed`) alih-alih posisi absolut manual agar responsif.
4. **Component & Asset Reuse**: Gunakan `list_commands` untuk perintah komponen/asset, dan hindari duplikasi node.
5. **Typography**: Gunakan `textAutoResize: "height"` + `sizingH: "fill"` untuk teks paragraf/judul agar tidak overflow horizontal.
6. **Prototype & Scroll**: Aktifkan `clip: true` dan `overflow: "vertical"` pada frame scrollable; hubungkan interaksi via `interactions` atau command prototype.
7. **Render & Visual QA**: Wajib panggil `screenshot(ids: [...])` setelah membuat atau mengubah screen, inspeksi PNG hasilnya, perbaiki cacat dengan `set_properties`, lalu render ulang.
8. **Save**: Simpan dengan `save_file` ke `.figcraft` setelah seluruh verifikasi lulus.
