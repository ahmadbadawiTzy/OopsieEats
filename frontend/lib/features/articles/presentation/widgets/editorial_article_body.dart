import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:oopsieeats/core/app_icons.dart';
import 'package:oopsieeats/core/neo_tokens.dart';
import 'package:oopsieeats/features/articles/domain/services/editorial_content_parser.dart';

/// Native Flutter renderer for parsed OopsieEats Editorial Studio 2.0 content.
/// Supports headings (H1-H4), rich paragraphs (bold, italic, underline, strike,
/// inline code, highlight, safe links, interactive citation chips), bullet and
/// ordered lists, blockquotes, code blocks, tables, inline images with captions,
/// and dividers — without ever leaking raw HTML/JSON/Markdown to readers.
class EditorialArticleBody extends StatefulWidget {
  final List<EditorialBlock> blocks;
  final double bodyFontSize;
  final ValueChanged<int>? onCitationTap;
  final ValueChanged<String>? onLinkTap;

  const EditorialArticleBody({
    super.key,
    required this.blocks,
    this.bodyFontSize = 15,
    this.onCitationTap,
    this.onLinkTap,
  });

  @override
  State<EditorialArticleBody> createState() => _EditorialArticleBodyState();
}

class _EditorialArticleBodyState extends State<EditorialArticleBody> {
  final List<TapGestureRecognizer> _recognizers = [];

  @override
  void dispose() {
    _clearRecognizers();
    super.dispose();
  }

  void _clearRecognizers() {
    for (final r in _recognizers) {
      r.dispose();
    }
    _recognizers.clear();
  }

  TapGestureRecognizer _registerTap(VoidCallback onTap) {
    final recognizer = TapGestureRecognizer()..onTap = onTap;
    _recognizers.add(recognizer);
    return recognizer;
  }

  double get _h1Size => widget.bodyFontSize >= 17 ? 24 : 22;
  double get _h2Size => widget.bodyFontSize >= 17 ? 20 : 18;
  double get _h3Size => widget.bodyFontSize >= 17 ? 18 : 16;
  double get _h4Size => widget.bodyFontSize >= 17 ? 17 : 15;

  @override
  Widget build(BuildContext context) {
    _clearRecognizers();

    if (widget.blocks.isEmpty) {
      return Text(
        'Konten artikel belum tersedia.',
        style: TextStyle(
          fontSize: widget.bodyFontSize,
          color: NeoTokens.inkSecondary,
          height: 1.65,
        ),
      );
    }

    final children = <Widget>[];
    for (var i = 0; i < widget.blocks.length; i++) {
      final block = widget.blocks[i];
      final isFirst = i == 0;
      children.add(_buildBlock(context, block, isFirst: isFirst));
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: children,
    );
  }

  Widget _buildBlock(
    BuildContext context,
    EditorialBlock block, {
    required bool isFirst,
  }) {
    switch (block.kind) {
      case EditorialBlockKind.heading:
        return _buildHeading(block, isFirst: isFirst);
      case EditorialBlockKind.paragraph:
        return Padding(
          padding: const EdgeInsets.only(bottom: NeoTokens.space14),
          child: _buildRichText(
            block.spans,
            baseStyle: TextStyle(
              fontSize: widget.bodyFontSize,
              color: NeoTokens.ink,
              height: 1.7,
              letterSpacing: -0.1,
            ),
          ),
        );
      case EditorialBlockKind.bulletList:
        return _buildList(block.listItems, ordered: false);
      case EditorialBlockKind.orderedList:
        return _buildList(block.listItems, ordered: true);
      case EditorialBlockKind.blockquote:
        return _buildBlockquote(block);
      case EditorialBlockKind.codeBlock:
        return _buildCodeBlock(block.codeText ?? '');
      case EditorialBlockKind.divider:
        return Padding(
          padding: const EdgeInsets.symmetric(vertical: NeoTokens.space16),
          child: Container(
            height: 1.5,
            color: NeoTokens.ink.withValues(alpha: 0.16),
          ),
        );
      case EditorialBlockKind.image:
        return _buildInlineImage(block.imageUrl ?? '', block.imageCaption);
      case EditorialBlockKind.table:
        return _buildTable(block.tableRows, hasHeader: block.tableHasHeader);
    }
  }

