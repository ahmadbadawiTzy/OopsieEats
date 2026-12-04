import React, { useEffect, useRef, useState } from 'react';
import { BubbleMenu, EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import Placeholder from '@tiptap/extension-placeholder';
import Highlight from '@tiptap/extension-highlight';
import TextStyle from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  BookOpen,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Table2,
  Underline as UnderlineIcon,
  Undo2,
  Upload,
} from 'lucide-react';
import { isSafeHttpsUrl } from '../../core/security';
import { ArticleReference } from '../../types/editorial';

interface TipTapEditorProps {
  html: string;
  references: ArticleReference[];
  onChange: (nextHtml: string, tiptapJson: Record<string, unknown>) => void;
  onUploadImage?: (file: File) => Promise<{ url: string; alt: string }>;
  onOpenReferenceModal?: () => void;
  insertCitationRequest?: { index: number; nonce: number } | null;
}

const SLASH_COMMANDS = [
  { id: 'h2', label: 'Heading 2 (Subjudul Bagian)', hint: 'Struktur utama artikel' },
  { id: 'h3', label: 'Heading 3 (Sub-bagian)', hint: 'Detail poin di bawah H2' },
  { id: 'bullet', label: 'Daftar Poin (Bullet List)', hint: 'Daftar poin tidak berurutan' },
  { id: 'ordered', label: 'Daftar Bernomor', hint: 'Langkah atau urutan' },
  { id: 'quote', label: 'Kutipan (Blockquote)', hint: 'Sorot pernyataan penting' },
  { id: 'table', label: 'Tabel Perbandingan (3x3)', hint: 'Data gizi atau perbandingan' },
  { id: 'hr', label: 'Garis Pemisah', hint: 'Pemisah antar bagian' },
  { id: 'image', label: 'Sisipkan Gambar', hint: 'Unggah atau tempel URL HTTPS' },
  { id: 'citation', label: 'Sisipkan Sitasi [n]', hint: 'Tautkan ke daftar referensi' },
];

