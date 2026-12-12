import 'dart:typed_data';

import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';
import 'package:oopsieeats/features/nutrition/domain/entities/daily_target.dart';

/// Pure-Dart Domain Repository Contract for User Profile, Biodata, and Profile Photos.
abstract interface class IProfileRepository {
  Future<Result<User>> getUser();

  Future<Result<UserProfile>> updateProfile(UserProfile profile);

  Future<Result<DailyTarget>> getDailyTarget();

  Future<Result<void>> updateAvatar({String? photoUrl, String? avatarPreset});

  Future<Result<User>> updateProfilePhoto(Uint8List imageBytes);

  Future<Result<void>> deleteProfilePhoto();

  Future<Result<UserProfile>> saveBiodata({
    required String fullName,
    required UserProfile profile,
  });

  Future<Result<void>> deleteBiodata();
}
