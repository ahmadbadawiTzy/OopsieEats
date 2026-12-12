import 'package:oopsieeats/core/errors/error_mapper.dart';
import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/articles/data/datasources/remote/article_firestore_datasource.dart';
import 'package:oopsieeats/features/articles/data/models/article_models.dart';
import 'package:oopsieeats/features/articles/domain/entities/article_entities.dart';
import 'package:oopsieeats/features/articles/domain/repositories/article_repository_contract.dart';

/// Clean Architecture Repository Implementation for CMS Articles.
class ArticleRepositoryImpl implements IArticleRepository {
  final ArticleFirestoreDataSource _remoteDataSource;

  ArticleRepositoryImpl(this._remoteDataSource);

  @override
  void invalidateCache() => _remoteDataSource.invalidateCache();

  @override
  Future<Result<ArticlePage>> getArticles({
    int? categoryId,
    String? search,
    int page = 1,
    int limit = 10,
    bool forceRefresh = false,
  }) async {
    try {
      final allArticles = await _remoteDataSource.fetchPublishedArticles(
        forceRefresh: forceRefresh,
      );

      var filtered = allArticles
          .where(
            (a) => (a['status'] as String? ?? '').toLowerCase() == 'published',
          )
          .toList();

      if (categoryId != null) {
        filtered = filtered.where((a) {
          final rawCat = a['category_id'];
          final parsedCat = rawCat is int
              ? rawCat
              : (rawCat is num
                    ? rawCat.toInt()
                    : int.tryParse(rawCat?.toString() ?? ''));
          return parsedCat == categoryId;
        }).toList();
      }

      filtered.sort((a, b) {
        final da = a['published_at'] ?? a['created_at'] ?? '';
        final dbVal = b['published_at'] ?? b['created_at'] ?? '';
        return dbVal.toString().compareTo(da.toString());
      });

      var mappedItems = filtered
          .map((j) => ArticleModel.fromJson(j).toEntity())
          .toList();

      if (search != null && search.trim().isNotEmpty) {
        final cleanSearch = search.trim().toLowerCase();
        mappedItems = mappedItems.where((art) {
          final title = art.title.toLowerCase();
          final excerpt = (art.excerpt ?? '').toLowerCase();
          final category = (art.categoryName ?? '').toLowerCase();
          final tagsMatch = art.tags.any(
            (t) => t.toLowerCase().contains(cleanSearch),
          );
          return title.contains(cleanSearch) ||
              excerpt.contains(cleanSearch) ||
              category.contains(cleanSearch) ||
              tagsMatch;
        }).toList();
      }

      final total = mappedItems.length;
      final start = (page - 1) * limit;
      final items = start >= total
          ? <ArticleItem>[]
          : mappedItems.skip(start).take(limit).toList();

      return Success(
        ArticlePage(items: items, total: total, page: page, limit: limit),
      );
    } catch (e) {
      if (forceRefresh) {
        return Err(
          ErrorMapper.mapException(
            e,
            fallbackMessage: 'Gagal memuat daftar artikel.',
          ),
        );
      }
      return Success(
        ArticlePage(items: const [], total: 0, page: page, limit: limit),
      );
    }
  }

  @override
  Future<Result<ArticleItem>> getArticleDetail(String slug) async {
    try {
      final raw = await _remoteDataSource.fetchArticleBySlug(slug);
      if (raw == null) {
        return const Err(
          NotFoundFailure(
            code: 'ARTICLE_NOT_FOUND',
            message: 'Artikel tidak ditemukan.',
          ),
        );
      }
      return Success(ArticleModel.fromJson(raw).toEntity());
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal memuat detail artikel.',
        ),
      );
    }
  }

  @override
  Future<Result<List<ArticleItem>>> getRelatedArticles(
    ArticleItem current, {
    int limit = 3,
  }) async {
    final result = await getArticles(limit: 50);
    return result.fold(
      onFailure: (_) => const Success(<ArticleItem>[]),
      onSuccess: (page) {
        final all = page.items
            .where(
              (a) =>
                  a.isPublished && a.id != current.id && a.slug != current.slug,
            )
            .toList();
        if (all.isEmpty) return const Success(<ArticleItem>[]);

        final picked = <ArticleItem>[];
        final seenIds = <int>{};

        if (current.relatedSlugs.isNotEmpty) {
          final slugSet = current.relatedSlugs
              .map((s) => s.trim().toLowerCase())
              .toSet();
          for (final art in all) {
            if (picked.length >= limit) break;
            if (slugSet.contains(art.slug.trim().toLowerCase()) &&
                seenIds.add(art.id)) {
              picked.add(art);
            }
          }
        }

        if (picked.length < limit && current.categoryId != null) {
          for (final art in all) {
            if (picked.length >= limit) break;
            if (art.categoryId == current.categoryId && seenIds.add(art.id)) {
              picked.add(art);
            }
          }
        }

        if (picked.length < limit) {
          for (final art in all) {
            if (picked.length >= limit) break;
            if (seenIds.add(art.id)) {
              picked.add(art);
            }
          }
        }

        return Success(picked);
      },
    );
  }

  @override
  Future<Result<List<CategoryItem>>> getCategories({
    bool forceRefresh = false,
  }) async {
    try {
      final list = await _remoteDataSource.fetchCategories(
        forceRefresh: forceRefresh,
      );
      return Success(
        list.map((j) => CategoryModel.fromJson(j).toEntity()).toList(),
      );
    } catch (_) {
      return const Success(<CategoryItem>[]);
    }
  }

  @override
  Future<Result<List<AnnouncementItem>>> getActiveAnnouncements({
    bool forceRefresh = false,
  }) async {
    try {
      final list = await _remoteDataSource.fetchActiveAnnouncements(
        forceRefresh: forceRefresh,
      );
      return Success(
        list.map((j) => AnnouncementModel.fromJson(j).toEntity()).toList(),
      );
    } catch (_) {
      return const Success(<AnnouncementItem>[]);
    }
  }
}