export const TipTapEditor: React.FC<TipTapEditorProps> = ({
  html,
  references,
  onChange,
  onUploadImage,
  onOpenReferenceModal,
  insertCitationRequest,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showSlashMenu, setShowSlashMenu] = useState(false);
  const [showLinkDialog, setShowLinkDialog] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [showImageDialog, setShowImageDialog] = useState(false);
  const [imgUrl, setImgUrl] = useState('');
  const [imgAlt, setImgAlt] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [showCitationPicker, setShowCitationPicker] = useState(false);
  const lastExternalHtmlRef = useRef<string>(html);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Underline,
      TextStyle,
      Color,
      Highlight.configure({ multicolor: false }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          rel: 'noopener noreferrer',
          target: '_blank',
        },
      }),
      Image.configure({
        inline: false,
        allowBase64: false,
      }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Placeholder.configure({
        placeholder: 'Mulai menulis artikel di sini... Ketik "/" untuk menu blok cepat.',
      }),
    ],
    content: html || '<p></p>',
    editorProps: {
      attributes: {
        class: 'neo-tiptap-prosemirror',
        'data-testid': 'tiptap-editor-content',
        'aria-label': 'Editor Artikel Rich-Text',
      },
      handleKeyDown: (_view, event) => {
        if (event.key === '/') {
          setShowSlashMenu(true);
        } else if (event.key === 'Escape') {
          setShowSlashMenu(false);
          setShowCitationPicker(false);
        }
        return false;
      },
      handleDrop: (_view, event) => {
        const files = event.dataTransfer?.files;
        if (files && files.length > 0 && onUploadImage) {
          const file = files[0];
          if (file.type.startsWith('image/')) {
            event.preventDefault();
            void handleFileUpload(file);
            return true;
          }
        }
        return false;
      },
      handlePaste: (_view, event) => {
        const files = event.clipboardData?.files;
        if (files && files.length > 0 && onUploadImage) {
          const file = files[0];
          if (file.type.startsWith('image/')) {
            event.preventDefault();
            void handleFileUpload(file);
            return true;
          }
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const nextHtml = ed.getHTML();
      lastExternalHtmlRef.current = nextHtml;
      onChange(nextHtml, ed.getJSON() as Record<string, unknown>);
    },
  });

  useEffect(() => {
    if (!editor) return;
    if (html !== lastExternalHtmlRef.current) {
      lastExternalHtmlRef.current = html;
      editor.commands.setContent(html || '<p></p>', false);
    }
  }, [html, editor]);

  useEffect(() => {
    if (!editor || !insertCitationRequest) return;
    const idx = insertCitationRequest.index;
    editor
      .chain()
      .focus()
      .insertContent(
        ` <a href="#ref-${idx}" data-citation-index="${idx}">[${idx}]</a> `,
      )
      .run();
  }, [insertCitationRequest, editor]);

  const handleFileUpload = async (file: File) => {
    if (!onUploadImage || !editor) return;
    setUploadingImage(true);
    setImageError(null);
    try {
      const result = await onUploadImage(file);
      editor
        .chain()
        .focus()
        .setImage({
          src: result.url,
          alt: result.alt || file.name,
          title: result.alt || undefined,
        })
        .run();
      setShowImageDialog(false);
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : 'Gagal mengunggah gambar.',
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const applySlashCommand = (id: string) => {
    if (!editor) return;
    setShowSlashMenu(false);
    // Remove trailing "/" if typed
    const { from } = editor.state.selection;
    const textBefore = editor.state.doc.textBetween(
      Math.max(0, from - 1),
      from,
      '\n',
    );
    if (textBefore === '/') {
      editor.chain().focus().deleteRange({ from: from - 1, to: from }).run();
    }

    switch (id) {
      case 'h2':
        editor.chain().focus().toggleHeading({ level: 2 }).run();
        break;
      case 'h3':
        editor.chain().focus().toggleHeading({ level: 3 }).run();
        break;
      case 'bullet':
        editor.chain().focus().toggleBulletList().run();
        break;
      case 'ordered':
        editor.chain().focus().toggleOrderedList().run();
        break;
      case 'quote':
        editor.chain().focus().toggleBlockquote().run();
        break;
      case 'table':
        editor
          .chain()
          .focus()
          .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
          .run();
        break;
      case 'hr':
        editor.chain().focus().setHorizontalRule().run();
        break;
      case 'image':
        setShowImageDialog(true);
        break;
      case 'citation':
        setShowCitationPicker(true);
        break;
    }
  };

  const applyLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor) return;
    const clean = linkUrl.trim();
    if (!clean) {
      editor.chain().focus().unsetLink().run();
      setShowLinkDialog(false);
      return;
    }
    if (!isSafeHttpsUrl(clean)) {
      return;
    }
    editor
      .chain()
      .focus()
      .extendMarkRange('link')
      .setLink({ href: clean })
      .run();
    setShowLinkDialog(false);
    setLinkUrl('');
  };

  const insertImageByUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor) return;
    if (!isSafeHttpsUrl(imgUrl.trim())) {
      setImageError('URL gambar harus menggunakan protokol HTTPS yang valid.');
      return;
    }
    editor
      .chain()
      .focus()
      .setImage({
        src: imgUrl.trim(),
        alt: imgAlt.trim() || 'Ilustrasi artikel OopsieEats',
        title: imgAlt.trim() || undefined,
      })
      .run();
    setImgUrl('');
    setImgAlt('');
    setImageError(null);
    setShowImageDialog(false);
  };

  if (!editor) {
    return (
      <div className="neo-editor-loading">Memuat editor editorial...</div>
    );
  }

  return (
    <div className="neo-tiptap-wrapper">
      {/* Main Formatting Toolbar */}
      <div
        className="neo-tiptap-toolbar"
        role="toolbar"
        aria-label="Alat Pemformatan Artikel"
      >
        <div className="neo-toolbar-group">
          <button
            type="button"
            className="neo-tool-btn"
            onClick={() => editor.chain().focus().undo().run()}
            disabled={!editor.can().undo()}
            title="Urungkan (Ctrl+Z)"
            aria-label="Urungkan"
          >
            <Undo2 size={15} />
          </button>
          <button
            type="button"
            className="neo-tool-btn"
            onClick={() => editor.chain().focus().redo().run()}
            disabled={!editor.can().redo()}
            title="Ulangi (Ctrl+Y)"
            aria-label="Ulangi"
          >
            <Redo2 size={15} />
          </button>
        </div>

        <div className="neo-toolbar-group">
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive('heading', { level: 1 }) ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
            title="Heading 1"
            aria-label="Heading 1"
          >
            <Heading1 size={15} />
          </button>
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive('heading', { level: 2 }) ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            title="Heading 2"
            aria-label="Heading 2"
          >
            <Heading2 size={15} />
          </button>
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive('heading', { level: 3 }) ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            title="Heading 3"
            aria-label="Heading 3"
          >
            <Heading3 size={15} />
          </button>
        </div>

        <div className="neo-toolbar-group">
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive('bold') ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleBold().run()}
            title="Tebal (Ctrl+B)"
            aria-label="Tebal"
          >
            <Bold size={15} />
          </button>
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive('italic') ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleItalic().run()}
            title="Miring (Ctrl+I)"
            aria-label="Miring"
          >
            <Italic size={15} />
          </button>
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive('underline') ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            title="Garis Bawah (Ctrl+U)"
            aria-label="Garis Bawah"
          >
            <UnderlineIcon size={15} />
          </button>
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive('strike') ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleStrike().run()}
            title="Coret"
            aria-label="Coret"
          >
            <Strikethrough size={15} />
          </button>
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive('highlight') ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleHighlight().run()}
            title="Sorot Teks"
            aria-label="Sorot Teks"
          >
            <Highlighter size={15} />
          </button>
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive('code') ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleCode().run()}
            title="Kode Inline"
            aria-label="Kode Inline"
          >
            <Code size={15} />
          </button>
        </div>

        <div className="neo-toolbar-group">
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive({ textAlign: 'left' }) ? 'active' : ''}`}
            onClick={() => editor.chain().focus().setTextAlign('left').run()}
            title="Rata Kiri"
            aria-label="Rata Kiri"
          >
            <AlignLeft size={15} />
          </button>
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive({ textAlign: 'center' }) ? 'active' : ''}`}
            onClick={() => editor.chain().focus().setTextAlign('center').run()}
            title="Rata Tengah"
            aria-label="Rata Tengah"
          >
            <AlignCenter size={15} />
          </button>
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive({ textAlign: 'right' }) ? 'active' : ''}`}
            onClick={() => editor.chain().focus().setTextAlign('right').run()}
            title="Rata Kanan"
            aria-label="Rata Kanan"
          >
            <AlignRight size={15} />
          </button>
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive({ textAlign: 'justify' }) ? 'active' : ''}`}
            onClick={() => editor.chain().focus().setTextAlign('justify').run()}
            title="Rata Kiri-Kanan"
            aria-label="Rata Kiri-Kanan"
          >
            <AlignJustify size={15} />
          </button>
        </div>

        <div className="neo-toolbar-group">
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive('bulletList') ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            title="Daftar Poin"
            aria-label="Daftar Poin"
          >
            <List size={15} />
          </button>
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive('orderedList') ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            title="Daftar Bernomor"
            aria-label="Daftar Bernomor"
          >
            <ListOrdered size={15} />
          </button>
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive('blockquote') ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            title="Kutipan"
            aria-label="Kutipan"
          >
            <Quote size={15} />
          </button>
          <button
            type="button"
            className="neo-tool-btn"
            onClick={() => editor.chain().focus().setHorizontalRule().run()}
            title="Garis Pemisah"
            aria-label="Garis Pemisah"
          >
            <Minus size={15} />
          </button>
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive('table') ? 'active' : ''}`}
            onClick={() =>
              editor
                .chain()
                .focus()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run()
            }
            title="Sisipkan Tabel"
            aria-label="Sisipkan Tabel"
          >
            <Table2 size={15} />
          </button>
        </div>

        <div className="neo-toolbar-group">
          <button
            type="button"
            className={`neo-tool-btn ${editor.isActive('link') ? 'active' : ''}`}
            onClick={() => {
              const prev = editor.getAttributes('link').href as string | undefined;
              setLinkUrl(prev ?? '');
              setShowLinkDialog((v) => !v);
            }}
            title="Sisipkan Tautan"
            aria-label="Sisipkan Tautan"
          >
            <Link2 size={15} />
          </button>
          <button
            type="button"
            className="neo-tool-btn"
            onClick={() => {
              setImageError(null);
              setShowImageDialog((v) => !v);
            }}
            title="Sisipkan Gambar"
            aria-label="Sisipkan Gambar"
          >
            <ImagePlus size={15} />
          </button>
          <button
            type="button"
            className="neo-tool-btn neo-tool-citation"
            onClick={() => setShowCitationPicker((v) => !v)}
            title="Sisipkan Sitasi [n]"
            aria-label="Sisipkan Sitasi"
          >
            <BookOpen size={15} />
            <span>Sitasi</span>
          </button>
          <button
            type="button"
            className="neo-tool-btn"
            onClick={() => setShowSlashMenu((v) => !v)}
            title="Menu Blok Cepat (/)"
            aria-label="Menu Blok Cepat"
          >
            <span>/ Blok</span>
          </button>
        </div>
      </div>

      {/* Table Context Bar when inside a table */}
      {editor.isActive('table') && (
        <div className="neo-tiptap-subbar">
          <span className="neo-subbar-label">Kontrol Tabel:</span>
          <button type="button" className="neo-btn neo-btn-sm" onClick={() => editor.chain().focus().addRowAfter().run()}>
            + Baris
          </button>
          <button type="button" className="neo-btn neo-btn-sm" onClick={() => editor.chain().focus().addColumnAfter().run()}>
            + Kolom
          </button>
          <button type="button" className="neo-btn neo-btn-sm" onClick={() => editor.chain().focus().deleteRow().run()}>
            Hapus Baris
          </button>
          <button type="button" className="neo-btn neo-btn-sm" onClick={() => editor.chain().focus().deleteColumn().run()}>
            Hapus Kolom
          </button>
          <button type="button" className="neo-btn neo-btn-sm neo-btn-danger" onClick={() => editor.chain().focus().deleteTable().run()}>
            Hapus Tabel
          </button>
        </div>
      )}

      {/* Inline Link Popover */}
      {showLinkDialog && (
        <form className="neo-tiptap-popover" onSubmit={applyLink}>
          <input
            type="url"
            className="neo-input"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://..."
            aria-label="URL Tautan"
          />
          <button type="submit" className="neo-btn neo-btn-sm neo-btn-primary">
            Terapkan
          </button>
          <button
            type="button"
            className="neo-btn neo-btn-sm"
            onClick={() => setShowLinkDialog(false)}
          >
            Tutup
          </button>
        </form>
      )}

      {/* Inline Image Popover (Upload + HTTPS URL + Alt Text) */}
      {showImageDialog && (
        <div className="neo-tiptap-popover neo-stack" style={{ gap: '8px' }}>
          <div className="neo-row-between">
            <strong>Sisipkan Gambar ke Paragraf</strong>
            <button
              type="button"
              className="neo-btn neo-btn-sm"
              onClick={() => setShowImageDialog(false)}
            >
              Tutup
            </button>
          </div>
          {onUploadImage && (
            <div className="neo-row">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileUpload(f);
                }}
              />
              <button
                type="button"
                className="neo-btn neo-btn-sm neo-btn-lime"
                disabled={uploadingImage}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                <span>
                  {uploadingImage
                    ? 'Mengunggah ke Media Publik...'
                    : 'Unggah dari Komputer (JPEG/PNG/WEBP)'}
                </span>
              </button>
            </div>
          )}
          <form className="neo-grid-2" onSubmit={insertImageByUrl}>
            <input
              type="url"
              className="neo-input"
              value={imgUrl}
              onChange={(e) => setImgUrl(e.target.value)}
              placeholder="Atau tempel URL HTTPS gambar..."
              aria-label="URL Gambar"
            />
            <div className="neo-row">
              <input
                type="text"
                className="neo-input"
                value={imgAlt}
                onChange={(e) => setImgAlt(e.target.value)}
                placeholder="Alt text & keterangan gambar..."
                aria-label="Alt Text Gambar"
              />
              <button type="submit" className="neo-btn neo-btn-sm neo-btn-primary">
                Sisipkan
              </button>
            </div>
          </form>
          {imageError && <div className="neo-text-danger">{imageError}</div>}
        </div>
      )}

      {/* Inline Citation Quick Picker */}
      {showCitationPicker && (
        <div className="neo-tiptap-popover neo-stack" style={{ gap: '8px' }}>
          <div className="neo-row-between">
            <strong>Pilih Referensi untuk Disisipkan</strong>
            <div className="neo-row">
              {onOpenReferenceModal && (
                <button
                  type="button"
                  className="neo-btn neo-btn-sm neo-btn-lime"
                  onClick={() => {
                    setShowCitationPicker(false);
                    onOpenReferenceModal();
                  }}
                >
                  + Kelola Referensi
                </button>
              )}
              <button
                type="button"
                className="neo-btn neo-btn-sm"
                onClick={() => setShowCitationPicker(false)}
              >
                Tutup
              </button>
            </div>
          </div>
          {references.length === 0 ? (
            <p style={{ margin: 0, fontSize: '13px' }}>
              Belum ada referensi terdaftar. Tambahkan referensi melalui panel Referensi terlebih dahulu.
            </p>
          ) : (
            <div className="neo-citation-picker-list">
              {references.map((ref, idx) => (
                <button
                  key={ref.id}
                  type="button"
                  className="neo-citation-pick-item"
                  onClick={() => {
                    const num = idx + 1;
                    editor
                      .chain()
                      .focus()
                      .insertContent(
                        ` <a href="#ref-${num}" data-citation-index="${num}">[${num}]</a> `,
                      )
                      .run();
                    setShowCitationPicker(false);
                  }}
                >
                  <span className="neo-badge neo-badge-lime">[{idx + 1}]</span>
                  <span>
                    {ref.author || 'Sumber'} — {ref.title}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Slash Command Menu */}
      {showSlashMenu && (
        <div className="neo-slash-menu" role="menu" aria-label="Menu Blok Cepat">
          {SLASH_COMMANDS.map((cmd) => (
            <button
              key={cmd.id}
              type="button"
              role="menuitem"
              className="neo-slash-item"
              onClick={() => applySlashCommand(cmd.id)}
            >
              <strong>{cmd.label}</strong>
              <span>{cmd.hint}</span>
            </button>
          ))}
        </div>
      )}

      {/* Floating Formatting Bubble Menu */}
      {typeof window !== 'undefined' && (
        <BubbleMenu editor={editor} tippyOptions={{ duration: 100 }}>
          <div className="neo-bubble-menu">
            <button
              type="button"
              className={`neo-tool-btn ${editor.isActive('bold') ? 'active' : ''}`}
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              <Bold size={13} />
            </button>
            <button
              type="button"
              className={`neo-tool-btn ${editor.isActive('italic') ? 'active' : ''}`}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              <Italic size={13} />
            </button>
            <button
              type="button"
              className={`neo-tool-btn ${editor.isActive('underline') ? 'active' : ''}`}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
            >
              <UnderlineIcon size={13} />
            </button>
            <button
              type="button"
              className={`neo-tool-btn ${editor.isActive('highlight') ? 'active' : ''}`}
              onClick={() => editor.chain().focus().toggleHighlight().run()}
            >
              <Highlighter size={13} />
            </button>
          </div>
        </BubbleMenu>
      )}

      {/* Main ProseMirror Writing Surface */}
      <div className="neo-tiptap-surface">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
};
