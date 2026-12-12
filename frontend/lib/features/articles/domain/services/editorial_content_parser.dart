import 'dart:convert';

/// Inline styling span inside an editorial article paragraph, heading, quote, or list item.
enum EditorialSpanKind {
  plain,
  bold,
  italic,
  boldItalic,
  underline,
  strikethrough,
  code,
  highlight,
  link,
  citation,
}

class EditorialInlineSpan {
  final String text;
  final EditorialSpanKind kind;
  final String? url;
  final int? citationIndex;

  const EditorialInlineSpan({
    required this.text,
    this.kind = EditorialSpanKind.plain,
    this.url,
    this.citationIndex,
  });
}

enum EditorialBlockKind {
  heading,
  paragraph,
  bulletList,
  orderedList,
  blockquote,
  codeBlock,
  divider,
  image,
  table,
}

class EditorialBlock {
  final EditorialBlockKind kind;
  final int headingLevel;
  final List<EditorialInlineSpan> spans;
  final List<List<EditorialInlineSpan>> listItems;
  final String? codeText;
  final String? imageUrl;
  final String? imageCaption;
  final List<List<String>> tableRows;
  final bool tableHasHeader;

  const EditorialBlock._({
    required this.kind,
    this.headingLevel = 2,
    this.spans = const [],
    this.listItems = const [],
    this.codeText,
    this.imageUrl,
    this.imageCaption,
    this.tableRows = const [],
    this.tableHasHeader = false,
  });

  factory EditorialBlock.heading(int level, List<EditorialInlineSpan> spans) =>
      EditorialBlock._(
        kind: EditorialBlockKind.heading,
        headingLevel: level.clamp(1, 4),
        spans: spans,
      );

  factory EditorialBlock.paragraph(List<EditorialInlineSpan> spans) =>
      EditorialBlock._(kind: EditorialBlockKind.paragraph, spans: spans);

  factory EditorialBlock.bulletList(List<List<EditorialInlineSpan>> items) =>
      EditorialBlock._(kind: EditorialBlockKind.bulletList, listItems: items);

  factory EditorialBlock.orderedList(List<List<EditorialInlineSpan>> items) =>
      EditorialBlock._(kind: EditorialBlockKind.orderedList, listItems: items);

  factory EditorialBlock.blockquote(List<EditorialInlineSpan> spans) =>
      EditorialBlock._(kind: EditorialBlockKind.blockquote, spans: spans);

  factory EditorialBlock.codeBlock(String codeText) =>
      EditorialBlock._(kind: EditorialBlockKind.codeBlock, codeText: codeText);

  factory EditorialBlock.divider() =>
      const EditorialBlock._(kind: EditorialBlockKind.divider);

  factory EditorialBlock.image(String url, {String? caption}) =>
      EditorialBlock._(
        kind: EditorialBlockKind.image,
        imageUrl: url,
        imageCaption: caption,
      );

  factory EditorialBlock.table(
    List<List<String>> rows, {
    bool hasHeader = false,
  }) => EditorialBlock._(
    kind: EditorialBlockKind.table,
    tableRows: rows,
    tableHasHeader: hasHeader,
  );
}

class EditorialReference {
  final String id;
  final String title;
  final String author;
  final String publicationDate;
  final String publisher;
  final String sourceType;
  final String? doi;
  final String? url;
  final String? accessDate;
  final String? description;

  const EditorialReference({
    required this.id,
    required this.title,
    this.author = '',
    this.publicationDate = '',
    this.publisher = '',
    this.sourceType = 'web',
    this.doi,
    this.url,
    this.accessDate,
    this.description,
  });

  /// Returns a safe external URL prioritizing DOI link or HTTPS URL.
  String? get resolvedSafeUrl {
    final cleanDoi = doi?.trim() ?? '';
    if (cleanDoi.isNotEmpty) {
      if (isSafeArticleUrl(cleanDoi)) return cleanDoi;
      final stripped = cleanDoi.replaceFirst(RegExp(r'^doi:\s*', caseSensitive: false), '');
      if (stripped.startsWith('10.')) {
        return 'https://doi.org/$stripped';
      }
    }
    final cleanUrl = url?.trim() ?? '';
    if (isSafeArticleUrl(cleanUrl)) return cleanUrl;
    return null;
  }
}

class ParsedEditorialArticle {
  final List<EditorialBlock> blocks;
  final List<EditorialReference> references;
  final String citationStyle;
  final List<String> tags;
  final String? coverImageAlt;
  final List<String> relatedSlugs;
  final int estimatedReadingMinutes;
  final String plainText;

  const ParsedEditorialArticle({
    required this.blocks,
    this.references = const [],
    this.citationStyle = 'apa7',
    this.tags = const [],
    this.coverImageAlt,
    this.relatedSlugs = const [],
    this.estimatedReadingMinutes = 1,
    this.plainText = '',
  });
}

