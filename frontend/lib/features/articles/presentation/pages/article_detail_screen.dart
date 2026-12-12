import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import 'package:oopsieeats/core/app_icons.dart';
import 'package:oopsieeats/core/neo_tokens.dart';
import 'package:oopsieeats/core/routes.dart';
import 'package:oopsieeats/features/articles/domain/entities/article_entities.dart';
import 'package:oopsieeats/features/articles/domain/services/editorial_content_parser.dart';
import 'package:oopsieeats/features/articles/presentation/providers/article_provider.dart';
import 'package:oopsieeats/features/articles/presentation/widgets/editorial_article_body.dart';
import 'package:oopsieeats/shared/neo/neo.dart';

/// Editorial Neo-Brutalism Article Reader for OopsieEats Mobile Users.
/// Supports full CMS Editorial Studio 2.0 parity: rich HTML/Markdown formatting,
/// inline images & captions, tables, safe links, structured scientific references,
/// reading progress indicator, adjustable text size, tags, and related articles.
class ArticleDetailScreen extends StatefulWidget {
  final ArticleItem article;

  const ArticleDetailScreen({super.key, required this.article});

  @override
  State<ArticleDetailScreen> createState() => _ArticleDetailScreenState();
}

class _ArticleDetailScreenState extends State<ArticleDetailScreen> {
  static const List<double> _fontSizeSteps = [15, 17, 18];
  static const List<String> _fontSizeLabels = ['Normal', 'Sedang', 'Besar'];

  final ScrollController _scrollController = ScrollController();
  final GlobalKey _referencesSectionKey = GlobalKey();

  late ParsedEditorialArticle _parsed;
  int _fontStepIndex = 0;
  double _readProgress = 0.0;
  int? _highlightedRefIndex;
  List<ArticleItem> _relatedArticles = const [];

