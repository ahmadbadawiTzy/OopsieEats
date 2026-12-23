import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:oopsieeats/core/errors/error_mapper.dart';
import 'package:oopsieeats/core/errors/exceptions.dart';
import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/profile_photo_logger.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/storage/media_storage_gateway.dart';
import 'package:oopsieeats/core/storage/session_storage.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/biodata/data/models/user_profile_model.dart';
import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';
import 'package:oopsieeats/features/biodata/domain/value_objects/biodata_validator.dart';
import 'package:oopsieeats/features/nutrition/data/models/nutrition_models.dart';
import 'package:oopsieeats/features/nutrition/domain/entities/daily_target.dart';
import 'package:oopsieeats/features/nutrition/domain/services/nutrition_calculator_service.dart';
import 'package:oopsieeats/features/profile/data/datasources/remote/profile_firestore_datasource.dart';
import 'package:oopsieeats/features/profile/domain/repositories/profile_repository_contract.dart';
import 'package:supabase_flutter/supabase_flutter.dart' as sb
    show FunctionException, StorageException;

/// Clean Architecture Repository Implementation for Profile, Biodata, and Profile Photos.
class ProfileRepositoryImpl implements IProfileRepository {
  final ProfileFirestoreDataSource _firestoreDataSource;
  final SessionStorage _sessionStorage;
  final MediaStorageGateway _storageGateway;

  const ProfileRepositoryImpl({
    required ProfileFirestoreDataSource firestoreDataSource,
    required SessionStorage sessionStorage,
    required MediaStorageGateway storageGateway,
  }) : _firestoreDataSource = firestoreDataSource,
       _sessionStorage = sessionStorage,
       _storageGateway = storageGateway;

