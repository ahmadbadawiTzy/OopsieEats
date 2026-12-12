import 'package:oopsieeats/core/errors/error_mapper.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/utils/date_utils.dart';
import 'package:oopsieeats/features/biodata/data/models/user_profile_model.dart';
import 'package:oopsieeats/features/dashboard/data/datasources/remote/dashboard_remote_datasource.dart';
import 'package:oopsieeats/features/dashboard/domain/entities/dashboard_entities.dart';
import 'package:oopsieeats/features/dashboard/domain/repositories/dashboard_repository_contract.dart';
import 'package:oopsieeats/features/nutrition/domain/entities/nutrition_totals.dart';
import 'package:oopsieeats/features/nutrition/domain/services/nutrition_calculator_service.dart';

/// Clean Architecture Repository Implementation for Daily Dashboard Summary.
class DashboardRepositoryImpl implements IDashboardRepository {
  final DashboardRemoteDataSource _remoteDataSource;

  DashboardRepositoryImpl(this._remoteDataSource);

  @override
  void invalidateUserCache() => _remoteDataSource.invalidateUserCache();

  @override
  Future<Result<DailyDashboard>> getDailyDashboard(
    DateTime date, {
    bool forceRefresh = false,
  }) async {
    try {
      final dateStr = formatIsoDate(date);
      final snapshot = await _remoteDataSource.fetchDailySnapshot(
        dateStr,
        forceRefresh: forceRefresh,
      );

      double targetCalories = 2000.0;
      double targetProtein = 50.0;
      double targetCarbs = 250.0;
      double targetFat = 65.0;

      final userData = snapshot.userData;
      if (userData != null) {
        if (userData['profile'] is Map) {
          final profile = UserProfileModel.fromJson(
            Map<String, dynamic>.from(userData['profile'] as Map),
          ).toEntity();
          final calculated = NutritionCalculator.calculateDailyTarget(
            age: profile.calculatedAge,
            sex: profile.sex,
            weightKg: profile.weightKg,
            heightCm: profile.heightCm,
            activityLevel: profile.activityLevel,
            goal: profile.goal,
          );
          targetCalories = calculated.caloriesKcal.toDouble();
          targetProtein = calculated.proteinG;
          targetCarbs = calculated.carbsG;
          targetFat = calculated.fatG;
        } else if (userData['daily_target'] is Map) {
          final dt = Map<String, dynamic>.from(userData['daily_target'] as Map);
          targetCalories =
              (dt['calories_kcal'] as num?)?.toDouble() ?? targetCalories;
          targetProtein =
              (dt['protein_g'] as num?)?.toDouble() ?? targetProtein;
          targetCarbs = (dt['carbs_g'] as num?)?.toDouble() ?? targetCarbs;
          targetFat = (dt['fat_g'] as num?)?.toDouble() ?? targetFat;
        }
      }

      return Success(
        DailyDashboard.compute(
          date: dateStr,
          mealCount: snapshot.mealCount,
          rawTarget: MealNutritionTotals(
            caloriesKcal: targetCalories,
            proteinG: targetProtein,
            carbsG: targetCarbs,
            fatG: targetFat,
          ),
          rawConsumed: MealNutritionTotals(
            caloriesKcal: snapshot.consumedCalories,
            proteinG: snapshot.consumedProtein,
            carbsG: snapshot.consumedCarbs,
            fatG: snapshot.consumedFat,
          ),
        ),
      );
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal memuat dashboard harian.',
        ),
      );
    }
  }
}
