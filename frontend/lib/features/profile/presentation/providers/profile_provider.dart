import 'package:flutter/foundation.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';
import 'package:oopsieeats/features/biodata/domain/usecases/biodata_usecases.dart';
import 'package:oopsieeats/features/biodata/domain/value_objects/biodata_validator.dart';
import 'package:oopsieeats/features/nutrition/domain/entities/daily_target.dart';
import 'package:oopsieeats/features/nutrition/domain/services/nutrition_calculator_service.dart';
import 'package:oopsieeats/features/profile/domain/repositories/profile_repository_contract.dart';
import 'package:oopsieeats/features/profile/domain/usecases/profile_usecases.dart';

/// Clean Architecture Presentation Provider for User Profile, Biodata, and Profile Photo.
/// Depends strictly on Domain UseCases and Domain Entities.
class ProfileProvider extends ChangeNotifier {
  final GetUserProfileUseCase _getUserProfile;
  final UpdateUserProfileUseCase _updateUserProfile;
  final UploadProfilePhotoUseCase _uploadProfilePhoto;
  final DeleteProfilePhotoUseCase _deleteProfilePhoto;
  final UpdateAvatarUseCase _updateAvatar;
  final SaveBiodataUseCase _saveBiodata;
  final DeleteBiodataUseCase _deleteBiodata;

  User? _user;
  UserProfile? _profile;
  DailyTarget? _dailyTarget;
  bool _isLoading = false;
  String? _errorMessage;
  int _biodataVersion = 0;
  int _operationId = 0;

  VoidCallback? onProfileUpdated;

  ProfileProvider(
    IProfileRepository repository, {
    GetUserProfileUseCase? getUserProfile,
    UpdateUserProfileUseCase? updateUserProfile,
    UploadProfilePhotoUseCase? uploadProfilePhoto,
    DeleteProfilePhotoUseCase? deleteProfilePhoto,
    UpdateAvatarUseCase? updateAvatar,
    SaveBiodataUseCase? saveBiodata,
    DeleteBiodataUseCase? deleteBiodata,
  }) : _getUserProfile = getUserProfile ?? GetUserProfileUseCase(repository),
       _updateUserProfile =
           updateUserProfile ?? UpdateUserProfileUseCase(repository),
       _uploadProfilePhoto =
           uploadProfilePhoto ?? UploadProfilePhotoUseCase(repository),
       _deleteProfilePhoto =
           deleteProfilePhoto ?? DeleteProfilePhotoUseCase(repository),
       _updateAvatar = updateAvatar ?? UpdateAvatarUseCase(repository),
       _saveBiodata = saveBiodata ?? SaveBiodataUseCase(repository),
       _deleteBiodata = deleteBiodata ?? DeleteBiodataUseCase(repository);

  User? get user => _user;
  UserProfile? get profile => _profile;
  DailyTarget? get dailyTarget => _dailyTarget;
  bool get isLoading => _isLoading;
  String? get errorMessage => _errorMessage;
  int get biodataVersion => _biodataVersion;
  bool get hasProfile => _profile != null;
  bool get isProfileComplete => BiodataValidator.isComplete(_profile);

  DailyTarget _calculateTargetFor(UserProfile p) {
    return NutritionCalculator.calculateDailyTarget(
      age: p.calculatedAge,
      sex: p.sex,
      weightKg: p.weightKg,
      heightCm: p.heightCm,
      activityLevel: p.activityLevel,
      goal: p.goal,
    );
  }

