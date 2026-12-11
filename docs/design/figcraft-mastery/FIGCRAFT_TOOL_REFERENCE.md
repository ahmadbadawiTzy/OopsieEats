# FigCraft Tool Reference (Schema & Parameter Nyata)

Tanggal: 2026-12-03  
Sumber: Validasi schema `/home/ahmadbadawi/.gemini/antigravity/mcp/figcraft/*.json` & uji eksekusi langsung.

## 1. Aturan Kritis Parameter
1. **Styling di `create_node` & `set_properties` WAJIB masuk di dalam `props: { ... }`** — bukan top-level argument!
2. **Gunakan `strokeWeight`**, bukan `strokeWidth` (hasil uji langsung: `strokeWidth` ditolak sebagai unknown property).
3. **Koordinat `x`, `y`** pada `create_node` dan `set_properties` bersifat **relatif terhadap parent frame** (atau page jika tanpa parent).
4. **Warna** menggunakan format `"#RRGGBB"` atau `"#RRGGBBAA"`, atau `{$var: id/name}`.

---

## 2. Properti Utama `props` (`node.create` / `node.set`)
- **Geometry & Layout**: `x`, `y`, `width`, `height`, `rotation`, `clip`, `overflow` (`vertical`/`horizontal`), `layout` (`null|horizontal|vertical|grid`), `gap`, `crossGap`, `padding` (`n` atau `[t,r,b,l]`), `mainAlign` (`min|center|max|spaceBetween`), `crossAlign` (`min|center|max|baseline`), `sizingH`/`sizingV` (`fixed|hug|fill`), `absolute` (bool).
- **Appearance**: `fill`, `fills`, `stroke`, `strokes`, `strokeWeight`, `strokeAlign` (`inside|center|outside`), `cornerRadius` (`n` atau `[tl,tr,br,bl]`), `opacity`, `effects`.
- **Typography**: `characters`, `fontFamily`, `fontStyle`, `fontSize`, `lineHeight`, `letterSpacing`, `textAlign` (`left|center|right|justified`), `textAutoResize` (`widthAndHeight|height|none|truncate`), `maxLines`.
- **Prototyping**: `interactions`.

---

## 3. Contoh Pemanggilan Terverifikasi
```json
// create_node (Frame dengan Auto-Layout & Scroll)
{
  "type": "FRAME",
  "name": "Test Mobile Screen",
  "x": 0,
  "y": 0,
  "width": 390,
  "height": 844,
  "props": {
    "fill": "#FBF9F4",
    "stroke": "#111111",
    "strokeWeight": 2,
    "clip": true,
    "layout": "vertical",
    "overflow": "vertical",
    "padding": [24, 20, 24, 20],
    "gap": 16
  }
}
```
```json
// set_properties (Update warna teks)
{
  "ids": [5],
  "props": {
    "fill": "#111111"
  }
}
```
