import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/articles/domain/entities/article_entities.dart';

/// Pure-Dart Domain Repository Contract for CMS Articles, Categories, and Announcements.
abstract interface class IArticleRepository {
  Future<Result<ArticlePage>> getArticles({
    int? categoryId,
    String? search,
    int page = 1,
    int limit = 10,
    bool forceRefresh = false,
  });

  Future<Result<ArticleItem>> getArticleDetail(String slug);

  Future<Result<List<ArticleItem>>> getRelatedArticles(
    ArticleItem current, {
    int limit = 3,
  });

  Future<Result<List<CategoryItem>>> getCategories({bool forceRefresh = false});

  Future<Result<List<AnnouncementItem>>> getActiveAnnouncements({
    bool forceRefresh = false,
  });

  void invalidateCache();
}
