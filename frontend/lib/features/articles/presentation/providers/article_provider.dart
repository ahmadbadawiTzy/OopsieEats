import 'package:flutter/foundation.dart';
import 'package:oopsieeats/features/articles/domain/entities/article_entities.dart';
import 'package:oopsieeats/features/articles/domain/repositories/article_repository_contract.dart';
import 'package:oopsieeats/features/articles/domain/usecases/article_usecases.dart';

/// Clean Architecture Presentation Provider for Articles, Categories, and Related Reads.
/// Replaces direct `context.read<ArticleRepository>()` calls in Article screens.
class ArticleProvider extends ChangeNotifier {
  final GetArticlesUseCase _getArticles;
  final GetArticleDetailUseCase _getArticleDetail;
  final GetRelatedArticlesUseCase _getRelatedArticles;
  final GetArticleCategoriesUseCase _getCategories;
  final GetActiveAnnouncementsUseCase _getAnnouncements;

  List<ArticleItem> _articles = const [];
  List<CategoryItem> _categories = const [];
  List<AnnouncementItem> _announcements = const [];
  int? _selectedCategoryId;
  String _searchQuery = '';
  bool _isLoading = false;
  String? _errorMessage;
  int _loadRequestId = 0;

  ArticleProvider(
    IArticleRepository repository, {
    GetArticlesUseCase? getArticles,
    GetArticleDetailUseCase? getArticleDetail,
    GetRelatedArticlesUseCase? getRelatedArticles,
    GetArticleCategoriesUseCase? getCategories,
    GetActiveAnnouncementsUseCase? getAnnouncements,
  }) : _getArticles = getArticles ?? GetArticlesUseCase(repository),
       _getArticleDetail =
           getArticleDetail ?? GetArticleDetailUseCase(repository),
       _getRelatedArticles =
           getRelatedArticles ?? GetRelatedArticlesUseCase(repository),
       _getCategories = getCategories ?? GetArticleCategoriesUseCase(repository),
       _getAnnouncements =
           getAnnouncements ?? GetActiveAnnouncementsUseCase(repository);

  List<ArticleItem> get articles => _articles;
  List<CategoryItem> get categories => _categories;
  List<AnnouncementItem> get announcements => _announcements;
  int? get selectedCategoryId => _selectedCategoryId;
  String get searchQuery => _searchQuery;
  bool get isLoading => _isLoading;
  String? get errorMessage => _errorMessage;

  Future<void> loadInitial({bool forceRefresh = false}) async {
    final requestId = ++_loadRequestId;
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final results = await Future.wait([
        _getCategories(forceRefresh: forceRefresh),
        _getArticles(
          categoryId: _selectedCategoryId,
          search: _searchQuery.isEmpty ? null : _searchQuery,
          limit: 50,
          forceRefresh: forceRefresh,
        ),
      ]);
      if (requestId != _loadRequestId) return;

      final catResult = results[0];
      catResult.fold(
        onFailure: (_) {},
        onSuccess: (cats) => _categories = cats as List<CategoryItem>,
      );

      final artResult = results[1];
      artResult.fold(
        onFailure: (failure) => _errorMessage = failure.userMessage,
        onSuccess: (page) {
          final articlePage = page as ArticlePage;
          _articles = articlePage.items.where((a) => a.isPublished).toList();
        },
      );
    } catch (_) {
      if (requestId != _loadRequestId) return;
      _errorMessage = 'Gagal memuat artikel edukasi. Coba lagi nanti.';
    } finally {
      if (requestId == _loadRequestId) {
        _isLoading = false;
        notifyListeners();
      }
    }
  }

  Future<void> fetchArticles({
    int? categoryId,
    bool updateCategory = false,
    String? search,
    bool forceRefresh = false,
  }) async {
    if (updateCategory) {
      _selectedCategoryId = categoryId;
    }
    if (search != null) {
      _searchQuery = search.trim();
    }

    final requestId = ++_loadRequestId;
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final result = await _getArticles(
        categoryId: _selectedCategoryId,
        search: _searchQuery.isEmpty ? null : _searchQuery,
        limit: 50,
        forceRefresh: forceRefresh,
      );
      if (requestId != _loadRequestId) return;

      result.fold(
        onFailure: (failure) => _errorMessage = failure.userMessage,
        onSuccess: (page) {
          _articles = page.items.where((a) => a.isPublished).toList();
        },
      );
    } catch (_) {
      if (requestId != _loadRequestId) return;
      _errorMessage = 'Gagal memuat artikel edukasi.';
    } finally {
      if (requestId == _loadRequestId) {
        _isLoading = false;
        notifyListeners();
      }
    }
  }

  Future<List<ArticleItem>> loadRelatedArticles(
    ArticleItem current, {
    int limit = 3,
  }) async {
    final result = await _getRelatedArticles(current, limit: limit);
    return result.dataOrNull ?? const [];
  }

  Future<({ArticleItem? article, String? error})> loadArticleDetail(
    String slug,
  ) async {
    final result = await _getArticleDetail(slug);
    return result.fold(
      onFailure: (failure) => (article: null, error: failure.userMessage),
      onSuccess: (article) => (article: article, error: null),
    );
  }

  Future<void> loadAnnouncements({bool forceRefresh = false}) async {
    final result = await _getAnnouncements(forceRefresh: forceRefresh);
    result.fold(
      onFailure: (_) {},
      onSuccess: (items) {
        _announcements = items;
        notifyListeners();
      },
    );
  }

  void clear() {
    _loadRequestId++;
    _articles = const [];
    _categories = const [];
    _announcements = const [];
    _selectedCategoryId = null;
    _searchQuery = '';
    _isLoading = false;
    _errorMessage = null;
    notifyListeners();
  }
}
