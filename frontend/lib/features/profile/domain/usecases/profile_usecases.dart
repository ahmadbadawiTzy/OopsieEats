import 'dart:typed_data';

import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/utils/image_format_validator.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';
import 'package:oopsieeats/features/biodata/domain/value_objects/biodata_validator.dart';
import 'package:oopsieeats/features/nutrition/domain/entities/daily_target.dart';
import 'package:oopsieeats/features/nutrition/domain/services/nutrition_calculator_service.dart';
import 'package:oopsieeats/features/profile/domain/repositories/profile_repository_contract.dart';

/// Aggregated domain result combining loaded [User] and resolved [DailyTarget].
class LoadedProfileBundle {
  final User user;
  final DailyTarget? dailyTarget;

  const LoadedProfileBundle({required this.user, this.dailyTarget});
}

class GetUserProfileUseCase {
  final IProfileRepository _repository;

  const GetUserProfileUseCase(this._repository);

  Future<Result<LoadedProfileBundle>> call() async {
    final userResult = await _repository.getUser();
    return userResult.fold(
      onFailure: (failure) => Err(failure),
      onSuccess: (user) async {
        final profile = user.profile;
        if (profile == null) {
          return Success(LoadedProfileBundle(user: user, dailyTarget: null));
        }

        final targetResult = await _repository.getDailyTarget();
        final resolvedTarget = targetResult.fold(
          onFailure: (_) => NutritionCalculator.calculateDailyTarget(
            age: profile.calculatedAge,
            sex: profile.sex,
            weightKg: profile.weightKg,
            heightCm: profile.heightCm,
            activityLevel: profile.activityLevel,
            goal: profile.goal,
          ),
          onSuccess: (target) => target,
        );

        return Success(
          LoadedProfileBundle(user: user, dailyTarget: resolvedTarget),
        );
      },
    );
  }
}

class UpdateUserProfileUseCase {
  final IProfileRepository _repository;

  const UpdateUserProfileUseCase(this._repository);

  Future<Result<UserProfile>> call(UserProfile profile) async {
    final validation = BiodataValidator.validateProfile(profile);
    if (validation != null) return Err(validation);
    return _repository.updateProfile(profile);
  }
}

class UploadProfilePhotoUseCase {
  final IProfileRepository _repository;

  const UploadProfilePhotoUseCase(this._repository);

  Future<Result<User>> call(Uint8List imageBytes) async {
    if (imageBytes.isEmpty) {
      return const Err(
        StorageFailure(
          code: 'INVALID_IMAGE',
          message: 'Berkas yang diunggah bukan gambar yang valid.',
          statusCode: 400,
        ),
      );
    }
    if (imageBytes.length > ImageFormatValidator.maxProfilePhotoBytes) {
      return const Err(
        StorageFailure(
          code: 'FILE_TOO_LARGE',
          message: 'Ukuran foto melebihi batas 5 MB. Silakan gunakan foto lain.',
          statusCode: 413,
        ),
      );
    }
    if (!ImageFormatValidator.isSupportedImageFormat(imageBytes)) {
      return const Err(
        StorageFailure(
          code: 'UNSUPPORTED_IMAGE_TYPE',
          message:
              'Format file tidak didukung. Harap gunakan gambar JPEG, PNG, atau WebP.',
          statusCode: 415,
        ),
      );
    }

    return _repository.updateProfilePhoto(imageBytes);
  }
}

class DeleteProfilePhotoUseCase {
  final IProfileRepository _repository;

  const DeleteProfilePhotoUseCase(this._repository);

  Future<Result<void>> call() => _repository.deleteProfilePhoto();
}

class UpdateAvatarUseCase {
  final IProfileRepository _repository;

  const UpdateAvatarUseCase(this._repository);

  Future<Result<void>> call({String? photoUrl, String? avatarPreset}) {
    return _repository.updateAvatar(
      photoUrl: photoUrl,
      avatarPreset: avatarPreset,
    );
  }
}