/// Validates that a URL uses an allowed http(s) scheme with a non-empty host.
bool isSafeArticleUrl(String? raw) {
  if (raw == null) return false;
  final trimmed = raw.trim();
  if (trimmed.isEmpty) return false;
  final uri = Uri.tryParse(trimmed);
  if (uri == null) return false;
  final scheme = uri.scheme.toLowerCase();
  return (scheme == 'https' || scheme == 'http') && uri.host.isNotEmpty;
}

/// Parses either a Web CMS Editorial Studio 2.0 JSON v2 document (`{"version":2,...}`),
/// raw HTML, or legacy Markdown into structured Flutter-ready editorial blocks,
/// references, tags, cover alt text, and related article slugs.
class EditorialContentParser {
  EditorialContentParser._();

  static ParsedEditorialArticle parse({
    String? structuredContent,
    String? contentMarkdown,
    int? explicitReadingTimeMinutes,
    List<String> existingTags = const [],
    String? existingCoverAlt,
    List<String> existingRelatedSlugs = const [],
  }) {
    final primaryRaw = (structuredContent ?? '').trim();
    final markdownRaw = (contentMarkdown ?? '').trim();

    // 1. Check for Editorial Studio 2.0 JSON payload in structuredContent or contentMarkdown
    final jsonCandidate = primaryRaw.startsWith('{"version":2')
        ? primaryRaw
        : (markdownRaw.startsWith('{"version":2') ? markdownRaw : null);

    if (jsonCandidate != null) {
      final parsedV2 = _tryParseV2Json(
        jsonCandidate,
        explicitReadingTimeMinutes: explicitReadingTimeMinutes,
        existingTags: existingTags,
        existingCoverAlt: existingCoverAlt,
        existingRelatedSlugs: existingRelatedSlugs,
      );
      if (parsedV2 != null) return parsedV2;
    }

    // 2. Fallback to HTML or Markdown string (prefer non-JSON contentMarkdown, else structuredContent)
    final sourceText = markdownRaw.isNotEmpty && !markdownRaw.startsWith('{"version":2')
        ? markdownRaw
        : (primaryRaw.isNotEmpty && !primaryRaw.startsWith('{"version":2')
              ? primaryRaw
              : '');

    if (sourceText.isEmpty) {
      return ParsedEditorialArticle(
        blocks: const [],
        tags: existingTags,
        coverImageAlt: existingCoverAlt,
        relatedSlugs: existingRelatedSlugs,
        estimatedReadingMinutes: (explicitReadingTimeMinutes != null &&
                explicitReadingTimeMinutes > 0)
            ? explicitReadingTimeMinutes
            : 1,
      );
    }

    if (_looksLikeHtml(sourceText)) {
      final blocks = _parseHtmlBlocks(sourceText);
      final plain = _blocksToPlainText(blocks);
      return ParsedEditorialArticle(
        blocks: blocks,
        tags: existingTags,
        coverImageAlt: existingCoverAlt,
        relatedSlugs: existingRelatedSlugs,
        estimatedReadingMinutes: _resolveReadingMinutes(
          plain,
          explicitReadingTimeMinutes,
        ),
        plainText: plain,
      );
    }

    return _parseLegacyMarkdown(
      sourceText,
      explicitReadingTimeMinutes: explicitReadingTimeMinutes,
      existingTags: existingTags,
      existingCoverAlt: existingCoverAlt,
      existingRelatedSlugs: existingRelatedSlugs,
    );
  }

  static ParsedEditorialArticle? _tryParseV2Json(
    String rawJson, {
    int? explicitReadingTimeMinutes,
    List<String> existingTags = const [],
    String? existingCoverAlt,
    List<String> existingRelatedSlugs = const [],
  }) {
    try {
      final decoded = jsonDecode(rawJson);
      if (decoded is! Map<String, dynamic>) return null;
      if (decoded['version'] != 2) return null;

      final html = (decoded['html'] as String? ?? '').trim();
      final citationStyle =
          (decoded['citationStyle'] as String? ?? 'apa7').trim();

      final refs = <EditorialReference>[];
      final rawRefs = decoded['references'];
      if (rawRefs is List) {
        for (var i = 0; i < rawRefs.length; i++) {
          final item = rawRefs[i];
          if (item is Map<String, dynamic>) {
            final title = (item['title'] as String? ?? '').trim();
            if (title.isEmpty) continue;
            refs.add(
              EditorialReference(
                id: (item['id'] as String? ?? 'ref-${i + 1}').trim(),
                title: title,
                author: (item['author'] as String? ?? '').trim(),
                publicationDate:
                    (item['publicationDate'] as String? ?? '').trim(),
                publisher: (item['publisher'] as String? ?? '').trim(),
                sourceType: (item['sourceType'] as String? ?? 'web').trim(),
                doi: _nullableTrim(item['doi']),
                url: _nullableTrim(item['url']),
                accessDate: _nullableTrim(item['accessDate']),
                description: _nullableTrim(item['description']),
              ),
            );
          }
        }
      }

      final seo = decoded['seo'];
      var tags = List<String>.from(existingTags);
      var coverAlt = existingCoverAlt;
      var relatedSlugs = List<String>.from(existingRelatedSlugs);
      if (seo is Map<String, dynamic>) {
        if (tags.isEmpty && seo['tags'] is List) {
          tags = (seo['tags'] as List)
              .map((e) => e.toString().trim())
              .where((e) => e.isNotEmpty)
              .toList();
        }
        final seoAlt = _nullableTrim(seo['imageAltText'] ?? seo['image_alt_text']);
        if ((coverAlt == null || coverAlt.isEmpty) && seoAlt != null) {
          coverAlt = seoAlt;
        }
        final rawLinks =
            seo['internalLinkingSuggestions'] ??
            seo['internal_linking_suggestions'];
        if (relatedSlugs.isEmpty && rawLinks is List) {
          relatedSlugs = rawLinks
              .map((e) => e.toString().trim())
              .where((e) => e.isNotEmpty)
              .toList();
        }
      }

      final blocks = html.isNotEmpty ? _parseHtmlBlocks(html) : <EditorialBlock>[];
      final plain = _blocksToPlainText(blocks);

      return ParsedEditorialArticle(
        blocks: blocks,
        references: refs,
        citationStyle: citationStyle,
        tags: tags,
        coverImageAlt: coverAlt,
        relatedSlugs: relatedSlugs,
        estimatedReadingMinutes: _resolveReadingMinutes(
          plain,
          explicitReadingTimeMinutes,
        ),
        plainText: plain,
      );
    } catch (_) {
      return null;
    }
  }

