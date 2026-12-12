import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/utils/date_utils.dart';
import 'package:oopsieeats/features/dashboard/domain/entities/dashboard_entities.dart';
import 'package:oopsieeats/features/dashboard/domain/repositories/dashboard_repository_contract.dart';
import 'package:oopsieeats/features/nutrition/domain/entities/daily_target.dart';

class GetDailyDashboardUseCase {
  final IDashboardRepository _repository;

  const GetDailyDashboardUseCase(this._repository);

  Future<Result<DailyDashboard>> call(
    DateTime date, {
    bool forceRefresh = false,
    DailyTarget? targetOverride,
  }) async {
    final normalizedDate = normalizeLocalDate(date);
    final result = await _repository.getDailyDashboard(
      normalizedDate,
      forceRefresh: forceRefresh,
    );
    if (targetOverride == null) return result;
    return result.map((dashboard) => dashboard.withUpdatedTarget(targetOverride));
  }

  void invalidateCache() => _repository.invalidateUserCache();
}
