import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:firebase_core/firebase_core.dart';
import 'package:oopsieeats/core/error_handler.dart';
import 'package:oopsieeats/core/nutrition_calculator.dart';
import 'package:oopsieeats/data/api_client.dart';
import 'package:oopsieeats/core/profile_photo_logger.dart';
import 'package:oopsieeats/data/models/profile.dart';
import 'package:oopsieeats/data/models/user.dart';
import 'package:oopsieeats/data/services/supabase_storage_service.dart';
import 'package:supabase_flutter/supabase_flutter.dart' show FunctionException, StorageException;

class ProfileRepository {
  final ApiClient _apiClient;
  final fb.FirebaseAuth? _customAuth;
  final FirebaseFirestore? _customFirestore;
  final SupabaseStorageService _storageService;

  ProfileRepository([
    ApiClient? apiClient,
    fb.FirebaseAuth? auth,
    FirebaseFirestore? firestore,
    SupabaseStorageService? storageService,
  ]) : _apiClient = apiClient ?? ApiClient(),
       _customAuth = auth,
       _customFirestore = firestore,
       _storageService = storageService ?? SupabaseStorageService();

  bool get isFirebaseReady =>
      (_customAuth != null && _customFirestore != null) ||
      Firebase.apps.isNotEmpty;

  fb.FirebaseAuth get _auth {
    if (_customAuth != null) return _customAuth;
    if (Firebase.apps.isNotEmpty) return fb.FirebaseAuth.instance;
    throw ApiException(
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Layanan autentikasi belum siap. Silakan mulai ulang aplikasi.',
    );
  }

  FirebaseFirestore get _firestore {
    if (_customFirestore != null) return _customFirestore;
    if (Firebase.apps.isNotEmpty) return FirebaseFirestore.instance;
    throw ApiException(
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Layanan database belum siap. Silakan mulai ulang aplikasi.',
    );
  }

  String? get _currentUid {
    if (_customAuth != null) return _customAuth.currentUser?.uid;
    if (Firebase.apps.isEmpty) return null;
    return fb.FirebaseAuth.instance.currentUser?.uid;
  }