  static ParsedEditorialArticle _parseLegacyMarkdown(
    String raw, {
    int? explicitReadingTimeMinutes,
    List<String> existingTags = const [],
    String? existingCoverAlt,
    List<String> existingRelatedSlugs = const [],
  }) {
    final normalized = raw.replaceAll('\r\n', '\n');

    // Strip internal CMS SEO metadata footer (never display to mobile readers)
    final seoSplitRegex = RegExp(
      r'\n---\s*\n###\s*Metadata SEO\s*&\s*Editorial[\s\S]*$',
      caseSensitive: false,
    );
    final seoMatch = seoSplitRegex.firstMatch(normalized);
    final seoSection = seoMatch?.group(0) ?? '';
    final withoutSeo = seoMatch != null
        ? normalized.substring(0, seoMatch.start).trimRight()
        : normalized;

    var tags = List<String>.from(existingTags);
    var coverAlt = existingCoverAlt;
    var relatedSlugs = List<String>.from(existingRelatedSlugs);
    if (seoSection.isNotEmpty) {
      if (tags.isEmpty) {
        final tagVal = _extractLegacySeoField(seoSection, 'Tags');
        if (tagVal.isNotEmpty) {
          tags = tagVal
              .split(',')
              .map((s) => s.trim())
              .where((s) => s.isNotEmpty)
              .toList();
        }
      }
      if (coverAlt == null || coverAlt.isEmpty) {
        final altVal = _extractLegacySeoField(seoSection, 'Image Alt Text');
        if (altVal.isNotEmpty) coverAlt = altVal;
      }
      if (relatedSlugs.isEmpty) {
        final linkVal = _extractLegacySeoField(
          seoSection,
          'Internal Linking Suggestions',
        );
        if (linkVal.isNotEmpty) {
          relatedSlugs = linkVal
              .split(',')
              .map((s) => s.trim())
              .where((s) => s.isNotEmpty)
              .toList();
        }
      }
    }

    // Extract `## Referensi` section into structured EditorialReference objects
    final refSplitRegex = RegExp(
      r'\n##\s*Referensi\s*\n([\s\S]*)$',
      caseSensitive: false,
    );
    final refMatch = refSplitRegex.firstMatch(withoutSeo);
    final refBlock = refMatch?.group(1) ?? '';
    final mainBody = refMatch != null
        ? withoutSeo.substring(0, refMatch.start).trimRight()
        : withoutSeo;

    final references = _parseLegacyReferences(refBlock);
    final blocks = _parseMarkdownBlocks(mainBody);
    final plain = _blocksToPlainText(blocks);

    return ParsedEditorialArticle(
      blocks: blocks,
      references: references,
      citationStyle: 'apa7',
      tags: tags,
      coverImageAlt: coverAlt,
      relatedSlugs: relatedSlugs,
      estimatedReadingMinutes: _resolveReadingMinutes(
        plain,
        explicitReadingTimeMinutes,
      ),
      plainText: plain,
    );
  }

  static String _extractLegacySeoField(String block, String label) {
    final regex = RegExp(
      r'\*\*' + RegExp.escape(label) + r'\*\*:\s*(.+)',
      caseSensitive: false,
    );
    final match = regex.firstMatch(block);
    if (match == null) return '';
    return match.group(1)!.trim().replaceAll(RegExp(r'^`|`$'), '');
  }