  Widget _buildHeading(EditorialBlock block, {required bool isFirst}) {
    final topPad = isFirst
        ? 0.0
        : (block.headingLevel <= 2 ? NeoTokens.space24 : NeoTokens.space16);
    final bottomPad = block.headingLevel <= 2
        ? NeoTokens.space10
        : NeoTokens.space8;
    final size = switch (block.headingLevel) {
      1 => _h1Size,
      2 => _h2Size,
      3 => _h3Size,
      _ => _h4Size,
    };

    final headingText = _buildRichText(
      block.spans,
      baseStyle: TextStyle(
        fontSize: size,
        fontWeight: FontWeight.w900,
        color: NeoTokens.ink,
        height: 1.28,
        letterSpacing: -0.35,
      ),
    );

    if (block.headingLevel == 2) {
      return Padding(
        padding: EdgeInsets.only(top: topPad, bottom: bottomPad),
        child: Container(
          padding: const EdgeInsets.only(left: NeoTokens.space10),
          decoration: const BoxDecoration(
            border: Border(
              left: BorderSide(color: NeoTokens.lime, width: 4),
            ),
          ),
          child: headingText,
        ),
      );
    }

    return Padding(
      padding: EdgeInsets.only(top: topPad, bottom: bottomPad),
      child: headingText,
    );
  }

