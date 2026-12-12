import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/articles/domain/entities/article_entities.dart';
import 'package:oopsieeats/features/articles/domain/repositories/article_repository_contract.dart';

class GetArticlesUseCase {
  final IArticleRepository _repository;

  const GetArticlesUseCase(this._repository);

  Future<Result<ArticlePage>> call({
    int? categoryId,
    String? search,
    int page = 1,
    int limit = 10,
    bool forceRefresh = false,
  }) {
    return _repository.getArticles(
      categoryId: categoryId,
      search: search?.trim(),
      page: page < 1 ? 1 : page,
      limit: limit.clamp(1, 50),
      forceRefresh: forceRefresh,
    );
  }
}

class GetArticleDetailUseCase {
  final IArticleRepository _repository;

  const GetArticleDetailUseCase(this._repository);

  Future<Result<ArticleItem>> call(String slug) async {
    final cleanSlug = slug.trim();
    if (cleanSlug.isEmpty) {
      return const Err(
        NotFoundFailure(
          code: 'ARTICLE_NOT_FOUND',
          message: 'Artikel tidak ditemukan.',
        ),
      );
    }
    return _repository.getArticleDetail(cleanSlug);
  }
}

class GetRelatedArticlesUseCase {
  final IArticleRepository _repository;

  const GetRelatedArticlesUseCase(this._repository);

  Future<Result<List<ArticleItem>>> call(
    ArticleItem current, {
    int limit = 3,
  }) {
    return _repository.getRelatedArticles(current, limit: limit.clamp(1, 10));
  }
}

class GetArticleCategoriesUseCase {
  final IArticleRepository _repository;

  const GetArticleCategoriesUseCase(this._repository);

  Future<Result<List<CategoryItem>>> call({bool forceRefresh = false}) {
    return _repository.getCategories(forceRefresh: forceRefresh);
  }
}

class GetActiveAnnouncementsUseCase {
  final IArticleRepository _repository;

  const GetActiveAnnouncementsUseCase(this._repository);

  Future<Result<List<AnnouncementItem>>> call({bool forceRefresh = false}) {
    return _repository.getActiveAnnouncements(forceRefresh: forceRefresh);
  }
}