  static List<EditorialReference> _parseLegacyReferences(String refBlock) {
    if (refBlock.trim().isEmpty) return const [];
    final lines = refBlock
        .split('\n')
        .map((l) => l.trim())
        .where((l) => RegExp(r'^\d+\.\s+').hasMatch(l))
        .toList();

    final result = <EditorialReference>[];
    for (var i = 0; i < lines.length; i++) {
      final cleaned = lines[i].replaceFirst(RegExp(r'^\d+\.\s+'), '').trim();
      final titleMatch = RegExp(r'\*([^*]+)\*').firstMatch(cleaned);
      final title = titleMatch != null
          ? titleMatch.group(1)!.trim()
          : cleaned.replaceAll(RegExp(r'\*+'), '').trim();
      final beforeTitle = titleMatch != null
          ? cleaned
                .substring(0, titleMatch.start)
                .replaceAll(RegExp(r'\.\s*$'), '')
                .trim()
          : '';
      final afterTitle = titleMatch != null
          ? cleaned
                .substring(titleMatch.end)
                .replaceFirst(RegExp(r'^\.\s*'), '')
                .trim()
          : '';
      final yearMatch = RegExp(r'\b(19|20)\d{2}\b').firstMatch(afterTitle);
      final accessMatch = RegExp(
        r'Diakses\s+([^.]+)',
        caseSensitive: false,
      ).firstMatch(afterTitle);
      final urlMatch = RegExp(r'https?:\/\/\S+').firstMatch(cleaned);
      final doiMatch = RegExp(
        r'10\.\d{4,9}\/[^\s)]+',
        caseSensitive: false,
      ).firstMatch(cleaned);

      final publisher = afterTitle
          .replaceAll(RegExp(r'Diakses\s+[^.]+', caseSensitive: false), '')
          .replaceAll(RegExp(r'https?:\/\/\S+'), '')
          .replaceAll(RegExp(r'\b(19|20)\d{2}\b'), '')
          .replaceAll(RegExp(r'^[.,\s]+|[.,\s]+$'), '');

      final cleanUrl = urlMatch?.group(0)?.replaceAll(RegExp(r'[.,;)\]]+$'), '');

      result.add(
        EditorialReference(
          id: 'legacy-ref-${i + 1}',
          author: beforeTitle,
          title: title,
          publicationDate: yearMatch?.group(0) ?? '',
          publisher: publisher,
          doi: doiMatch?.group(0),
          url: isSafeArticleUrl(cleanUrl) ? cleanUrl : null,
          accessDate: accessMatch?.group(1)?.trim(),
        ),
      );
    }
    return result;
  }

  static bool _looksLikeHtml(String text) {
    return RegExp(
      r'<(p|h[1-4]|ul|ol|li|blockquote|figure|img|table|pre|hr|div|br)\b',
      caseSensitive: false,
    ).hasMatch(text);
  }

  static List<EditorialBlock> _parseMarkdownBlocks(String md) {
    final lines = md.split('\n');
    final blocks = <EditorialBlock>[];
    final bulletBuffer = <List<EditorialInlineSpan>>[];
    final orderedBuffer = <List<EditorialInlineSpan>>[];
    final quoteBuffer = <String>[];
    var inCodeFence = false;
    final codeBuffer = <String>[];

    void flushLists() {
      if (bulletBuffer.isNotEmpty) {
        blocks.add(EditorialBlock.bulletList(List.from(bulletBuffer)));
        bulletBuffer.clear();
      }
      if (orderedBuffer.isNotEmpty) {
        blocks.add(EditorialBlock.orderedList(List.from(orderedBuffer)));
        orderedBuffer.clear();
      }
      if (quoteBuffer.isNotEmpty) {
        blocks.add(
          EditorialBlock.blockquote(_parseInlineMarkdown(quoteBuffer.join(' '))),
        );
        quoteBuffer.clear();
      }
    }

    for (final rawLine in lines) {
      final trimmed = rawLine.trim();

      if (trimmed.startsWith('```')) {
        flushLists();
        if (inCodeFence) {
          blocks.add(EditorialBlock.codeBlock(codeBuffer.join('\n').trimRight()));
          codeBuffer.clear();
          inCodeFence = false;
        } else {
          inCodeFence = true;
        }
        continue;
      }

      if (inCodeFence) {
        codeBuffer.add(rawLine);
        continue;
      }

      if (trimmed.isEmpty) {
        flushLists();
        continue;
      }

      if (RegExp(r'^-{3,}$|^\*{3,}$').hasMatch(trimmed)) {
        flushLists();
        blocks.add(EditorialBlock.divider());
        continue;
      }

      // Markdown image on its own line: ![alt](https://...)
      final imgMatch = RegExp(r'^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$')
          .firstMatch(trimmed);
      if (imgMatch != null) {
        flushLists();
        final alt = imgMatch.group(1)!.trim();
        final url = imgMatch.group(2)!.trim();
        if (isSafeArticleUrl(url)) {
          blocks.add(
            EditorialBlock.image(url, caption: alt.isEmpty ? null : alt),
          );
        }
        continue;
      }

      // Headings H1-H4
      final headingMatch = RegExp(r'^(#{1,4})\s+(.+)$').firstMatch(trimmed);
      if (headingMatch != null) {
        flushLists();
        final level = headingMatch.group(1)!.length;
        final text = headingMatch.group(2)!.trim();
        blocks.add(EditorialBlock.heading(level, _parseInlineMarkdown(text)));
        continue;
      }

      // Blockquote
      if (trimmed.startsWith('> ')) {
        if (bulletBuffer.isNotEmpty || orderedBuffer.isNotEmpty) flushLists();
        quoteBuffer.add(trimmed.substring(2).trim());
        continue;
      } else if (quoteBuffer.isNotEmpty) {
        flushLists();
      }

      // Bullet list
      final bulletMatch = RegExp(r'^[-*•]\s+(.+)$').firstMatch(trimmed);
      if (bulletMatch != null) {
        if (orderedBuffer.isNotEmpty) flushLists();
        bulletBuffer.add(_parseInlineMarkdown(bulletMatch.group(1)!.trim()));
        continue;
      }

      // Ordered list
      final orderedMatch = RegExp(r'^\d+\.\s+(.+)$').firstMatch(trimmed);
      if (orderedMatch != null) {
        if (bulletBuffer.isNotEmpty) flushLists();
        orderedBuffer.add(_parseInlineMarkdown(orderedMatch.group(1)!.trim()));
        continue;
      }

      flushLists();
      blocks.add(EditorialBlock.paragraph(_parseInlineMarkdown(trimmed)));
    }

    if (inCodeFence && codeBuffer.isNotEmpty) {
      blocks.add(EditorialBlock.codeBlock(codeBuffer.join('\n').trimRight()));
    }
    flushLists();
    return blocks;
  }

