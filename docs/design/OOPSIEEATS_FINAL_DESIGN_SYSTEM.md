# OopsieEats Final Design System (M3 Expressive × Controlled Neo-Brutalism)

Tanggal: 2026-12-03

## 1. Prinsip Arsitektur Visual
- **One Bright Hero Moment + Quiet Chrome** (`unslop`): 1–2 elemen utama per layar (Hero Calorie Card / Editorial Photo / Primary CTA Pill `#CCFF00`) memegang kontras tinggi; elemen pendukung menggunakan tonal surface (`#F0ECE1` Light / `#1A1A1A` Dark) tanpa border tebal berlebihan.
- **M3 Expressive Shape Tension & Nested Radii** (`m3-expressive`): Hero Card `24px`, Standard Card `16px`, Inner Photo/Macro Card `10–12px` (`inner = outer - padding`), Primary Scan CTA & Bottom Nav & Filter Chips `999px` (full pill).
- **Color Tokens**: Light `#FBF9F4` / `#FFFFFF` / `#F0ECE1` / `#111111`; Dark `#121212` / `#1A1A1A` / `#242424` / `#F5F3EC`; Accents `#CCFF00` (Brand Lime), `#15803D` (Forest), `#1D4ED8` (Protein), `#FF6B00` (Karbo), `#C4B5FD` (Lemak), `#FFD600` (Warning), `#DC2626` (Destructive). **0% Pink, 0% Emoji Icons.**
- **Flutter Implementability**: Seluruh komponen memetakan langsung ke `AppTheme.lightTheme`, `AppTheme.darkTheme`, `NeoTokens`, `NeoTypography`, dan `AppIcons` di `frontend/lib/core/`.
