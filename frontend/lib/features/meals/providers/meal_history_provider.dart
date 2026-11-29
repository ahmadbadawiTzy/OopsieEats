import 'package:flutter/material.dart';
import 'package:oopsieeats/core/error_handler.dart';
import 'package:oopsieeats/data/models/meal.dart';
import 'package:oopsieeats/data/repositories/meal_repository.dart';

class MealHistoryProvider extends ChangeNotifier {
  final MealRepository _repository;

  List<MealRecord> _meals = [];
  bool _isLoading = false;
  String? _errorMessage;
  DateTime? _filterDate;

  MealHistoryProvider(this._repository);

  int _loadRequestId = 0;

  List<MealRecord> get meals => _meals;
  bool get isLoading => _isLoading;
  String? get errorMessage => _errorMessage;
  DateTime? get filterDate => _filterDate;

  Future<void> loadMeals({DateTime? date}) async {
    final requestId = ++_loadRequestId;
    _filterDate = date;
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final fetched = await _repository.getMeals(
        dateFrom: date,
        dateTo: date,
        page: 1,
        pageSize: 50,
      );
      if (requestId != _loadRequestId) return;
      _meals = fetched;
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

  void clearFilter() {
    loadMeals(date: null);
  }

  void clear() {
    _loadRequestId++;
    _meals = [];
    _isLoading = false;
    _errorMessage = null;
    _filterDate = null;
    notifyListeners();
  }
}