  static List<EditorialInlineSpan> _parseInlineMarkdown(String text) {
    final spans = <EditorialInlineSpan>[];
    final pattern = RegExp(
      r'\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)'
      r'|\*\*\*([^*]+)\*\*\*'
      r'|\*\*([^*]+)\*\*'
      r'|~~([^~]+)~~'
      r'|`([^`]+)`'
      r'|\*([^*\n]+)\*'
      r'|\[(\d+)\]',
    );

    var cursor = 0;
    for (final match in pattern.allMatches(text)) {
      if (match.start > cursor) {
        spans.add(EditorialInlineSpan(text: text.substring(cursor, match.start)));
      }
      if (match.group(1) != null && match.group(2) != null) {
        final label = match.group(1)!;
        final url = match.group(2)!;
        spans.add(
          isSafeArticleUrl(url)
              ? EditorialInlineSpan(
                  text: label,
                  kind: EditorialSpanKind.link,
                  url: url,
                )
              : EditorialInlineSpan(text: label),
        );
      } else if (match.group(3) != null) {
        spans.add(
          EditorialInlineSpan(
            text: match.group(3)!,
            kind: EditorialSpanKind.boldItalic,
          ),
        );
      } else if (match.group(4) != null) {
        spans.add(
          EditorialInlineSpan(
            text: match.group(4)!,
            kind: EditorialSpanKind.bold,
          ),
        );
      } else if (match.group(5) != null) {
        spans.add(
          EditorialInlineSpan(
            text: match.group(5)!,
            kind: EditorialSpanKind.strikethrough,
          ),
        );
      } else if (match.group(6) != null) {
        spans.add(
          EditorialInlineSpan(
            text: match.group(6)!,
            kind: EditorialSpanKind.code,
          ),
        );
      } else if (match.group(7) != null) {
        spans.add(
          EditorialInlineSpan(
            text: match.group(7)!,
            kind: EditorialSpanKind.italic,
          ),
        );
      } else if (match.group(8) != null) {
        final idx = int.tryParse(match.group(8)!);
        spans.add(
          EditorialInlineSpan(
            text: '[${match.group(8)!}]',
            kind: EditorialSpanKind.citation,
            citationIndex: idx,
          ),
        );
      }
      cursor = match.end;
    }

    if (cursor < text.length) {
      spans.add(EditorialInlineSpan(text: text.substring(cursor)));
    }
    return spans.isEmpty ? [EditorialInlineSpan(text: text)] : spans;
  }

