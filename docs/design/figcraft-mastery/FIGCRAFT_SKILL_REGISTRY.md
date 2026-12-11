# FigCraft Skill Registry

Tanggal: 2026-12-03

## 1. Skill Terpasang & Terverifikasi
| Skill | Sumber / Publisher | Lokasi Lokal | Relevansi |
|---|---|---|---|
| `figcraft` | `mroxso/artcraft-skills@figcraft` (GitHub / skills.sh) | `~/.agents/skills/figcraft` (symlinked ke Antigravity) | **Core**: Protokol kontrol FigCraft, MCP bridge, batching, dan verifikasi visual. |
| `frontend-design` | Global Antigravity Skill | `~/.gemini/config/skills/frontend-design` | **Product/UI**: Arah estetika, tipografi, dan anti-slop UI. |
| `m3-expressive` | Global Antigravity Skill | `~/.gemini/config/skills/m3-expressive` | **Specialized**: Komponen Material 3, motion, dan hierarki. |
| `ios-design-guidelines` | Global Antigravity Skill | `~/.gemini/config/skills/ios-design-guidelines` | **Mobile HIG**: Safe area, tap target 44pt, dynamic type. |
| `flutter-ai-ui-skill` | Workspace Skill | `.agents/skills/flutter-ai-ui-skill` | **Flutter UI**: Integrasi desain ke Flutter. |

## 2. Skill yang Tidak Di-install
Puluhan skill komunitas lain dari `skills.sh` (seperti `full-aigc-skills/figcraft-skills@*`, `divikwu/figcraft@*`, `296711867/figcraft-skills@*`) tidak di-install secara massal karena `mroxso/artcraft-skills@figcraft` sudah mencakup protokol inti resmi FigCraft dan mencegah duplikasi/bloat.
