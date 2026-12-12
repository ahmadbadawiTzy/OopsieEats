import 'package:flutter/foundation.dart';
import 'package:oopsieeats/core/utils/date_utils.dart';
import 'package:oopsieeats/features/articles/domain/entities/article_entities.dart';
import 'package:oopsieeats/features/articles/domain/usecases/article_usecases.dart';
import 'package:oopsieeats/features/dashboard/domain/entities/dashboard_entities.dart';
import 'package:oopsieeats/features/dashboard/domain/repositories/dashboard_repository_contract.dart';
import 'package:oopsieeats/features/dashboard/domain/usecases/get_daily_dashboard_usecase.dart';
import 'package:oopsieeats/features/meal_history/domain/entities/meal_entities.dart';
import 'package:oopsieeats/features/meal_history/domain/usecases/meal_history_usecases.dart';
import 'package:oopsieeats/features/nutrition/domain/services/nutrition_calculator_service.dart';

/// Clean Architecture Presentation Provider for Dashboard.
/// Orchestrates daily summary, today's meals, calendar preview meals,
/// latest articles, and active announcements strictly through Domain UseCases.
class DashboardProvider extends ChangeNotifier {
  final GetDailyDashboardUseCase _getDailyDashboard;
  final GetMealHistoryUseCase? _getMealHistory;
  final GetArticlesUseCase? _getArticles;
  final GetActiveAnnouncementsUseCase? _getActiveAnnouncements;

  DailyDashboard? _dashboard;
  DailyTarget? _activeTargetOverride;
  DateTime _selectedDate = normalizeLocalDate(DateTime.now());
  bool _isLoading = false;
  String? _errorMessage;
  bool _isProfileIncomplete = false;
  int _loadRequestId = 0;

  // Secondary dashboard sections (previously fetched directly inside DashboardScreen!)
  List<ArticleItem> _latestArticles = const [];
  List<AnnouncementItem> _announcements = const [];
  List<MealRecord> _selectedDateMeals = const [];
  bool _isLoadingArticles = false;
  bool _isLoadingMeals = false;

  DashboardProvider(
    IDashboardRepository repository, {
    GetDailyDashboardUseCase? getDailyDashboard,
    GetMealHistoryUseCase? getMealHistory,
    GetArticlesUseCase? getArticles,
    GetActiveAnnouncementsUseCase? getActiveAnnouncements,
  }) : _getDailyDashboard =
           getDailyDashboard ?? GetDailyDashboardUseCase(repository),
       _getMealHistory = getMealHistory,
       _getArticles = getArticles,
       _getActiveAnnouncements = getActiveAnnouncements;

  DailyDashboard? get dashboard => _dashboard;
  DateTime get selectedDate => _selectedDate;
  bool get isLoading => _isLoading;
  String? get errorMessage => _errorMessage;
  bool get isProfileIncomplete => _isProfileIncomplete;

  List<ArticleItem> get latestArticles => _latestArticles;
  List<AnnouncementItem> get announcements => _announcements;
  List<MealRecord> get selectedDateMeals => _selectedDateMeals;
  bool get isLoadingArticles => _isLoadingArticles;
  bool get isLoadingMeals => _isLoadingMeals;

  void invalidateCache() {
    _getDailyDashboard.invalidateCache();
  }

  void updateTargetFromBiodata(DailyTarget target) {
    _getDailyDashboard.invalidateCache();
    _activeTargetOverride = target;
    final stateFlagsChanged = _isProfileIncomplete || _errorMessage != null;
    _isProfileIncomplete = false;
    _errorMessage = null;

    if (_dashboard != null) {
      final newCal = NutritionCalculator.roundHalfUp(
        target.caloriesKcal.toDouble(),
        1,
      );
      final newPro = NutritionCalculator.roundHalfUp(target.proteinG, 1);
      final newCarb = NutritionCalculator.roundHalfUp(target.carbsG, 1);
      final newFat = NutritionCalculator.roundHalfUp(target.fatG, 1);

      final currentTarget = _dashboard!.target;
      final targetChanged =
          currentTarget.caloriesKcal != newCal ||
          currentTarget.proteinG != newPro ||
          currentTarget.carbsG != newCarb ||
          currentTarget.fatG != newFat;

      _dashboard = _dashboard!.withUpdatedTarget(target);
      if (targetChanged || stateFlagsChanged) {
        notifyListeners();
      }
    } else {
      final dateStr = formatIsoDate(_selectedDate);
      _dashboard = DailyDashboard(
        date: dateStr,
        mealCount: 0,
        target: MealNutritionTotals.zero,
        consumed: MealNutritionTotals.zero,
        progress: const DashboardProgress(
          calories: NutrientProgress.zero,
          protein: NutrientProgress.zero,
          carbs: NutrientProgress.zero,
          fat: NutrientProgress.zero,
        ),
      ).withUpdatedTarget(target);
      notifyListeners();
    }
  }

