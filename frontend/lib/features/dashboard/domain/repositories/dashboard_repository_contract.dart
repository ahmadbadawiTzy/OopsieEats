import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/dashboard/domain/entities/dashboard_entities.dart';

/// Pure-Dart Domain Repository Contract for Daily Dashboard Summary.
abstract interface class IDashboardRepository {
  Future<Result<DailyDashboard>> getDailyDashboard(
    DateTime date, {
    bool forceRefresh = false,
  });

  void invalidateUserCache();
}
