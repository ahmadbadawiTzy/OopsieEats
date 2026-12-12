import 'package:flutter/material.dart';
import 'package:oopsieeats/core/app_icons.dart';
import 'package:oopsieeats/core/neo_tokens.dart';
import 'package:oopsieeats/features/articles/domain/entities/article_entities.dart';
import 'package:oopsieeats/shared/neo/neo_badge.dart';
import 'package:oopsieeats/shared/neo/neo_card.dart';

/// Customer-First Nutrition Tips & Articles Preview Section for OopsieEats.
class LatestArticlesSection extends StatelessWidget {
  final List<ArticleItem> articles;
  final ValueChanged<ArticleItem> onArticleTapped;
  final VoidCallback onViewAllArticles;

  const LatestArticlesSection({
    super.key,
    required this.articles,
    required this.onArticleTapped,
    required this.onViewAllArticles,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Section Header
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Expanded(
              child: Row(
                children: [
                  Icon(
                    AppIcons.menuBook,
                    color: NeoTokens.ink,
                    size: AppIcons.sizeLarge,
                  ),
                  SizedBox(width: 6),
                  Flexible(
                    child: Text(
                      'Tips Nutrisi',
                      style: TextStyle(
                        fontFamily: 'monospace',
                        fontWeight: FontWeight.w900,
                        fontSize: 14,
                        color: NeoTokens.ink,
                        letterSpacing: -0.3,
                      ),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            GestureDetector(
              onTap: onViewAllArticles,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: NeoTokens.lime,
                  borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
                  border: Border.all(
                    color: NeoTokens.ink,
                    width: NeoTokens.borderWidthThin,
                  ),
                  boxShadow: const [
                    BoxShadow(
                      color: NeoTokens.ink,
                      offset: Offset(1.5, 1.5),
                      blurRadius: NeoTokens.shadowBlurRadius,
                    ),
                  ],
                ),
                child: const Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      'LIHAT SEMUA',
                      style: TextStyle(
                        fontFamily: 'monospace',
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                        color: NeoTokens.ink,
                      ),
                    ),
                    SizedBox(width: 4),
                    Icon(
                      AppIcons.arrowForward,
                      size: AppIcons.sizeMicro,
                      color: NeoTokens.ink,
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 2),
        const Text(
          'Pelajari pola makan sehat dan gizi seimbang.',
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w600,
            color: NeoTokens.inkSecondary,
          ),
        ),
        const SizedBox(height: NeoTokens.space10),

        if (articles.isEmpty)
          NeoCard(
            backgroundColor: NeoTokens.paper,
            padding: const EdgeInsets.all(NeoTokens.space16),
            child: const Center(
              child: Text(
                'Belum ada artikel edukasi yang dipublikasikan.',
                style: TextStyle(
                  fontFamily: 'monospace',
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: NeoTokens.inkMuted,
                ),
              ),
            ),
          )
        else
          ...articles.where((a) => a.isPublished).take(3).map((art) {
            final cleanUrl = art.coverImageUrl?.trim() ?? '';
            final hasCover = RegExp(r'^https?:\/\/').hasMatch(cleanUrl);

            return NeoCard(
              margin: const EdgeInsets.only(bottom: NeoTokens.space8),
              padding: const EdgeInsets.all(NeoTokens.space12),
              onTap: () => onArticleTapped(art),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  // Cover Image with Crisp Fallback Icon
                  Container(
                    width: 52,
                    height: 52,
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
                    clipBehavior: Clip.antiAlias,
                    child: hasCover
                        ? Image.network(
                            cleanUrl,
                            width: 52,
                            height: 52,
                            fit: BoxFit.cover,
                            loadingBuilder: (_, child, progress) {
                              if (progress == null) return child;
                              return _buildFallbackBanner();
                            },
                            errorBuilder: (_, __, ___) =>
                                _buildFallbackBanner(),
                          )
                        : _buildFallbackBanner(),
                  ),
                  const SizedBox(width: NeoTokens.space12),

                  // Article Metadata & Title
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if (art.categoryName != null &&
                            art.categoryName!.isNotEmpty) ...[
                          NeoBadge(
                            label: art.categoryName!.toUpperCase(),
                            color: NeoBadgeColor.mint,
                            fontSize: 9,
                            padding: const EdgeInsets.symmetric(
                              horizontal: 5,
                              vertical: 1.5,
                            ),
                          ),
                          const SizedBox(height: 3),
                        ],
                        Text(
                          art.title,
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w800,
                            color: NeoTokens.ink,
                            letterSpacing: -0.2,
                          ),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                        if (art.excerpt != null &&
                            art.excerpt!.trim().isNotEmpty) ...[
                          const SizedBox(height: 3),
                          Text(
                            art.excerpt!.trim(),
                            style: const TextStyle(
                              fontSize: 12,
                              color: NeoTokens.inkSecondary,
                              height: 1.3,
                            ),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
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
          }),
      ],
    );
  }

  Widget _buildFallbackBanner() {
    return Container(
      width: 52,
      height: 52,
      color: NeoTokens.recess,
      alignment: Alignment.center,
      child: const Icon(
        AppIcons.menuBook,
        color: NeoTokens.ink,
        size: AppIcons.sizeHeader,
      ),
    );
  }
}
