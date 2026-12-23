import 'package:oopsieeats/core/errors/error_mapper.dart';
import 'package:oopsieeats/core/failures/failure.dart';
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

      final userData = snapshot.userData;
      if (userData == null ||
          (userData['profile'] is! Map && userData['daily_target'] is! Map)) {
        return const Err(
          ValidationFailure(
            code: 'PROFILE_INCOMPLETE',
            message:
                'Profil Anda belum lengkap. Silakan lengkapi biodata terlebih dahulu.',
          ),
        );
      }

      late final double targetCalories;
      late final double targetProtein;
      late final double targetCarbs;
      late final double targetFat;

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
      } else {
        final dt = Map<String, dynamic>.from(userData['daily_target'] as Map);
        final cal = (dt['calories_kcal'] as num?)?.toDouble();
        final pro = (dt['protein_g'] as num?)?.toDouble();
        final carb = (dt['carbs_g'] as num?)?.toDouble();
        final fat = (dt['fat_g'] as num?)?.toDouble();
        if (cal == null || pro == null || carb == null || fat == null) {
          return const Err(
            ValidationFailure(
              code: 'PROFILE_INCOMPLETE',
              message:
                  'Target nutrisi harian belum lengkap. Silakan lengkapi biodata terlebih dahulu.',
            ),
          );
        }
        targetCalories = cal;
        targetProtein = pro;
        targetCarbs = carb;
        targetFat = fat;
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