  void handleBiodataDeleted() {
    _getDailyDashboard.invalidateCache();
    _activeTargetOverride = null;
    _isProfileIncomplete = true;
    notifyListeners();
  }

  Future<void> loadDashboard({
    DateTime? date,
    bool forceRefresh = false,
  }) async {
    if (forceRefresh) {
      _getDailyDashboard.invalidateCache();
    }
    if (date != null) {
      _selectedDate = normalizeLocalDate(date);
    }
    final requestId = ++_loadRequestId;
    _isLoading = true;
    _errorMessage = null;
    _isProfileIncomplete = false;
    notifyListeners();

    try {
      final result = await _getDailyDashboard(
        _selectedDate,
        forceRefresh: forceRefresh,
        targetOverride: _activeTargetOverride,
      );
      if (requestId != _loadRequestId) return;

      result.fold(
        onFailure: (failure) {
          if (failure.code == 'PROFILE_INCOMPLETE') {
            _isProfileIncomplete = true;
          }
          _errorMessage = failure.userMessage;
        },
        onSuccess: (loaded) {
          _dashboard = loaded;
        },
      );
    } catch (_) {
      if (requestId != _loadRequestId) return;
      _errorMessage = 'Gagal memuat dashboard harian.';
    } finally {
      if (requestId == _loadRequestId) {
        _isLoading = false;
        notifyListeners();
      }
    }
  }

  Future<void> loadSecondaryContent({bool forceRefresh = false}) async {
    await Future.wait([
      loadLatestArticlesAndAnnouncements(forceRefresh: forceRefresh),
      loadMealsForSelectedDate(),
    ]);
  }

  Future<void> loadLatestArticlesAndAnnouncements({
    bool forceRefresh = false,
  }) async {
    if (_getArticles == null && _getActiveAnnouncements == null) return;
    _isLoadingArticles = true;
    notifyListeners();
    try {
      if (_getArticles != null) {
        final res = await _getArticles(
          page: 1,
          limit: 3,
          forceRefresh: forceRefresh,
        );
        res.fold(
          onFailure: (_) {},
          onSuccess: (page) => _latestArticles = page.items,
        );
      }
      if (_getActiveAnnouncements != null) {
        final annRes = await _getActiveAnnouncements(
          forceRefresh: forceRefresh,
        );
        annRes.fold(
          onFailure: (_) {},
          onSuccess: (list) => _announcements = list,
        );
      }
    } finally {
      _isLoadingArticles = false;
      notifyListeners();
    }
  }

  Future<void> loadMealsForSelectedDate() async {
    if (_getMealHistory == null) return;
    _isLoadingMeals = true;
    notifyListeners();
    try {
      final res = await _getMealHistory(
        dateFrom: _selectedDate,
        dateTo: _selectedDate,
        page: 1,
        pageSize: 50,
      );
      res.fold(
        onFailure: (_) {},
        onSuccess: (meals) => _selectedDateMeals = meals,
      );
    } finally {
      _isLoadingMeals = false;
      notifyListeners();
    }
  }

  /// Lazily loads meal records for any date selected inside the calendar modal.
  Future<List<MealRecord>> fetchMealsForCalendarDate(DateTime date) async {
    if (_getMealHistory == null) return const [];
    final norm = normalizeLocalDate(date);
    final res = await _getMealHistory(
      dateFrom: norm,
      dateTo: norm,
      page: 1,
      pageSize: 50,
    );
    return res.dataOrNull ?? const [];
  }

  void changeDate(DateTime newDate) {
    _selectedDate = normalizeLocalDate(newDate);
    loadDashboard(date: _selectedDate);
    loadMealsForSelectedDate();
  }

  void clear() {
    _loadRequestId++;
    _dashboard = null;
    _activeTargetOverride = null;
    _selectedDate = normalizeLocalDate(DateTime.now());
    _isLoading = false;
    _errorMessage = null;
    _isProfileIncomplete = false;
    _latestArticles = const [];
    _announcements = const [];
    _selectedDateMeals = const [];
    _isLoadingArticles = false;
    _isLoadingMeals = false;
    notifyListeners();
  }
}