  Future<User> getUser() async {
    final uid = _currentUid;
    if (uid == null || uid.isEmpty) {
      throw ApiException(
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Pengguna belum terautentikasi.',
      );
    }

    try {
      final doc = await _firestore.collection('users').doc(uid).get();
      if (!doc.exists || doc.data() == null) {
        final email =
            _auth.currentUser?.email ?? await _apiClient.getUserEmail() ?? '';
        final name =
            _auth.currentUser?.displayName ??
            await _apiClient.getUserName() ??
            '';
        final role = await _apiClient.getRole() ?? 'user';
        return User(
          id: uid.hashCode.abs(),
          email: email,
          fullName: name,
          role: role,
          isActive: true,
        );
      }

      final data = doc.data()!;
      UserProfile? profile;
      if (data['profile'] != null) {
        profile = UserProfile.fromJson(
          Map<String, dynamic>.from(data['profile'] as Map),
        );
      }

      final photoPath = data['photo_path'] as String?;
      String? photoUrl = data['photo_url'] as String?;

      if (photoPath != null && photoPath.isNotEmpty) {
        try {
          final signed = await _storageService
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

      return User(
        id: (data['id'] as num?)?.toInt() ?? uid.hashCode.abs(),
        email: data['email'] as String? ?? _auth.currentUser?.email ?? '',
        fullName:
            data['full_name'] as String? ??
            _auth.currentUser?.displayName ??
            '',
        role: data['role'] as String? ?? 'user',
        status: rawStatus,
        isActive: isActive,
        isProfileComplete:
            (data['is_profile_complete'] as bool?) ??
            (profile != null &&
                profile.heightCm >= 50 &&
                profile.weightKg >= 20 &&
                (profile.birthDate != null || profile.age > 0) &&
                profile.sex.isNotEmpty &&
                profile.activityLevel.isNotEmpty),
        profile: profile,
        photoUrl: photoUrl,
        photoPath: photoPath,
        avatarPreset: data['avatar_preset'] as String?,
      );
    } catch (e) {
      if (e is ApiException) rethrow;
      throw ApiException(
        statusCode: 500,
        code: 'PROFILE_LOAD_FAILED',
        message: 'Gagal memuat profil pengguna.',
      );
    }
  }

  Future<UserProfile> updateProfile(UserProfile profile) async {
    final uid = _currentUid;
    if (uid == null || uid.isEmpty) {
      throw ApiException(
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Pengguna belum terautentikasi.',
      );
    }

    try {
      // Calculate daily targets deterministically
      final target = NutritionCalculator.calculateDailyTarget(
        age: profile.calculatedAge,
        sex: profile.sex,
        weightKg: profile.weightKg,
        heightCm: profile.heightCm,
        activityLevel: profile.activityLevel,
        goal: profile.goal,
      );

      final targetMap = {
        'calories_kcal': target.caloriesKcal,
        'protein_g': target.proteinG,
        'carbs_g': target.carbsG,
        'fat_g': target.fatG,
        'basis': {
          'bmr_kcal': target.bmrKcal,
          'tdee_kcal': target.tdeeKcal,
          'formula': 'mifflin_st_jeor',
        },
      };

      await _firestore.collection('users').doc(uid).set({
        'profile': profile.toJson(),
        'daily_target': targetMap,
        'status': AccountStatus.active.value,
        'is_profile_complete': true,
        'updated_at': DateTime.now().toIso8601String(),
      }, SetOptions(merge: true));

      return profile;
    } catch (e) {
      if (e is ApiException) rethrow;
      throw ApiException(
        statusCode: 500,
        code: 'PROFILE_UPDATE_FAILED',
        message: 'Gagal memperbarui profil pengguna.',
      );
    }
  }

  Future<DailyTarget> getDailyTarget() async {
    final uid = _currentUid;
    if (uid == null || uid.isEmpty) {
      throw ApiException(
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Pengguna belum terautentikasi.',
      );
    }

    try {
      final doc = await _firestore.collection('users').doc(uid).get();
      if (!doc.exists || doc.data() == null) {
        throw ApiException(
          statusCode: 400,
          code: 'PROFILE_INCOMPLETE',
          message: 'Profil Anda belum lengkap. Silakan lengkapi profil terlebih dahulu.',
        );
      }

      final data = doc.data()!;
      if (data['profile'] is Map) {
        final profile = UserProfile.fromJson(
          Map<String, dynamic>.from(data['profile'] as Map),
        );
        final target = NutritionCalculator.calculateDailyTarget(
          age: profile.calculatedAge,
          sex: profile.sex,
          weightKg: profile.weightKg,
          heightCm: profile.heightCm,
          activityLevel: profile.activityLevel,
          goal: profile.goal,
        );

        if (data['daily_target'] == null) {
          // Cache computed target if not yet stored
          await _firestore.collection('users').doc(uid).set({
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
          }, SetOptions(merge: true));
        }

        return target;
      }

      if (data['daily_target'] is Map) {
        return DailyTarget.fromJson(
          Map<String, dynamic>.from(data['daily_target'] as Map),
        );
      }

      throw ApiException(
        statusCode: 400,
        code: 'PROFILE_INCOMPLETE',
        message: 'Profil Anda belum lengkap. Silakan lengkapi profil terlebih dahulu.',
      );
    } catch (e) {
      if (e is ApiException) rethrow;
      throw ApiException(
        statusCode: 500,
        code: 'TARGET_FETCH_FAILED',
        message: 'Gagal memuat target nutrisi harian.',
      );
    }
  }

  Future<void> updateAvatar({String? photoUrl, String? avatarPreset}) async {
    final uid = _currentUid;
    if (uid == null || uid.isEmpty) {
      throw ApiException(
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Pengguna belum terautentikasi.',
      );
    }

    try {
      final updateData = <String, dynamic>{
        'photo_url': photoUrl,
        'avatar_preset': avatarPreset,
        'updated_at': DateTime.now().toIso8601String(),
      };

      await _firestore
          .collection('users')
          .doc(uid)
          .set(updateData, SetOptions(merge: true));
    } catch (e) {
      if (e is ApiException) rethrow;
      throw ApiException(
        statusCode: 500,
        code: 'AVATAR_UPDATE_FAILED',
        message: 'Gagal memperbarui avatar pengguna.',
      );
    }
  }

  /// Uploads, compresses, and persists a real profile photo to Supabase Storage and Firestore.
  /// Automatically cleans up previous photo object from Supabase Storage.
  Future<User> updateProfilePhoto(Uint8List imageBytes) async {
    final uid = _currentUid;
    if (uid == null || uid.isEmpty) {
      throw ApiException(
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Pengguna belum terautentikasi.',
      );
    }

    try {
      // 1. Fetch current document to identify existing photo path
      final userDoc = await _firestore.collection('users').doc(uid).get();
      final oldPath = userDoc.data()?['photo_path'] as String?;

      // 2. Compress (1:1 square crop, max 512px) and upload to Supabase Storage
      final newPath = await _storageService.uploadProfilePhoto(
        userId: uid,
        imageBytes: imageBytes,
      );

      // 3. Generate initial signed URL
      final signedUrl = await _storageService.getSignedImageUrl(newPath);
      if (signedUrl == null || signedUrl.isEmpty) {
        try {
          await _storageService.deleteProfilePhoto(newPath);
        } catch (_) {}
        throw ApiException(
          statusCode: 500,
          code: 'SIGNED_URL_FAILED',
          message: 'Foto berhasil diunggah tetapi gagal membuat tautan tampilan.',
        );
      }

      // 4. Update Firestore user document
      final firestoreStopwatch = Stopwatch()..start();
      try {
        await _firestore.collection('users').doc(uid).set({
          'photo_path': newPath,
          'photo_url': signedUrl,
          'avatar_preset': FieldValue.delete(),
          'updated_at': DateTime.now().toIso8601String(),
        }, SetOptions(merge: true));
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
          await _storageService.deleteProfilePhoto(newPath);
        } catch (_) {
          // Best-effort orphan cleanup; preserve original Firestore error.
        }
        rethrow;
      }

      // 4b. Sync photoURL to Firebase Auth (best-effort)
      try {
        await _auth.currentUser?.updatePhotoURL(signedUrl);
      } catch (_) {}

      // 5. Delete previous storage object ONLY after new upload & Firestore succeeded
      if (oldPath != null && oldPath.isNotEmpty && oldPath != newPath) {
        await _storageService.deleteProfilePhoto(oldPath);
      }

      // 6. Return refreshed user
      final refreshStopwatch = Stopwatch()..start();
      try {
        final refreshedUser = await getUser();
        ProfilePhotoLogger.log(
          stage: 'STAGE_11_USER_REFRESH',
          status: 'SUCCESS',
          uid: uid,
          path: newPath,
          durationMs: refreshStopwatch.elapsedMilliseconds,
        );
        return refreshedUser;
      } catch (e) {
        ProfilePhotoLogger.log(
          stage: 'STAGE_11_USER_REFRESH',
          status: 'FAILED',
          uid: uid,
          path: newPath,
          durationMs: refreshStopwatch.elapsedMilliseconds,
          error: e,
        );
        rethrow;
      }
    } catch (e) {
      if (e is ApiException) rethrow;
      if (e is FormatException) {
        throw ApiException(
          statusCode: 422,
          code: 'INVALID_IMAGE',
          message: e.message,
        );
      }
      if (e is ArgumentError) {
        throw ApiException(
          statusCode: 400,
          code: 'INVALID_ARGUMENT',
          message: e.message?.toString() ?? 'Data foto tidak valid.',
        );
      }
      if (e is StateError) {
        final msg = e.message;
        final isAuthErr = msg.contains('autentikasi') || msg.contains('login');
        throw ApiException(
          statusCode: isAuthErr ? 401 : 503,
          code: isAuthErr ? 'UNAUTHORIZED' : 'STORAGE_UNAVAILABLE',
          message: msg,
        );
      }
      if (e is TimeoutException || e is SocketException) {
        throw ApiException(
          statusCode: 503,
          code: 'NETWORK_ERROR',
          message: 'Koneksi internet bermasalah atau timeout. Periksa jaringan Anda dan coba lagi.',
        );
      }
      if (e is FunctionException) {
        if (e.status == 401 || e.status == 403) {
          throw ApiException(
            statusCode: e.status,
            code: 'UNAUTHORIZED',
            message: 'Sesi Anda telah berakhir. Silakan login kembali.',
          );
        }
        final details = e.details;
        final serverMsg = details is Map ? details['error']?.toString() : null;
        throw ApiException(
          statusCode: e.status,
          code: 'PROFILE_PHOTO_UPLOAD_FAILED',
          message: serverMsg ?? 'Gagal mengunggah foto profil ke server.',
        );
      }
      if (e is StorageException) {
        final code = e.statusCode;
        if (code == '401' || code == '403') {
          throw ApiException(
            statusCode: 403,
            code: 'STORAGE_FORBIDDEN',
            message: 'Akses penyimpanan ditolak. Silakan login ulang dan coba lagi.',
          );
        }
        throw ApiException(
          statusCode: 500,
          code: 'PROFILE_PHOTO_UPLOAD_FAILED',
          message: 'Gagal menyimpan foto profil ke penyimpanan.',
        );
      }
      if (e is fb.FirebaseException) {
        if (e.code == 'permission-denied') {
          throw ApiException(
            statusCode: 403,
            code: 'PERMISSION_DENIED',
            message: 'Tidak memiliki izin untuk memperbarui foto profil.',
          );
        }
        if (e.code == 'unavailable') {
          throw ApiException(
            statusCode: 503,
            code: 'NETWORK_ERROR',
            message: 'Koneksi ke server terganggu. Silakan coba lagi.',
          );
        }
      }
      throw ApiException(
        statusCode: 500,
        code: 'PROFILE_PHOTO_UPLOAD_FAILED',
        message: 'Gagal mengunggah foto profil.',
      );
    }
  }

  /// Permanently removes profile photo reference from Firestore and deletes file from Supabase Storage.
  Future<void> deleteProfilePhoto() async {
    final uid = _currentUid;
    if (uid == null || uid.isEmpty) {
      throw ApiException(
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Pengguna belum terautentikasi.',
      );
    }

    try {
      final userDoc = await _firestore.collection('users').doc(uid).get();
      final oldPath = userDoc.data()?['photo_path'] as String?;

      await _firestore.collection('users').doc(uid).set({
        'photo_path': FieldValue.delete(),
        'photo_url': FieldValue.delete(),
        'avatar_preset': FieldValue.delete(),
        'updated_at': DateTime.now().toIso8601String(),
      }, SetOptions(merge: true));

      // Clear Firebase Auth photoURL as well so Google/previous avatar doesn't reappear
      try {
        await _auth.currentUser?.updatePhotoURL(null);
      } catch (_) {}

      if (oldPath != null && oldPath.isNotEmpty) {
        await _storageService.deleteProfilePhoto(oldPath);
      }
    } catch (e) {
      if (e is ApiException) rethrow;
      throw ApiException(
        statusCode: 500,
        code: 'PROFILE_PHOTO_DELETE_FAILED',
        message: 'Gagal menghapus foto profil.',
      );
    }
  }

  Future<void> deleteBiodata() async {
    final uid = _currentUid;
    if (uid == null || uid.isEmpty) {
      throw ApiException(
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Pengguna belum terautentikasi.',
      );
    }

    try {
      await _firestore.collection('users').doc(uid).update({
        'profile': FieldValue.delete(),
        'daily_target': FieldValue.delete(),
        'status': AccountStatus.pendingProfile.value,
        'is_profile_complete': false,
        'updated_at': DateTime.now().toIso8601String(),
      });
    } catch (e) {
      if (e is ApiException) rethrow;
      throw ApiException(
        statusCode: 500,
        code: 'BIODATA_DELETE_FAILED',
        message: 'Gagal menghapus biodata pengguna.',
      );
    }
  }

  Future<UserProfile> saveBiodata({
    required String fullName,
    required UserProfile profile,
  }) async {
    final uid = _currentUid;
    if (uid == null || uid.isEmpty) {
      throw ApiException(
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Pengguna belum terautentikasi.',
      );
    }

    try {
      final target = NutritionCalculator.calculateDailyTarget(
        age: profile.calculatedAge,
        sex: profile.sex,
        weightKg: profile.weightKg,
        heightCm: profile.heightCm,
        activityLevel: profile.activityLevel,
        goal: profile.goal,
      );

      final targetMap = {
        'calories_kcal': target.caloriesKcal,
        'protein_g': target.proteinG,
        'carbs_g': target.carbsG,
        'fat_g': target.fatG,
        'basis': {
          'bmr_kcal': target.bmrKcal,
          'tdee_kcal': target.tdeeKcal,
          'formula': 'mifflin_st_jeor',
        },
      };

      await _firestore.collection('users').doc(uid).set({
        'full_name': fullName.trim(),
        'profile': profile.toJson(),
        'daily_target': targetMap,
        'status': AccountStatus.active.value,
        'is_profile_complete': true,
        'updated_at': DateTime.now().toIso8601String(),
      }, SetOptions(merge: true));

      return profile;
    } catch (e) {
      if (e is ApiException) rethrow;
      throw ApiException(
        statusCode: 500,
        code: 'BIODATA_SAVE_FAILED',
        message: 'Gagal menyimpan biodata pengguna.',
      );
    }
  }
}