  Widget _buildList(
    List<List<EditorialInlineSpan>> items, {
    required bool ordered,
  }) {
    final baseStyle = TextStyle(
      fontSize: widget.bodyFontSize,
      color: NeoTokens.ink,
      height: 1.65,
      letterSpacing: -0.1,
    );

    return Padding(
      padding: const EdgeInsets.only(bottom: NeoTokens.space14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (var i = 0; i < items.length; i++)
            Padding(
              padding: EdgeInsets.only(
                bottom: i == items.length - 1 ? 0 : NeoTokens.space8,
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (ordered)
                    Container(
                      constraints: const BoxConstraints(minWidth: 24),
                      margin: const EdgeInsets.only(top: 2, right: 8),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 5,
                        vertical: 1,
                      ),
                      decoration: BoxDecoration(
                        color: NeoTokens.recess,
                        borderRadius: BorderRadius.circular(4),
                        border: Border.all(
                          color: NeoTokens.ink,
                          width: 1.2,
                        ),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        '${i + 1}',
                        style: const TextStyle(
                          fontFamily: 'monospace',
                          fontSize: 11,
                          fontWeight: FontWeight.w900,
                          color: NeoTokens.ink,
                        ),
                      ),
                    )
                  else
                    Container(
                      width: 7,
                      height: 7,
                      margin: const EdgeInsets.only(top: 10, left: 4, right: 12),
                      decoration: BoxDecoration(
                        color: NeoTokens.lime,
                        borderRadius: BorderRadius.circular(2),
                        border: Border.all(color: NeoTokens.ink, width: 1.2),
                      ),
                    ),
                  Expanded(
                    child: _buildRichText(items[i], baseStyle: baseStyle),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildBlockquote(EditorialBlock block) {
    return Container(
      margin: const EdgeInsets.only(
        top: NeoTokens.space4,
        bottom: NeoTokens.space16,
      ),
      padding: const EdgeInsets.all(NeoTokens.space14),
      decoration: BoxDecoration(
        color: NeoTokens.recess,
        borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
        border: Border.all(
          color: NeoTokens.ink,
          width: NeoTokens.borderWidthThin,
        ),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Padding(
            padding: EdgeInsets.only(top: 2, right: 8),
            child: Icon(
              AppIcons.formatQuote,
              size: AppIcons.sizeControl,
              color: NeoTokens.ink,
            ),
          ),
          Expanded(
            child: _buildRichText(
              block.spans,
              baseStyle: TextStyle(
                fontSize: widget.bodyFontSize,
                fontWeight: FontWeight.w600,
                fontStyle: FontStyle.italic,
                color: NeoTokens.ink,
                height: 1.6,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildCodeBlock(String code) {
    return Container(
      margin: const EdgeInsets.only(bottom: NeoTokens.space16),
      padding: const EdgeInsets.all(NeoTokens.space12),
      decoration: BoxDecoration(
        color: NeoTokens.hud,
        borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
        border: Border.all(
          color: NeoTokens.ink,
          width: NeoTokens.borderWidthThin,
        ),
      ),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: SelectableText(
          code,
          style: const TextStyle(
            fontFamily: 'monospace',
            fontSize: 13,
            color: NeoTokens.inkOnDark,
            height: 1.5,
          ),
        ),
      ),
    );
  }

  Widget _buildInlineImage(String url, String? caption) {
    return Padding(
      padding: const EdgeInsets.only(
        top: NeoTokens.space4,
        bottom: NeoTokens.space16,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            decoration: BoxDecoration(
              color: NeoTokens.recess,
              borderRadius: BorderRadius.circular(NeoTokens.radiusMedium),
              border: Border.all(
                color: NeoTokens.ink,
                width: NeoTokens.borderWidthThin,
              ),
              boxShadow: NeoTokens.neoBoxShadowSmall(),
            ),
            clipBehavior: Clip.antiAlias,
            child: AspectRatio(
              aspectRatio: 16 / 10,
              child: Image.network(
                url,
                fit: BoxFit.cover,
                loadingBuilder: (_, child, progress) {
                  if (progress == null) return child;
                  return Container(
                    color: NeoTokens.recess,
                    alignment: Alignment.center,
                    child: const CircularProgressIndicator(
                      strokeWidth: 2,
                      valueColor: AlwaysStoppedAnimation(NeoTokens.ink),
                    ),
                  );
                },
                errorBuilder: (_, __, ___) => Container(
                  color: NeoTokens.recess,
                  padding: const EdgeInsets.all(NeoTokens.space16),
                  alignment: Alignment.center,
                  child: const Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        AppIcons.imageNotSupported,
                        size: AppIcons.sizeControl,
                        color: NeoTokens.inkSecondary,
                      ),
                      SizedBox(width: 8),
                      Flexible(
                        child: Text(
                          'Gambar ilustrasi tidak dapat dimuat',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: NeoTokens.inkSecondary,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          if (caption != null && caption.trim().isNotEmpty) ...[
            const SizedBox(height: NeoTokens.space6),
            Text(
              caption.trim(),
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w500,
                fontStyle: FontStyle.italic,
                color: NeoTokens.inkSecondary,
                height: 1.4,
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildTable(List<List<String>> rows, {required bool hasHeader}) {
    if (rows.isEmpty) return const SizedBox.shrink();
    final colCount = rows.fold<int>(
      0,
      (maxCol, r) => r.length > maxCol ? r.length : maxCol,
    );
    if (colCount == 0) return const SizedBox.shrink();

    return Container(
      margin: const EdgeInsets.only(bottom: NeoTokens.space16),
      decoration: BoxDecoration(
        color: NeoTokens.paper,
        borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
        border: Border.all(
          color: NeoTokens.ink,
          width: NeoTokens.borderWidthThin,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Table(
          defaultColumnWidth: const IntrinsicColumnWidth(),
          border: TableBorder.symmetric(
            inside: BorderSide(
              color: NeoTokens.ink.withValues(alpha: 0.25),
              width: 1,
            ),
          ),
          children: [
            for (var r = 0; r < rows.length; r++)
              TableRow(
                decoration: BoxDecoration(
                  color: hasHeader && r == 0
                      ? NeoTokens.recess
                      : (r.isOdd ? NeoTokens.canvas : NeoTokens.paper),
                ),
                children: [
                  for (var c = 0; c < colCount; c++)
                    Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 9,
                      ),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 220),
                        child: Text(
                          c < rows[r].length ? rows[r][c] : '',
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: hasHeader && r == 0
                                ? FontWeight.w800
                                : FontWeight.w500,
                            color: NeoTokens.ink,
                            height: 1.4,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildRichText(
    List<EditorialInlineSpan> spans, {
    required TextStyle baseStyle,
  }) {
    return Text.rich(
      TextSpan(
        style: baseStyle,
        children: spans.map((span) => _toInlineSpan(span, baseStyle)).toList(),
      ),
    );
  }

  InlineSpan _toInlineSpan(EditorialInlineSpan span, TextStyle baseStyle) {
    switch (span.kind) {
      case EditorialSpanKind.plain:
        return TextSpan(text: span.text);
      case EditorialSpanKind.bold:
        return TextSpan(
          text: span.text,
          style: baseStyle.copyWith(fontWeight: FontWeight.w800),
        );
      case EditorialSpanKind.italic:
        return TextSpan(
          text: span.text,
          style: baseStyle.copyWith(fontStyle: FontStyle.italic),
        );
      case EditorialSpanKind.boldItalic:
        return TextSpan(
          text: span.text,
          style: baseStyle.copyWith(
            fontWeight: FontWeight.w800,
            fontStyle: FontStyle.italic,
          ),
        );
      case EditorialSpanKind.underline:
        return TextSpan(
          text: span.text,
          style: baseStyle.copyWith(decoration: TextDecoration.underline),
        );
      case EditorialSpanKind.strikethrough:
        return TextSpan(
          text: span.text,
          style: baseStyle.copyWith(
            decoration: TextDecoration.lineThrough,
            color: NeoTokens.inkSecondary,
          ),
        );
      case EditorialSpanKind.code:
        return WidgetSpan(
          alignment: PlaceholderAlignment.middle,
          child: Container(
            margin: const EdgeInsets.symmetric(horizontal: 2),
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
            decoration: BoxDecoration(
              color: NeoTokens.recess,
              borderRadius: BorderRadius.circular(4),
              border: Border.all(
                color: NeoTokens.ink.withValues(alpha: 0.35),
                width: 1,
              ),
            ),
            child: Text(
              span.text,
              style: const TextStyle(
                fontFamily: 'monospace',
                fontSize: 13,
                fontWeight: FontWeight.w700,
                color: NeoTokens.ink,
              ),
            ),
          ),
        );
      case EditorialSpanKind.highlight:
        return TextSpan(
          text: span.text,
          style: baseStyle.copyWith(
            backgroundColor: NeoTokens.lime.withValues(alpha: 0.55),
            fontWeight: FontWeight.w700,
          ),
        );
      case EditorialSpanKind.link:
        final targetUrl = span.url;
        return TextSpan(
          text: span.text,
          style: baseStyle.copyWith(
            color: NeoTokens.cobalt,
            fontWeight: FontWeight.w700,
            decoration: TextDecoration.underline,
            decorationColor: NeoTokens.cobalt,
          ),
          recognizer: targetUrl != null
              ? _registerTap(() => _handleLinkAction(targetUrl))
              : null,
        );
      case EditorialSpanKind.citation:
        final idx = span.citationIndex;
        return WidgetSpan(
          alignment: PlaceholderAlignment.middle,
          child: GestureDetector(
            onTap: idx != null && widget.onCitationTap != null
                ? () => widget.onCitationTap!(idx)
                : null,
            child: Container(
              margin: const EdgeInsets.symmetric(horizontal: 2),
              padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
              decoration: BoxDecoration(
                color: NeoTokens.lime,
                borderRadius: BorderRadius.circular(4),
                border: Border.all(color: NeoTokens.ink, width: 1),
              ),
              child: Text(
                span.text,
                style: const TextStyle(
                  fontFamily: 'monospace',
                  fontSize: 10,
                  fontWeight: FontWeight.w900,
                  color: NeoTokens.ink,
                ),
              ),
            ),
          ),
        );
    }
  }

  void _handleLinkAction(String url) {
    if (!isSafeArticleUrl(url)) return;
    if (widget.onLinkTap != null) {
      widget.onLinkTap!(url);
      return;
    }
    showSafeArticleLinkSheet(context, url);
  }
}

/// Shows a safe bottom sheet displaying the verified HTTPS/HTTP URL so the user
/// can inspect the domain and copy the link cleanly without blind redirects.
Future<void> showSafeArticleLinkSheet(BuildContext context, String url) async {
  if (!isSafeArticleUrl(url)) return;
  final uri = Uri.tryParse(url);
  final host = uri?.host ?? url;

  await showModalBottomSheet<void>(
    context: context,
    backgroundColor: NeoTokens.paper,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      side: BorderSide(color: NeoTokens.ink, width: 2),
    ),
    builder: (sheetCtx) {
      return SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const Icon(
                    AppIcons.link,
                    size: AppIcons.sizeControl,
                    color: NeoTokens.cobalt,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'Tautan Eksternal ($host)',
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w900,
                        color: NeoTokens.ink,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: NeoTokens.recess,
                  borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
                  border: Border.all(
                    color: NeoTokens.ink,
                    width: NeoTokens.borderWidthThin,
                  ),
                ),
                child: SelectableText(
                  url,
                  style: const TextStyle(
                    fontFamily: 'monospace',
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: NeoTokens.ink,
                    height: 1.4,
                  ),
                ),
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () => Navigator.pop(sheetCtx),
                      child: const Text('Tutup'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: ElevatedButton.icon(
                      onPressed: () async {
                        await Clipboard.setData(ClipboardData(text: url));
                        if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                        if (context.mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                              content: Text(
                                'Tautan disalin. Buka melalui browser perangkat Anda.',
                              ),
                            ),
                          );
                        }
                      },
                      icon: const Icon(
                        AppIcons.copy,
                        size: AppIcons.sizeMedium,
                      ),
                      label: const Text('Salin Tautan'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      );
    },
  );
}