  @override
  void initState() {
    super.initState();
    _parsed = widget.article.parseEditorial();
    _scrollController.addListener(_onScroll);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _loadRelatedArticles();
    });
  }

  @override
  void didUpdateWidget(covariant ArticleDetailScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.article.id != widget.article.id ||
        oldWidget.article.slug != widget.article.slug ||
        oldWidget.article.contentMarkdown != widget.article.contentMarkdown ||
        oldWidget.article.structuredContent != widget.article.structuredContent) {
      _parsed = widget.article.parseEditorial();
      _highlightedRefIndex = null;
      _readProgress = 0.0;
      _loadRelatedArticles();
    }
  }

  @override
  void dispose() {
    _scrollController.removeListener(_onScroll);
    _scrollController.dispose();
    super.dispose();
  }

  void _onScroll() {
    if (!_scrollController.hasClients) return;
    final max = _scrollController.position.maxScrollExtent;
    final next = max <= 0
        ? 0.0
        : (_scrollController.offset / max).clamp(0.0, 1.0);
    if ((next - _readProgress).abs() >= 0.01) {
      setState(() => _readProgress = next);
    }
  }

  Future<void> _loadRelatedArticles() async {
    if (!widget.article.isPublished) return;
    ArticleProvider? provider;
    try {
      provider = Provider.of<ArticleProvider>(context, listen: false);
    } catch (_) {
      provider = null;
    }
    if (provider == null) return;

    try {
      final related = await provider.loadRelatedArticles(
        widget.article,
        limit: 3,
      );
      final cleanRelated = related
          .where(
            (a) =>
                a.isPublished &&
                a.id != widget.article.id &&
                a.slug != widget.article.slug,
          )
          .toList();
      if (mounted) {
        setState(() => _relatedArticles = cleanRelated);
      }
    } catch (_) {
      // Non-critical: keep reader clean if related fetch fails
    }
  }

  void _cycleFontSize() {
    setState(() {
      _fontStepIndex = (_fontStepIndex + 1) % _fontSizeSteps.length;
    });
  }

  void _jumpToReference(int citationNumber) {
    setState(() => _highlightedRefIndex = citationNumber);
    final refContext = _referencesSectionKey.currentContext;
    if (refContext != null) {
      Scrollable.ensureVisible(
        refContext,
        duration: NeoMotion.getDuration(context, NeoMotion.durationMedium),
        curve: NeoMotion.curveDecelerate,
        alignment: 0.1,
      );
    }
  }

  String _formatPublishedDate(String? rawDate) {
    if (rawDate == null || rawDate.trim().isEmpty) return '';
    try {
      final parsed = DateTime.parse(rawDate.trim());
      return DateFormat('d MMMM yyyy', 'id_ID').format(parsed);
    } catch (_) {
      return rawDate.split('T').first;
    }
  }

  @override
  Widget build(BuildContext context) {
    final article = widget.article;

    if (!article.isPublished) {
      return Scaffold(
        backgroundColor: NeoTokens.warmBackground,
        appBar: AppBar(
          leading: NeoBackButton.leading(context),
          title: const Text('Artikel Nutrisi'),
          bottom: PreferredSize(
            preferredSize: const Size.fromHeight(1.5),
            child: Container(color: NeoTokens.ink, height: 1.5),
          ),
        ),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(NeoTokens.space24),
            child: NeoCard(
              backgroundColor: NeoTokens.paper,
              padding: const EdgeInsets.all(NeoTokens.space24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(
                    AppIcons.article,
                    size: AppIcons.sizeFeature,
                    color: NeoTokens.inkSecondary,
                  ),
                  const SizedBox(height: NeoTokens.space12),
                  const Text(
                    'Artikel Tidak Tersedia',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w900,
                      color: NeoTokens.ink,
                    ),
                  ),
                  const SizedBox(height: NeoTokens.space6),
                  const Text(
                    'Artikel ini belum dipublikasikan atau sedang tidak tersedia untuk umum.',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 13,
                      color: NeoTokens.inkSecondary,
                      height: 1.45,
                    ),
                  ),
                  const SizedBox(height: NeoTokens.space16),
                  NeoButton(
                    text: 'Kembali',
                    variant: NeoButtonVariant.primary,
                    onPressed: () => Navigator.of(context).maybePop(),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    }

    final formattedDate = _formatPublishedDate(
      article.publishedAt ?? article.createdAt,
    );
    final readingMinutes = article.estimatedReadingMinutes;
    final cleanCoverUrl = article.coverImageUrl?.trim() ?? '';
    final hasValidCover = isSafeArticleUrl(cleanCoverUrl);
    final coverCaption = article.coverImageAlt ?? _parsed.coverImageAlt;
    final tags = article.tags.isNotEmpty ? article.tags : _parsed.tags;
    final bodyFontSize = _fontSizeSteps[_fontStepIndex];
    final fontLabel = _fontSizeLabels[_fontStepIndex];

    return Scaffold(
      backgroundColor: NeoTokens.warmBackground,
      appBar: AppBar(
        leading: NeoBackButton.leading(context),
        title: const Text('Artikel Nutrisi'),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: NeoTokens.space12),
            child: Semantics(
              button: true,
              label: 'Ubah ukuran teks bacaan, saat ini $fontLabel',
              child: InkWell(
                key: const Key('article-font-size-toggle'),
                onTap: _cycleFontSize,
                borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: _fontStepIndex > 0
                        ? NeoTokens.lime
                        : NeoTokens.paper,
                    borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
                    border: Border.all(
                      color: NeoTokens.ink,
                      width: NeoTokens.borderWidthThin,
                    ),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(
                        AppIcons.formatSize,
                        size: AppIcons.sizeMedium,
                        color: NeoTokens.ink,
                      ),
                      const SizedBox(width: 4),
                      Text(
                        fontLabel,
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                          color: NeoTokens.ink,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(4.5),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(color: NeoTokens.ink, height: 1.5),
              SizedBox(
                height: 3,
                child: LinearProgressIndicator(
                  value: _readProgress,
                  backgroundColor: NeoTokens.recess,
                  valueColor: const AlwaysStoppedAnimation(NeoTokens.lime),
                ),
              ),
            ],
          ),
        ),
      ),
      body: SingleChildScrollView(
        controller: _scrollController,
        physics: const BouncingScrollPhysics(
          parent: AlwaysScrollableScrollPhysics(),
        ),
        padding: const EdgeInsets.symmetric(
          horizontal: NeoTokens.space16,
          vertical: NeoTokens.space16,
        ),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 680),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // 1. Editorial Header Metadata
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    NeoBadge(
                      label:
                          (article.categoryName != null &&
                              article.categoryName!.trim().isNotEmpty)
                          ? article.categoryName!.trim().toUpperCase()
                          : 'NUTRISI',
                      color: NeoBadgeColor.mint,
                      fontSize: 11,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 3,
                      ),
                    ),
                    if (readingMinutes != null)
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(
                            AppIcons.accessTime,
                            size: AppIcons.sizeSmall,
                            color: NeoTokens.inkSecondary,
                          ),
                          const SizedBox(width: 4),
                          Text(
                            '$readingMinutes menit baca',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: NeoTokens.inkSecondary,
                            ),
                          ),
                        ],
                      ),
                    if (formattedDate.isNotEmpty)
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(
                            AppIcons.calendarToday,
                            size: AppIcons.sizeMicro,
                            color: NeoTokens.inkSecondary,
                          ),
                          const SizedBox(width: 4),
                          Text(
                            formattedDate,
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: NeoTokens.inkSecondary,
                            ),
                          ),
                        ],
                      ),
                  ],
                ),
                const SizedBox(height: NeoTokens.space12),

                // 2. Strong Editorial Display Headline
                Text(
                  article.title,
                  style: const TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.w900,
                    color: NeoTokens.ink,
                    letterSpacing: -0.5,
                    height: 1.24,
                  ),
                ),

                // 3. Author Attribution (only when available)
                if (article.authorName != null &&
                    article.authorName!.trim().isNotEmpty) ...[
                  const SizedBox(height: NeoTokens.space10),
                  Row(
                    children: [
                      const Icon(
                        AppIcons.personPin,
                        size: AppIcons.sizeMedium,
                        color: NeoTokens.inkSecondary,
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          'Ditulis oleh ${article.authorName!.trim()}',
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: NeoTokens.inkSecondary,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
                const SizedBox(height: NeoTokens.space16),

                // 4. Proportional 16:9 Cover Image + Optional CMS Caption
                if (hasValidCover) ...[
                  _buildCoverSection(cleanCoverUrl, coverCaption),
                  const SizedBox(height: NeoTokens.space16),
                ],

                // 5. Main Editorial Reading Surface
                NeoCard(
                  backgroundColor: NeoTokens.paper,
                  padding: const EdgeInsets.fromLTRB(
                    NeoTokens.space20,
                    NeoTokens.space20,
                    NeoTokens.space20,
                    NeoTokens.space20,
                  ),
                  borderWidth: NeoTokens.borderWidth,
                  shadowOffset: NeoTokens.shadowOffsetMedium,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      // Standfirst / Excerpt Callout (adaptive height)
                      if (article.excerpt != null &&
                          article.excerpt!.trim().isNotEmpty) ...[
                        Container(
                          padding: const EdgeInsets.all(NeoTokens.space14),
                          decoration: BoxDecoration(
                            color: NeoTokens.recess,
                            borderRadius: BorderRadius.circular(
                              NeoTokens.radiusSmall,
                            ),
                            border: Border.all(
                              color: NeoTokens.ink,
                              width: NeoTokens.borderWidthThin,
                            ),
                          ),
                          child: IntrinsicHeight(
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Container(
                                  width: 4,
                                  decoration: BoxDecoration(
                                    color: NeoTokens.lime,
                                    borderRadius: BorderRadius.circular(2),
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Text(
                                    article.excerpt!.trim(),
                                    style: const TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w700,
                                      color: NeoTokens.ink,
                                      height: 1.5,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: NeoTokens.space20),
                      ],

                      // Rich Formatted Article Body (TipTap v2 HTML / Markdown)
                      EditorialArticleBody(
                        blocks: _parsed.blocks,
                        bodyFontSize: bodyFontSize,
                        onCitationTap: _parsed.references.isNotEmpty
                            ? _jumpToReference
                            : null,
                      ),

                      // Topic Tags from CMS (when available)
                      if (tags.isNotEmpty) ...[
                        const SizedBox(height: NeoTokens.space12),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: tags.take(8).map((tag) {
                            return Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 9,
                                vertical: 4,
                              ),
                              decoration: BoxDecoration(
                                color: NeoTokens.canvas,
                                borderRadius: BorderRadius.circular(
                                  NeoTokens.radiusSmall,
                                ),
                                border: Border.all(
                                  color: NeoTokens.ink.withValues(alpha: 0.45),
                                  width: 1.2,
                                ),
                              ),
                              child: Text(
                                '#$tag',
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w700,
                                  color: NeoTokens.inkSecondary,
                                ),
                              ),
                            );
                          }).toList(),
                        ),
                      ],

                      const SizedBox(height: NeoTokens.space20),

                      // Editorial Health Disclaimer
                      Container(
                        padding: const EdgeInsets.all(NeoTokens.space12),
                        decoration: BoxDecoration(
                          color: NeoTokens.warmBackground,
                          borderRadius: BorderRadius.circular(
                            NeoTokens.radiusSmall,
                          ),
                          border: Border.all(
                            color: NeoTokens.ink,
                            width: NeoTokens.borderWidthThin,
                          ),
                        ),
                        child: const Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Icon(
                              AppIcons.factCheck,
                              size: AppIcons.sizeMedium,
                              color: NeoTokens.inkSecondary,
                            ),
                            SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                'Informasi edukasi ini disajikan untuk panduan nutrisi harian dan tidak menggantikan rekomendasi klinis dari tenaga medis profesional.',
                                style: TextStyle(
                                  fontSize: 12,
                                  color: NeoTokens.inkSecondary,
                                  height: 1.4,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),

                // 6. Structured Scientific References (CMS Editorial Studio 2.0 & Legacy)
                if (_parsed.references.isNotEmpty) ...[
                  const SizedBox(height: NeoTokens.space16),
                  _buildReferencesSection(),
                ],

                // 7. Related Articles (CMS internalLinkingSuggestions + Same Category)
                if (_relatedArticles.isNotEmpty) ...[
                  const SizedBox(height: NeoTokens.space24),
                  _buildRelatedArticlesSection(),
                ],

                const SizedBox(height: NeoTokens.space32),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildCoverSection(String url, String? caption) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        LayoutBuilder(
          builder: (context, constraints) {
            final targetHeight = (constraints.maxWidth * 9 / 16).clamp(160.0, 240.0);
            return Container(
              height: targetHeight,
              width: double.infinity,
              decoration: BoxDecoration(
                color: NeoTokens.recess,
                borderRadius: BorderRadius.circular(NeoTokens.radiusMedium),
                border: Border.all(
                  color: NeoTokens.ink,
                  width: NeoTokens.borderWidth,
                ),
                boxShadow: NeoTokens.neoBoxShadow(),
              ),
              clipBehavior: Clip.antiAlias,
              child: Image.network(
                url,
                height: targetHeight,
                width: double.infinity,
                fit: BoxFit.cover,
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
                          'Gambar sampul tidak dapat dimuat',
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
              ),
            );
          },
        ),
        if (caption != null && caption.trim().isNotEmpty) ...[
          const SizedBox(height: NeoTokens.space6),
          Text(
            caption.trim(),
            style: const TextStyle(
              fontSize: 12,
              fontStyle: FontStyle.italic,
              color: NeoTokens.inkSecondary,
              height: 1.4,
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildReferencesSection() {
    final styleLabel = switch (_parsed.citationStyle) {
      'vancouver' => 'Vancouver',
      'numbered' => 'Numbered',
      _ => 'APA 7th',
    };

    return NeoCard(
      key: _referencesSectionKey,
      backgroundColor: NeoTokens.paper,
      padding: const EdgeInsets.all(NeoTokens.space16),
      borderWidth: NeoTokens.borderWidthThin,
      shadowOffset: NeoTokens.shadowOffsetSmall,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(
                AppIcons.libraryBooks,
                size: AppIcons.sizeLarge,
                color: NeoTokens.ink,
              ),
              const SizedBox(width: 8),
              const Expanded(
                child: Text(
                  'Referensi & Sumber Ilmiah',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w900,
                    color: NeoTokens.ink,
                    letterSpacing: -0.2,
                  ),
                ),
              ),
              NeoBadge(
                label: styleLabel,
                color: NeoBadgeColor.white,
                fontSize: 10,
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
              ),
            ],
          ),
          const SizedBox(height: NeoTokens.space12),
          for (var i = 0; i < _parsed.references.length; i++) ...[
            _buildReferenceItem(_parsed.references[i], i + 1),
            if (i < _parsed.references.length - 1)
              Divider(
                height: 16,
                thickness: 1,
                color: NeoTokens.ink.withValues(alpha: 0.12),
              ),
          ],
        ],
      ),
    );
  }

  Widget _buildReferenceItem(EditorialReference ref, int number) {
    final isHighlighted = _highlightedRefIndex == number;
    final safeLink = ref.resolvedSafeUrl;
    final metaParts = <String>[
      if (ref.author.isNotEmpty) ref.author,
      if (ref.publicationDate.isNotEmpty) '(${ref.publicationDate})',
      if (ref.publisher.isNotEmpty) ref.publisher,
    ];

    return AnimatedContainer(
      duration: NeoMotion.getDuration(context, NeoMotion.durationShort),
      padding: EdgeInsets.all(isHighlighted ? NeoTokens.space8 : 2),
      decoration: BoxDecoration(
        color: isHighlighted
            ? NeoTokens.lime.withValues(alpha: 0.3)
            : Colors.transparent,
        borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 26,
            child: Text(
              '[$number]',
              style: const TextStyle(
                fontFamily: 'monospace',
                fontSize: 12,
                fontWeight: FontWeight.w900,
                color: NeoTokens.ink,
              ),
            ),
          ),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  ref.title,
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                    fontStyle: FontStyle.italic,
                    color: NeoTokens.ink,
                    height: 1.4,
                  ),
                ),
                if (metaParts.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(
                    metaParts.join(' — '),
                    style: const TextStyle(
                      fontSize: 12,
                      color: NeoTokens.inkSecondary,
                      height: 1.35,
                    ),
                  ),
                ],
                if (ref.description != null && ref.description!.isNotEmpty) ...[
                  const SizedBox(height: 3),
                  Text(
                    ref.description!,
                    style: const TextStyle(
                      fontSize: 12,
                      color: NeoTokens.inkMuted,
                      height: 1.35,
                    ),
                  ),
                ],
                if (safeLink != null) ...[
                  const SizedBox(height: 6),
                  GestureDetector(
                    onTap: () => showSafeArticleLinkSheet(context, safeLink),
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: NeoTokens.canvas,
                        borderRadius: BorderRadius.circular(4),
                        border: Border.all(
                          color: NeoTokens.cobalt,
                          width: 1.2,
                        ),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(
                            AppIcons.openInNew,
                            size: AppIcons.sizeMicro,
                            color: NeoTokens.cobalt,
                          ),
                          const SizedBox(width: 4),
                          Flexible(
                            child: Text(
                              ref.doi != null && ref.doi!.isNotEmpty
                                  ? 'DOI: ${ref.doi}'
                                  : 'Lihat Tautan Sumber',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                                color: NeoTokens.cobalt,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildRelatedArticlesSection() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: NeoTokens.hud,
                borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
              ),
              child: const Text(
                'ARTIKEL TERKAIT',
                style: TextStyle(
                  fontFamily: 'monospace',
                  fontSize: 10,
                  fontWeight: FontWeight.w900,
                  color: NeoTokens.paper,
                  letterSpacing: 0.6,
                ),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(child: Container(height: 1.5, color: NeoTokens.ink)),
          ],
        ),
        const SizedBox(height: NeoTokens.space12),
        for (final related in _relatedArticles)
          _buildRelatedCard(related),
      ],
    );
  }

  Widget _buildRelatedCard(ArticleItem related) {
    final cleanUrl = related.coverImageUrl?.trim() ?? '';
    final hasCover = isSafeArticleUrl(cleanUrl);
    final mins = related.estimatedReadingMinutes;

    return NeoCard(
      margin: const EdgeInsets.only(bottom: NeoTokens.space10),
      padding: const EdgeInsets.all(NeoTokens.space12),
      borderWidth: NeoTokens.borderWidthThin,
      shadowOffset: NeoTokens.shadowOffsetSmall,
      onTap: () {
        Navigator.pushNamed(
          context,
          AppRoutes.articleDetail,
          arguments: related,
        );
      },
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Container(
            width: 68,
            height: 68,
            decoration: BoxDecoration(
              color: NeoTokens.recess,
              borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
              border: Border.all(
                color: NeoTokens.ink,
                width: NeoTokens.borderWidthThin,
              ),
            ),
            clipBehavior: Clip.antiAlias,
            child: hasCover
                ? Image.network(
                    cleanUrl,
                    width: 68,
                    height: 68,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => const Center(
                      child: Icon(
                        AppIcons.menuBook,
                        size: AppIcons.sizeHeader,
                        color: NeoTokens.ink,
                      ),
                    ),
                  )
                : const Center(
                    child: Icon(
                      AppIcons.menuBook,
                      size: AppIcons.sizeHeader,
                      color: NeoTokens.ink,
                    ),
                  ),
          ),
          const SizedBox(width: NeoTokens.space12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (related.categoryName != null &&
                    related.categoryName!.trim().isNotEmpty) ...[
                  NeoBadge(
                    label: related.categoryName!.trim(),
                    color: NeoBadgeColor.mint,
                    fontSize: 10,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 6,
                      vertical: 2,
                    ),
                  ),
                  const SizedBox(height: 4),
                ],
                Text(
                  related.title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                    color: NeoTokens.ink,
                    height: 1.25,
                  ),
                ),
                if (mins != null) ...[
                  const SizedBox(height: 4),
                  Text(
                    '$mins menit baca',
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: NeoTokens.inkSecondary,
                    ),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(width: 8),
          const Icon(
            AppIcons.arrowForwardIos,
            size: AppIcons.sizeSmall,
            color: NeoTokens.inkSecondary,
          ),
        ],
      ),
    );
  }
}
