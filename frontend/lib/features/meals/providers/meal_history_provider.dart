import 'package:flutter/material.dart';
import 'package:oopsieeats/core/error_handler.dart';
import 'package:oopsieeats/data/models/meal.dart';
import 'package:oopsieeats/data/repositories/meal_repository.dart';
import 'package:oopsieeats/shared/neo/neo_calendar.dart';

class MealHistoryProvider extends ChangeNotifier {
  final MealRepository _repository;

  List<MealRecord> _meals = [];
  final Map<DateTime, List<MealRecord>> _mealsByDate = {};
  final Set<DateTime> _fetchedDates = {};
  bool _isLoading = false;
  String? _errorMessage;
  DateTime? _filterDate;

  MealHistoryProvider(this._repository);

  int _loadRequestId = 0;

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
      final fetched = await _repository.getMeals(
        dateFrom: _filterDate,
        dateTo: _filterDate,
        page: 1,
        pageSize: 50,
      );
      if (requestId != _loadRequestId) return;
      _meals = fetched;
      _indexMeals(fetched, singleDateFilter: _filterDate);
    } on ApiException catch (e) {
      if (requestId != _loadRequestId) return;
      _errorMessage = e.friendlyMessage;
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
    try {
      final fetched = await _repository.getMeals(
        dateFrom: norm,
        dateTo: norm,
        page: 1,
        pageSize: 50,
      );
      _mealsByDate[norm] = fetched;
      _fetchedDates.add(norm);
      return fetched;
    } catch (_) {
      return _mealsByDate[norm] ?? const [];
    }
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