  /// Parses TipTap / sanitized editorial HTML into structured blocks without
  /// ever leaking raw HTML tags to the UI.
  static List<EditorialBlock> _parseHtmlBlocks(String rawHtml) {
    // Strip script/style/iframe blocks defensively
    var html = rawHtml
        .replaceAll(
          RegExp(r'<(script|style|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1>',
              caseSensitive: false),
          '',
        )
        .trim();
    if (html.isEmpty) return const [];

    final blocks = <EditorialBlock>[];
    final blockPattern = RegExp(
      r'<figure\b[^>]*>([\s\S]*?)<\/figure>'
      r'|<table\b[^>]*>([\s\S]*?)<\/table>'
      r'|<pre\b[^>]*>([\s\S]*?)<\/pre>'
      r'|<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>'
      r'|<ul\b[^>]*>([\s\S]*?)<\/ul>'
      r'|<ol\b[^>]*>([\s\S]*?)<\/ol>'
      r'|<h([1-4])\b[^>]*>([\s\S]*?)<\/h\7>'
      r'|<p\b[^>]*>([\s\S]*?)<\/p>'
      r'|<hr\b[^>]*\/?>'
      r'|<img\b([^>]*)\/?>',
      caseSensitive: false,
    );

    var cursor = 0;
    for (final match in blockPattern.allMatches(html)) {
      if (match.start > cursor) {
        final loose = _stripTagsAndDecode(html.substring(cursor, match.start)).trim();
        if (loose.isNotEmpty) {
          blocks.add(EditorialBlock.paragraph([EditorialInlineSpan(text: loose)]));
        }
      }

      if (match.group(1) != null) {
        // <figure>
        final inner = match.group(1)!;
        final imgAttrs = RegExp(r'<img\b([^>]*)\/?>', caseSensitive: false)
            .firstMatch(inner)
            ?.group(1);
        final captionRaw = RegExp(
          r'<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>',
          caseSensitive: false,
        ).firstMatch(inner)?.group(1);
        if (imgAttrs != null) {
          final src = _extractHtmlAttr(imgAttrs, 'src');
          final alt = _extractHtmlAttr(imgAttrs, 'alt');
          final caption = captionRaw != null
              ? _stripTagsAndDecode(captionRaw).trim()
              : (alt ?? '').trim();
          if (isSafeArticleUrl(src)) {
            blocks.add(
              EditorialBlock.image(
                src!.trim(),
                caption: caption.isEmpty ? null : caption,
              ),
            );
          }
        }
      } else if (match.group(2) != null) {
        // <table>
        final tableHtml = match.group(2)!;
        final rows = <List<String>>[];
        var hasHeader = false;
        for (final rowMatch in RegExp(
          r'<tr\b[^>]*>([\s\S]*?)<\/tr>',
          caseSensitive: false,
        ).allMatches(tableHtml)) {
          final rowHtml = rowMatch.group(1)!;
          if (rows.isEmpty &&
              RegExp(r'<th\b', caseSensitive: false).hasMatch(rowHtml)) {
            hasHeader = true;
          }
          final cells = RegExp(
            r'<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>',
            caseSensitive: false,
          )
              .allMatches(rowHtml)
              .map((c) => _stripTagsAndDecode(c.group(1)!).trim())
              .toList();
          if (cells.isNotEmpty) rows.add(cells);
        }
        if (rows.isNotEmpty) {
          blocks.add(EditorialBlock.table(rows, hasHeader: hasHeader));
        }
      } else if (match.group(3) != null) {
        // <pre>
        final code = _stripTagsAndDecode(match.group(3)!).trimRight();
        if (code.isNotEmpty) blocks.add(EditorialBlock.codeBlock(code));
      } else if (match.group(4) != null) {
        // <blockquote>
        final inner = match.group(4)!.replaceAll(
          RegExp(r'<\/p>\s*<p[^>]*>', caseSensitive: false),
          '\n',
        );
        final spans = _parseHtmlInline(inner);
        if (_hasVisibleText(spans)) {
          blocks.add(EditorialBlock.blockquote(spans));
        }
      } else if (match.group(5) != null) {
        // <ul>
        final items = _extractListItems(match.group(5)!);
        if (items.isNotEmpty) blocks.add(EditorialBlock.bulletList(items));
      } else if (match.group(6) != null) {
        // <ol>
        final items = _extractListItems(match.group(6)!);
        if (items.isNotEmpty) blocks.add(EditorialBlock.orderedList(items));
      } else if (match.group(7) != null && match.group(8) != null) {
        // <h1-4>
        final level = int.tryParse(match.group(7)!) ?? 2;
        final spans = _parseHtmlInline(match.group(8)!);
        if (_hasVisibleText(spans)) {
          blocks.add(EditorialBlock.heading(level, spans));
        }
      } else if (match.group(9) != null) {
        // <p> — check if it wraps an <img> (TipTap sometimes outputs <p><img ...></p>)
        final inner = match.group(9)!;
        final imgMatch = RegExp(r'<img\b([^>]*)\/?>', caseSensitive: false)
            .firstMatch(inner);
        if (imgMatch != null) {
          final src = _extractHtmlAttr(imgMatch.group(1)!, 'src');
          final alt =
              _extractHtmlAttr(imgMatch.group(1)!, 'alt') ??
              _extractHtmlAttr(imgMatch.group(1)!, 'title');
          if (isSafeArticleUrl(src)) {
            blocks.add(
              EditorialBlock.image(
                src!.trim(),
                caption: (alt ?? '').trim().isEmpty ? null : alt!.trim(),
              ),
            );
          }
          final remainingHtml = inner.replaceAll(
            RegExp(r'<img\b[^>]*\/?>', caseSensitive: false),
            '',
          );
          final remSpans = _parseHtmlInline(remainingHtml);
          if (_hasVisibleText(remSpans)) {
            blocks.add(EditorialBlock.paragraph(remSpans));
          }
        } else {
          final spans = _parseHtmlInline(inner);
          if (_hasVisibleText(spans)) {
            blocks.add(EditorialBlock.paragraph(spans));
          }
        }
      } else if (match.group(10) != null) {
        // Standalone <img>
        final attrs = match.group(10)!;
        final src = _extractHtmlAttr(attrs, 'src');
        final alt =
            _extractHtmlAttr(attrs, 'alt') ?? _extractHtmlAttr(attrs, 'title');
        if (isSafeArticleUrl(src)) {
          blocks.add(
            EditorialBlock.image(
              src!.trim(),
              caption: (alt ?? '').trim().isEmpty ? null : alt!.trim(),
            ),
          );
        }
      } else {
        // <hr>
        blocks.add(EditorialBlock.divider());
      }

      cursor = match.end;
    }

    if (cursor < html.length) {
      final tail = _stripTagsAndDecode(html.substring(cursor)).trim();
      if (tail.isNotEmpty) {
        blocks.add(EditorialBlock.paragraph([EditorialInlineSpan(text: tail)]));
      }
    }

    return blocks;
  }