  @override
  Future<Result<User>> getUser() async {
    try {
      final uid = _firestoreDataSource.requireUid();
      final data = await _firestoreDataSource.fetchUserDocument(uid);

      if (data == null) {
        final email =
            _firestoreDataSource.currentUserEmail ??
            await _sessionStorage.getUserEmail() ??
            '';
        final name =
            _firestoreDataSource.currentUserDisplayName ??
            await _sessionStorage.getUserName() ??
            '';
        final role = await _sessionStorage.getRole() ?? 'user';
        return Success(
          User(
            id: uid.hashCode.abs(),
            email: email,
            fullName: name,
            role: role,
            isActive: true,
          ),
        );
      }

      UserProfile? profile;
      if (data['profile'] != null) {
        profile = UserProfileModel.fromJson(
          Map<String, dynamic>.from(data['profile'] as Map),
        ).toEntity();
      }

      final photoPath = data['photo_path'] as String?;
      String? photoUrl = data['photo_url'] as String?;

      if (photoPath != null && photoPath.isNotEmpty) {
        try {
          final signed = await _storageGateway
              .getSignedImageUrl(photoPath)
              .timeout(const Duration(seconds: 6));
          if (signed != null && signed.isNotEmpty) {
            photoUrl = signed;
          }
        } catch (_) {}
      }

      final rawStatus = (data['status'] as String?)?.toLowerCase().trim();
      final isActive =
          (data['is_active'] as bool? ?? true) &&
          rawStatus != AccountStatus.suspended.value &&
          rawStatus != AccountStatus.deleted.value;

      return Success(
        User(
          id: (data['id'] as num?)?.toInt() ?? uid.hashCode.abs(),
          email:
              data['email'] as String? ??
              _firestoreDataSource.currentUserEmail ??
              '',
          fullName:
              data['full_name'] as String? ??
              _firestoreDataSource.currentUserDisplayName ??
              '',
          role: data['role'] as String? ?? 'user',
          status: rawStatus,
          isActive: isActive,
          isProfileComplete:
              (data['is_profile_complete'] as bool?) ??
              BiodataValidator.isComplete(profile),
          profile: profile,
          photoUrl: photoUrl,
          photoPath: photoPath,
          avatarPreset: data['avatar_preset'] as String?,
        ),
      );
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal memuat profil pengguna.',
        ),
      );
    }
  }

  /// Checks whether the signed-in user is a consumer account (`role == 'user'`).
  /// Firestore rules forbid non-consumer staff accounts from modifying their own `status` field.
  Future<bool> _isConsumerAccount(String uid) async {
    String? role;
    try {
      role = await _sessionStorage.getRole();
    } catch (_) {}
    if (role == null || role.trim().isEmpty) {
      try {
        final data = await _firestoreDataSource.fetchUserDocument(uid);
        role = data?['role'] as String?;
      } catch (_) {}
    }
    return (role ?? 'user').toLowerCase().trim() == 'user';
  }

  @override
  Future<Result<UserProfile>> updateProfile(UserProfile profile) async {
    try {
      final uid = _firestoreDataSource.requireUid();
      final isConsumer = await _isConsumerAccount(uid);
      final target = NutritionCalculator.calculateDailyTarget(
        age: profile.calculatedAge,
        sex: profile.sex,
        weightKg: profile.weightKg,
        heightCm: profile.heightCm,
        activityLevel: profile.activityLevel,
        goal: profile.goal,
      );

      final targetMap = {
        ...DailyTargetModel.fromEntity(target).toJson(),
        'basis': {
          'bmr_kcal': target.bmrKcal,
          'tdee_kcal': target.tdeeKcal,
          'formula': 'mifflin_st_jeor',
        },
      };

      await _firestoreDataSource.mergeUserDocument(uid, {
        'profile': UserProfileModel.fromEntity(profile).toJson(),
        'daily_target': targetMap,
        if (isConsumer) 'status': AccountStatus.active.value,
        'is_profile_complete': true,
        'updated_at': DateTime.now().toIso8601String(),
      });

      return Success(profile);
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal memperbarui profil pengguna.',
        ),
      );
    }
  }

  @override
  Future<Result<DailyTarget>> getDailyTarget() async {
    try {
      final uid = _firestoreDataSource.requireUid();
      final data = await _firestoreDataSource.fetchUserDocument(uid);
      if (data == null) {
        throw ValidationException(
          statusCode: 400,
          code: 'PROFILE_INCOMPLETE',
          message:
              'Profil Anda belum lengkap. Silakan lengkapi profil terlebih dahulu.',
        );
      }

      if (data['profile'] is Map) {
        final profile = UserProfileModel.fromJson(
          Map<String, dynamic>.from(data['profile'] as Map),
        ).toEntity();
        final target = NutritionCalculator.calculateDailyTarget(
          age: profile.calculatedAge,
          sex: profile.sex,
          weightKg: profile.weightKg,
          heightCm: profile.heightCm,
          activityLevel: profile.activityLevel,
          goal: profile.goal,
        );

        if (data['daily_target'] == null) {
          await _firestoreDataSource.mergeUserDocument(uid, {
            'daily_target': {
              'calories_kcal': target.caloriesKcal,
              'protein_g': target.proteinG,
              'carbs_g': target.carbsG,
              'fat_g': target.fatG,
              'basis': {
                'bmr_kcal': target.bmrKcal,
                'tdee_kcal': target.tdeeKcal,
                'formula': 'mifflin_st_jeor',
              },
            },
            'updated_at': DateTime.now().toIso8601String(),
          });
        }
        return Success(target);
      }

      if (data['daily_target'] is Map) {
        return Success(
          DailyTargetModel.fromJson(
            Map<String, dynamic>.from(data['daily_target'] as Map),
          ).toEntity(),
        );
      }

      throw ValidationException(
        statusCode: 400,
        code: 'PROFILE_INCOMPLETE',
        message:
            'Profil Anda belum lengkap. Silakan lengkapi profil terlebih dahulu.',
      );
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal memuat target nutrisi harian.',
        ),
      );
    }
  }

  @override
  Future<Result<void>> updateAvatar({
    String? photoUrl,
    String? avatarPreset,
  }) async {
    try {
      final uid = _firestoreDataSource.requireUid();
      await _firestoreDataSource.mergeUserDocument(uid, {
        'photo_url': photoUrl,
        'avatar_preset': avatarPreset,
        'updated_at': DateTime.now().toIso8601String(),
      });
      return const Success(null);
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal memperbarui avatar pengguna.',
        ),
      );
    }
  }

  @override
  Future<Result<User>> updateProfilePhoto(Uint8List imageBytes) async {
    try {
      final uid = _firestoreDataSource.requireUid();

      // 1. Fetch existing path for post-commit cleanup
      final userData = await _firestoreDataSource.fetchUserDocument(uid);
      final oldPath = userData?['photo_path'] as String?;

      // 2. Upload compressed square photo to cloud storage
      final newPath = await _storageGateway.uploadProfilePhoto(
        userId: uid,
        imageBytes: imageBytes,
      );

      // 3. Create signed display URL
      final signedUrl = await _storageGateway.getSignedImageUrl(newPath);
      if (signedUrl == null || signedUrl.isEmpty) {
        try {
          await _storageGateway.deleteProfilePhoto(newPath);
        } catch (_) {}
        throw ApiException(
          statusCode: 500,
          code: 'SIGNED_URL_FAILED',
          message:
              'Foto berhasil diunggah tetapi gagal membuat tautan tampilan.',
        );
      }

      // 4. Commit metadata to Firestore with orphan rollback on write failure
      final firestoreStopwatch = Stopwatch()..start();
      try {
        await _firestoreDataSource.setPhotoReference(
          uid: uid,
          photoPath: newPath,
          signedUrl: signedUrl,
        );
        ProfilePhotoLogger.log(
          stage: 'STAGE_9_FIRESTORE_UPDATE',
          status: 'SUCCESS',
          uid: uid,
          path: newPath,
          durationMs: firestoreStopwatch.elapsedMilliseconds,
        );
      } catch (e) {
        ProfilePhotoLogger.log(
          stage: 'STAGE_9_FIRESTORE_UPDATE',
          status: 'FAILED',
          uid: uid,
          path: newPath,
          durationMs: firestoreStopwatch.elapsedMilliseconds,
          error: e,
        );
        try {
          await _storageGateway.deleteProfilePhoto(newPath);
        } catch (_) {}
        rethrow;
      }

      // 4b. Best-effort sync with Firebase Auth photoURL
      await _firestoreDataSource.updateAuthPhotoUrl(signedUrl);

      // 5. Cleanup previous photo object ONLY after new commit succeeds
      if (oldPath != null && oldPath.isNotEmpty && oldPath != newPath) {
        await _storageGateway.deleteProfilePhoto(oldPath);
      }

      // 6. Refresh user snapshot
      final refreshed = await getUser();
      return refreshed;
    } catch (e) {
      return Err(_mapPhotoUploadError(e));
    }
  }

  Failure _mapPhotoUploadError(Object e) {
    if (e is ApiException) return ErrorMapper.mapException(e);
    if (e is FormatException) {
      return ErrorMapper.mapException(
        ApiException(statusCode: 422, code: 'INVALID_IMAGE', message: e.message),
      );
    }
    if (e is ArgumentError) {
      return ErrorMapper.mapException(
        ApiException(
          statusCode: 400,
          code: 'INVALID_ARGUMENT',
          message: e.message?.toString() ?? 'Data foto tidak valid.',
        ),
      );
    }
    if (e is StateError) {
      final msg = e.message;
      final isAuthErr = msg.contains('autentikasi') || msg.contains('login');
      return ErrorMapper.mapException(
        ApiException(
          statusCode: isAuthErr ? 401 : 503,
          code: isAuthErr ? 'UNAUTHORIZED' : 'STORAGE_UNAVAILABLE',
          message: msg,
        ),
      );
    }
    if (e is TimeoutException || e is SocketException) {
      return ErrorMapper.mapException(
        NetworkException(
          code: 'NETWORK_ERROR',
          message:
              'Koneksi internet bermasalah atau timeout. Periksa jaringan Anda dan coba lagi.',
        ),
      );
    }
    if (e is sb.FunctionException) {
      if (e.status == 401 || e.status == 403) {
        return ErrorMapper.mapException(
          AuthException(
            statusCode: e.status,
            code: 'UNAUTHORIZED',
            message: 'Sesi Anda telah berakhir. Silakan login kembali.',
          ),
        );
      }
      final details = e.details;
      final serverMsg = details is Map ? details['error']?.toString() : null;
      return ErrorMapper.mapException(
        ApiException(
          statusCode: e.status,
          code: 'PROFILE_PHOTO_UPLOAD_FAILED',
          message: serverMsg ?? 'Gagal mengunggah foto profil ke server.',
        ),
      );
    }
    if (e is sb.StorageException) {
      final code = e.statusCode;
      if (code == '401' || code == '403') {
        return ErrorMapper.mapException(
          AuthException(
            statusCode: 403,
            code: 'STORAGE_FORBIDDEN',
            message:
                'Akses penyimpanan ditolak. Silakan login ulang dan coba lagi.',
          ),
        );
      }
      return ErrorMapper.mapException(
        ApiException(
          statusCode: 500,
          code: 'PROFILE_PHOTO_UPLOAD_FAILED',
          message: 'Gagal menyimpan foto profil ke penyimpanan.',
        ),
      );
    }
    if (e is fb.FirebaseException) {
      if (e.code == 'permission-denied') {
        return ErrorMapper.mapException(
          AuthException(
            statusCode: 403,
            code: 'PERMISSION_DENIED',
            message: 'Tidak memiliki izin untuk memperbarui foto profil.',
          ),
        );
      }
      if (e.code == 'unavailable') {
        return ErrorMapper.mapException(
          NetworkException(
            code: 'NETWORK_ERROR',
            message: 'Koneksi ke server terganggu. Silakan coba lagi.',
          ),
        );
      }
    }
    return ErrorMapper.mapException(
      e,
      fallbackMessage: 'Gagal mengunggah foto profil.',
    );
  }

  @override
  Future<Result<void>> deleteProfilePhoto() async {
    try {
      final uid = _firestoreDataSource.requireUid();
      final userData = await _firestoreDataSource.fetchUserDocument(uid);
      final oldPath = userData?['photo_path'] as String?;

      await _firestoreDataSource.clearPhotoReference(uid);
      await _firestoreDataSource.updateAuthPhotoUrl(null);

      if (oldPath != null && oldPath.isNotEmpty) {
        await _storageGateway.deleteProfilePhoto(oldPath);
      }
      return const Success(null);
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal menghapus foto profil.',
        ),
      );
    }
  }

  @override
  Future<Result<void>> deleteBiodata() async {
    try {
      final uid = _firestoreDataSource.requireUid();
      final isConsumer = await _isConsumerAccount(uid);
      await _firestoreDataSource.clearBiodata(
        uid,
        nextStatus: isConsumer ? AccountStatus.pendingProfile.value : null,
      );
      return const Success(null);
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal menghapus biodata pengguna.',
        ),
      );
    }
  }

  @override
  Future<Result<UserProfile>> saveBiodata({
    required String fullName,
    required UserProfile profile,
  }) async {
    try {
      final uid = _firestoreDataSource.requireUid();
      final isConsumer = await _isConsumerAccount(uid);
      final target = NutritionCalculator.calculateDailyTarget(
        age: profile.calculatedAge,
        sex: profile.sex,
        weightKg: profile.weightKg,
        heightCm: profile.heightCm,
        activityLevel: profile.activityLevel,
        goal: profile.goal,
      );

      final targetMap = {
        ...DailyTargetModel.fromEntity(target).toJson(),
        'basis': {
          'bmr_kcal': target.bmrKcal,
          'tdee_kcal': target.tdeeKcal,
          'formula': 'mifflin_st_jeor',
        },
      };

      await _firestoreDataSource.mergeUserDocument(uid, {
        'full_name': fullName.trim(),
        'profile': UserProfileModel.fromEntity(profile).toJson(),
        'daily_target': targetMap,
        if (isConsumer) 'status': AccountStatus.active.value,
        'is_profile_complete': true,
        'updated_at': DateTime.now().toIso8601String(),
      });

      return Success(profile);
    } catch (e) {
      return Err(
        ErrorMapper.mapException(
          e,
          fallbackMessage: 'Gagal menyimpan biodata pengguna.',
        ),
      );
    }
  }
}
