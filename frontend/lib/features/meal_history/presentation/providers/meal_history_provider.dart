import 'package:flutter/foundation.dart';
import 'package:oopsieeats/core/utils/date_utils.dart';
import 'package:oopsieeats/features/meal_history/domain/entities/meal_entities.dart';
import 'package:oopsieeats/features/meal_history/domain/repositories/meal_repository_contract.dart';
import 'package:oopsieeats/features/meal_history/domain/usecases/meal_history_usecases.dart';

/// Clean Architecture Presentation Provider for Meal History & Meal Detail.
/// Depends strictly on Domain UseCases and Domain Entities.
class MealHistoryProvider extends ChangeNotifier {
  final GetMealHistoryUseCase _getMealHistory;
  final GetMealDetailUseCase _getMealDetail;
  final DeleteMealRecordUseCase _deleteMealRecord;

  List<MealRecord> _meals = [];
  final Map<DateTime, List<MealRecord>> _mealsByDate = {};
  final Set<DateTime> _fetchedDates = {};
  bool _isLoading = false;
  String? _errorMessage;
  DateTime? _filterDate;
  int _loadRequestId = 0;

  MealHistoryProvider(
    IMealRepository repository, {
    GetMealHistoryUseCase? getMealHistory,
    GetMealDetailUseCase? getMealDetail,
    DeleteMealRecordUseCase? deleteMealRecord,
  }) : _getMealHistory = getMealHistory ?? GetMealHistoryUseCase(repository),
       _getMealDetail = getMealDetail ?? GetMealDetailUseCase(repository),
       _deleteMealRecord =
           deleteMealRecord ?? DeleteMealRecordUseCase(repository);

  List<MealRecord> get meals => _meals;
  Map<DateTime, List<MealRecord>> get mealsByDate =>
      Map.unmodifiable(_mealsByDate);
  bool get isLoading => _isLoading;
  String? get errorMessage => _errorMessage;
  DateTime? get filterDate => _filterDate;

  void _indexMeals(List<MealRecord> records, {DateTime? singleDateFilter}) {
    if (singleDateFilter != null) {
      final norm = normalizeLocalDate(singleDateFilter);
      _mealsByDate[norm] = List<MealRecord>.from(records);
      _fetchedDates.add(norm);
      return;
    }

    final grouped = <DateTime, List<MealRecord>>{};
    for (final meal in records) {
      final parsed = DateTime.tryParse(meal.consumedDate);
      if (parsed == null) continue;
      final norm = normalizeLocalDate(parsed);
      grouped.putIfAbsent(norm, () => []).add(meal);
    }
    for (final entry in grouped.entries) {
      _mealsByDate[entry.key] = entry.value;
      _fetchedDates.add(entry.key);
    }
  }

  Future<void> loadMeals({DateTime? date}) async {
    final requestId = ++_loadRequestId;
    _filterDate = date != null ? normalizeLocalDate(date) : null;
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final result = await _getMealHistory(
        dateFrom: _filterDate,
        dateTo: _filterDate,
        page: 1,
        pageSize: 50,
      );
      if (requestId != _loadRequestId) return;
      result.fold(
        onFailure: (failure) => _errorMessage = failure.userMessage,
        onSuccess: (fetched) {
          _meals = fetched;
          _indexMeals(fetched, singleDateFilter: _filterDate);
        },
      );
    } catch (_) {
      if (requestId != _loadRequestId) return;
      _errorMessage = 'Gagal memuat riwayat makan.';
    } finally {
      if (requestId == _loadRequestId) {
        _isLoading = false;
        notifyListeners();
      }
    }
  }

  /// Lazily fetches meals for a specific date for calendar detail preview,
  /// returning cached results if already loaded.
  Future<List<MealRecord>> fetchMealsForDate(DateTime date) async {
    final norm = normalizeLocalDate(date);
    if (_fetchedDates.contains(norm)) {
      return _mealsByDate[norm] ?? const [];
    }
    final result = await _getMealHistory(
      dateFrom: norm,
      dateTo: norm,
      page: 1,
      pageSize: 50,
    );
    return result.fold(
      onFailure: (_) => _mealsByDate[norm] ?? const [],
      onSuccess: (fetched) {
        _mealsByDate[norm] = fetched;
        _fetchedDates.add(norm);
        return fetched;
      },
    );
  }

  /// Loads detail for a single meal record (used by [MealDetailScreen] without
  /// touching any concrete repository from UI).
  Future<({MealRecord? meal, String? error})> loadMealDetail(int mealId) async {
    final result = await _getMealDetail(mealId);
    return result.fold(
      onFailure: (failure) => (meal: null, error: failure.userMessage),
      onSuccess: (meal) => (meal: meal, error: null),
    );
  }

  /// Deletes a meal record and updates local state cache.
  Future<bool> deleteMeal(int mealId) async {
    final result = await _deleteMealRecord(mealId);
    return result.fold(
      onFailure: (failure) {
        _errorMessage = failure.userMessage;
        notifyListeners();
        return false;
      },
      onSuccess: (_) {
        _meals = _meals.where((m) => m.id != mealId).toList();
        for (final key in _mealsByDate.keys.toList()) {
          _mealsByDate[key] = _mealsByDate[key]!
              .where((m) => m.id != mealId)
              .toList();
        }
        notifyListeners();
        return true;
      },
    );
  }

  void invalidateCache() {
    _fetchedDates.clear();
    _mealsByDate.clear();
  }

  void clearFilter() {
    loadMeals(date: null);
  }

  void clear() {
    _loadRequestId++;
    _meals = [];
    _mealsByDate.clear();
    _fetchedDates.clear();
    _isLoading = false;
    _errorMessage = null;
    _filterDate = null;
    notifyListeners();
  }
}