  static List<List<EditorialInlineSpan>> _extractListItems(String listInnerHtml) {
    final items = <List<EditorialInlineSpan>>[];
    for (final li in RegExp(
      r'<li\b[^>]*>([\s\S]*?)<\/li>',
      caseSensitive: false,
    ).allMatches(listInnerHtml)) {
      final spans = _parseHtmlInline(li.group(1)!);
      if (_hasVisibleText(spans)) items.add(spans);
    }
    return items;
  }

  static List<EditorialInlineSpan> _parseHtmlInline(String htmlFragment) {
    final normalized = htmlFragment
        .replaceAll(RegExp(r'<br\s*\/?>', caseSensitive: false), '\n')
        .replaceAll(RegExp(r'<\/?p\b[^>]*>', caseSensitive: false), '');

    final spans = <EditorialInlineSpan>[];
    final tokenRegex = RegExp(
      r'<(strong|b|em|i|u|s|del|code|mark|a)\b([^>]*)>([\s\S]*?)<\/\1>',
      caseSensitive: false,
    );

    var cursor = 0;
    for (final match in tokenRegex.allMatches(normalized)) {
      if (match.start > cursor) {
        final rawText = _stripTagsAndDecode(normalized.substring(cursor, match.start));
        if (rawText.isNotEmpty) {
          spans.addAll(_parseInlineCitationsInPlainText(rawText));
        }
      }

      final tag = match.group(1)!.toLowerCase();
      final attrs = match.group(2) ?? '';
      final innerRaw = match.group(3) ?? '';
      final innerText = _stripTagsAndDecode(innerRaw);

      if (innerText.isNotEmpty) {
        switch (tag) {
          case 'strong':
          case 'b':
            final hasItalic = RegExp(r'<(em|i)\b', caseSensitive: false)
                .hasMatch(innerRaw);
            spans.add(
              EditorialInlineSpan(
                text: innerText,
                kind: hasItalic
                    ? EditorialSpanKind.boldItalic
                    : EditorialSpanKind.bold,
              ),
            );
            break;
          case 'em':
          case 'i':
            final hasBold = RegExp(r'<(strong|b)\b', caseSensitive: false)
                .hasMatch(innerRaw);
            spans.add(
              EditorialInlineSpan(
                text: innerText,
                kind: hasBold
                    ? EditorialSpanKind.boldItalic
                    : EditorialSpanKind.italic,
              ),
            );
            break;
          case 'u':
            spans.add(
              EditorialInlineSpan(
                text: innerText,
                kind: EditorialSpanKind.underline,
              ),
            );
            break;
          case 's':
          case 'del':
            spans.add(
              EditorialInlineSpan(
                text: innerText,
                kind: EditorialSpanKind.strikethrough,
              ),
            );
            break;
          case 'code':
            spans.add(
              EditorialInlineSpan(
                text: innerText,
                kind: EditorialSpanKind.code,
              ),
            );
            break;
          case 'mark':
            spans.add(
              EditorialInlineSpan(
                text: innerText,
                kind: EditorialSpanKind.highlight,
              ),
            );
            break;
          case 'a':
            final citationAttr = _extractHtmlAttr(attrs, 'data-citation-index');
            final href = _extractHtmlAttr(attrs, 'href');
            final citationNum =
                int.tryParse(citationAttr ?? '') ??
                (href != null && href.startsWith('#ref-')
                    ? int.tryParse(href.substring(5))
                    : null);
            if (citationNum != null) {
              spans.add(
                EditorialInlineSpan(
                  text: innerText,
                  kind: EditorialSpanKind.citation,
                  citationIndex: citationNum,
                ),
              );
            } else if (isSafeArticleUrl(href)) {
              spans.add(
                EditorialInlineSpan(
                  text: innerText,
                  kind: EditorialSpanKind.link,
                  url: href!.trim(),
                ),
              );
            } else {
              spans.add(EditorialInlineSpan(text: innerText));
            }
            break;
        }
      }
      cursor = match.end;
    }

    if (cursor < normalized.length) {
      final tail = _stripTagsAndDecode(normalized.substring(cursor));
      if (tail.isNotEmpty) {
        spans.addAll(_parseInlineCitationsInPlainText(tail));
      }
    }

    return spans;
  }