  Future<void> loadProfile() async {
    final opId = ++_operationId;
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final result = await _getUserProfile();
      if (opId != _operationId) return;
      result.fold(
        onFailure: (failure) => _errorMessage = failure.userMessage,
        onSuccess: (bundle) {
          _user = bundle.user;
          _profile = bundle.user.profile;
          if (bundle.dailyTarget != null) {
            _dailyTarget = bundle.dailyTarget;
          }
        },
      );
    } catch (_) {
      if (opId != _operationId) return;
      _errorMessage = 'Gagal memuat profil pengguna.';
    } finally {
      if (opId == _operationId) {
        _isLoading = false;
        notifyListeners();
      }
    }
  }

  Future<bool> saveProfile(UserProfile newProfile) async {
    final opId = ++_operationId;
    final previousProfile = _profile;
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final result = await _updateUserProfile(newProfile);
      if (opId != _operationId) return true;

      final ok = result.fold<bool>(
        onFailure: (failure) {
          _errorMessage = failure.userMessage;
          return false;
        },
        onSuccess: (savedProfile) {
          final metricsChanged =
              _dailyTarget == null ||
              !savedProfile.hasSameNutritionMetrics(previousProfile);

          _profile = savedProfile;
          if (_user != null) {
            _user = _user!.copyWith(
              profile: savedProfile,
              isProfileComplete: true,
            );
          }

          if (metricsChanged) {
            _dailyTarget = _calculateTargetFor(savedProfile);
            _biodataVersion++;
            onProfileUpdated?.call();
          }
          return true;
        },
      );
      return ok;
    } catch (_) {
      if (opId == _operationId) {
        _errorMessage = 'Gagal menyimpan profil.';
      }
      return false;
    } finally {
      if (opId == _operationId) {
        _isLoading = false;
        notifyListeners();
      }
    }
  }

  Future<bool> updateAvatar({String? photoUrl, String? avatarPreset}) async {
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final result = await _updateAvatar(
        photoUrl: photoUrl,
        avatarPreset: avatarPreset,
      );
      if (result.isFailure) {
        _errorMessage = result.failureOrNull!.userMessage;
        return false;
      }
      await loadProfile();
      return true;
    } catch (_) {
      _errorMessage = 'Gagal memperbarui avatar.';
      return false;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  Future<bool> updateProfilePhoto(Uint8List imageBytes) async {
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final result = await _uploadProfilePhoto(imageBytes);
      final ok = result.fold<bool>(
        onFailure: (failure) {
          _errorMessage = failure.userMessage;
          return false;
        },
        onSuccess: (updatedUser) {
          _user = updatedUser;
          return true;
        },
      );
      return ok;
    } catch (_) {
      _errorMessage = 'Gagal memperbarui foto profil.';
      return false;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  Future<bool> deleteProfilePhoto() async {
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final result = await _deleteProfilePhoto();
      final ok = result.fold<bool>(
        onFailure: (failure) {
          _errorMessage = failure.userMessage;
          return false;
        },
        onSuccess: (_) {
          if (_user != null) {
            _user = _user!.copyWith(clearPhoto: true);
          }
          return true;
        },
      );
      return ok;
    } catch (_) {
      _errorMessage = 'Gagal menghapus foto profil.';
      return false;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  Future<bool> saveBiodata({
    required String fullName,
    required UserProfile newProfile,
  }) async {
    final opId = ++_operationId;
    final previousProfile = _profile;
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final cleanedName = fullName.trim();
      final result = await _saveBiodata(
        fullName: cleanedName,
        profile: newProfile,
      );
      if (opId != _operationId) return true;

      final ok = result.fold<bool>(
        onFailure: (failure) {
          _errorMessage = failure.userMessage;
          return false;
        },
        onSuccess: (saved) {
          final savedProfile = saved.profile;
          final metricsChanged =
              _dailyTarget == null ||
              !savedProfile.hasSameNutritionMetrics(previousProfile);

          _profile = savedProfile;
          if (_user != null) {
            _user = _user!.copyWith(
              fullName: cleanedName.isNotEmpty ? cleanedName : _user!.fullName,
              profile: savedProfile,
              isProfileComplete: true,
            );
          } else {
            _user = User(
              id: 1,
              email: '',
              fullName: cleanedName,
              isProfileComplete: true,
              profile: savedProfile,
            );
          }

          if (metricsChanged) {
            _dailyTarget = saved.dailyTarget;
            _biodataVersion++;
            onProfileUpdated?.call();
          }
          return true;
        },
      );
      return ok;
    } catch (_) {
      if (opId == _operationId) {
        _errorMessage = 'Gagal menyimpan biodata pengguna.';
      }
      return false;
    } finally {
      if (opId == _operationId) {
        _isLoading = false;
        notifyListeners();
      }
    }
  }

  Future<bool> deleteBiodata() async {
    final opId = ++_operationId;
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final result = await _deleteBiodata();
      if (opId != _operationId) return true;

      final ok = result.fold<bool>(
        onFailure: (failure) {
          _errorMessage = failure.userMessage;
          return false;
        },
        onSuccess: (_) {
          _profile = null;
          _dailyTarget = null;
          if (_user != null) {
            _user = _user!.copyWith(
              isProfileComplete: false,
              clearProfile: true,
            );
          }
          _biodataVersion++;
          onProfileUpdated?.call();
          return true;
        },
      );
      return ok;
    } catch (_) {
      if (opId == _operationId) {
        _errorMessage = 'Gagal menghapus biodata pengguna.';
      }
      return false;
    } finally {
      if (opId == _operationId) {
        _isLoading = false;
        notifyListeners();
      }
    }
  }

  void clear() {
    _operationId++;
    _biodataVersion = 0;
    _user = null;
    _profile = null;
    _dailyTarget = null;
    _errorMessage = null;
    _isLoading = false;
    notifyListeners();
  }
}
