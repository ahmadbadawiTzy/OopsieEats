import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';
import 'package:oopsieeats/features/biodata/domain/value_objects/biodata_validator.dart';
import 'package:oopsieeats/features/nutrition/domain/entities/daily_target.dart';
import 'package:oopsieeats/features/nutrition/domain/services/nutrition_calculator_service.dart';
import 'package:oopsieeats/features/profile/domain/repositories/profile_repository_contract.dart';

class SavedBiodataResult {
  final UserProfile profile;
  final DailyTarget dailyTarget;

  const SavedBiodataResult({required this.profile, required this.dailyTarget});
}

class SaveBiodataUseCase {
  final IProfileRepository _repository;

  const SaveBiodataUseCase(this._repository);

  Future<Result<SavedBiodataResult>> call({
    required String fullName,
    required UserProfile profile,
  }) async {
    final cleanedName = fullName.trim();
    final validation = BiodataValidator.validateProfile(
      profile,
      fullName: cleanedName,
      requireFullName: false,
    );
    if (validation != null) return Err(validation);

    final result = await _repository.saveBiodata(
      fullName: cleanedName,
      profile: profile,
    );
    return result.map((savedProfile) {
      final target = NutritionCalculator.calculateDailyTarget(
        age: savedProfile.calculatedAge,
        sex: savedProfile.sex,
        weightKg: savedProfile.weightKg,
        heightCm: savedProfile.heightCm,
        activityLevel: savedProfile.activityLevel,
        goal: savedProfile.goal,
      );
      return SavedBiodataResult(profile: savedProfile, dailyTarget: target);
    });
  }
}

class DeleteBiodataUseCase {
  final IProfileRepository _repository;

  const DeleteBiodataUseCase(this._repository);

  Future<Result<void>> call() => _repository.deleteBiodata();
}