  static List<EditorialInlineSpan> _parseInlineCitationsInPlainText(String text) {
    final matches = RegExp(r'\[(\d+)\]').allMatches(text);
    if (matches.isEmpty) return [EditorialInlineSpan(text: text)];

    final out = <EditorialInlineSpan>[];
    var cursor = 0;
    for (final m in matches) {
      if (m.start > cursor) {
        out.add(EditorialInlineSpan(text: text.substring(cursor, m.start)));
      }
      out.add(
        EditorialInlineSpan(
          text: '[${m.group(1)!}]',
          kind: EditorialSpanKind.citation,
          citationIndex: int.tryParse(m.group(1)!),
        ),
      );
      cursor = m.end;
    }
    if (cursor < text.length) {
      out.add(EditorialInlineSpan(text: text.substring(cursor)));
    }
    return out;
  }

  static String? _extractHtmlAttr(String attrs, String name) {
    final regex = RegExp(
      name + r'\s*=\s*(?:"([^"]*)"|' + "'" + r"([^']*)'|([^\s>]+))",
      caseSensitive: false,
    );
    final m = regex.firstMatch(attrs);
    if (m == null) return null;
    final raw = m.group(1) ?? m.group(2) ?? m.group(3);
    return raw == null ? null : _decodeHtmlEntities(raw);
  }

  static String _stripTagsAndDecode(String raw) {
    final withoutTags = raw.replaceAll(RegExp(r'<[^>]+>'), '');
    return _decodeHtmlEntities(withoutTags);
  }

  static String _decodeHtmlEntities(String input) {
    var out = input
        .replaceAll('&nbsp;', ' ')
        .replaceAll('&amp;', '&')
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&quot;', '"')
        .replaceAll('&#39;', "'")
        .replaceAll('&apos;', "'")
        .replaceAll('&mdash;', '—')
        .replaceAll('&ndash;', '–')
        .replaceAll('&hellip;', '…')
        .replaceAll('&ldquo;', '“')
        .replaceAll('&rdquo;', '”')
        .replaceAll('&lsquo;', '‘')
        .replaceAll('&rsquo;', '’');

    out = out.replaceAllMapped(RegExp(r'&#(\d+);'), (m) {
      final code = int.tryParse(m.group(1)!);
      if (code == null || code <= 0 || code > 0x10FFFF) return m.group(0)!;
      return String.fromCharCode(code);
    });
    return out;
  }

  static bool _hasVisibleText(List<EditorialInlineSpan> spans) {
    return spans.any((s) => s.text.trim().isNotEmpty);
  }

  static String _blocksToPlainText(List<EditorialBlock> blocks) {
    final buf = StringBuffer();
    for (final b in blocks) {
      switch (b.kind) {
        case EditorialBlockKind.heading:
        case EditorialBlockKind.paragraph:
        case EditorialBlockKind.blockquote:
          for (final s in b.spans) {
            buf.write(s.text);
          }
          buf.write(' ');
          break;
        case EditorialBlockKind.bulletList:
        case EditorialBlockKind.orderedList:
          for (final item in b.listItems) {
            for (final s in item) {
              buf.write(s.text);
            }
            buf.write(' ');
          }
          break;
        case EditorialBlockKind.codeBlock:
          buf.write('${b.codeText ?? ''} ');
          break;
        case EditorialBlockKind.table:
          for (final r in b.tableRows) {
            buf.write('${r.join(' ')} ');
          }
          break;
        case EditorialBlockKind.divider:
        case EditorialBlockKind.image:
          break;
      }
    }
    return buf.toString().trim();
  }

  static int _resolveReadingMinutes(String plainText, int? explicitMinutes) {
    if (explicitMinutes != null && explicitMinutes > 0) {
      return explicitMinutes;
    }
    if (plainText.isEmpty) return 1;
    final wordCount = plainText
        .split(RegExp(r'\s+'))
        .where((w) => w.isNotEmpty)
        .length;
    if (wordCount == 0) return 1;
    final mins = (wordCount / 200).ceil();
    return mins < 1 ? 1 : mins;
  }

  static String? _nullableTrim(dynamic raw) {
    if (raw == null) return null;
    final s = raw.toString().trim();
    return s.isEmpty ? null : s;
  }
}
