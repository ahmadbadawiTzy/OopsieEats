import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';

enum UserRole {
  user('user'),
  superAdmin('super_admin'),
  admin('admin'),
  contentEditor('content_editor');

  final String value;
  const UserRole(this.value);

  static const Set<String> allValues = {
    'user',
    'super_admin',
    'admin',
    'content_editor',
  };

  static const Set<String> cmsStaffValues = {
    'super_admin',
    'admin',
    'content_editor',
  };

  static UserRole fromString(String? raw) {
    final normalized = (raw ?? 'user').toLowerCase().trim();
    for (final role in UserRole.values) {
      if (role.value == normalized) return role;
    }
    return UserRole.user;
  }
}

enum AccountStatus {
  pendingProfile('pending_profile'),
  active('active'),
  suspended('suspended'),
  deleted('deleted');

  final String value;
  const AccountStatus(this.value);

  static const Set<String> allValues = {
    'pending_profile',
    'active',
    'suspended',
    'deleted',
  };

  static AccountStatus fromString(String? raw) {
    final normalized = (raw ?? '').toLowerCase().trim();
    for (final status in AccountStatus.values) {
      if (status.value == normalized) return status;
    }
    return AccountStatus.active;
  }
}

/// Pure-Dart Domain Entity representing an authenticated OopsieEats user.
class User {
  final int id;
  final String email;
  final String fullName;
  final String role;
  final String status;
  final bool isActive;
  final bool isProfileComplete;
  final UserProfile? profile;
  final String? photoUrl;
  final String? photoPath;
  final String? avatarPreset;

  User({
    required this.id,
    required this.email,
    required this.fullName,
    this.role = 'user',
    String? status,
    this.isActive = true,
    this.isProfileComplete = false,
    this.profile,
    this.photoUrl,
    this.photoPath,
    this.avatarPreset,
  }) : status = deriveStatus(
         rawStatus: status,
         isActive: isActive,
         isProfileComplete: isProfileComplete,
       );

  static String deriveStatus({
    String? rawStatus,
    required bool isActive,
    required bool isProfileComplete,
  }) {
    final normalized = rawStatus?.toLowerCase().trim();
    if (!isActive) {
      return normalized == AccountStatus.deleted.value
          ? AccountStatus.deleted.value
          : AccountStatus.suspended.value;
    }
    if (normalized != null && AccountStatus.allValues.contains(normalized)) {
      return normalized;
    }
    return isProfileComplete
        ? AccountStatus.active.value
        : AccountStatus.pendingProfile.value;
  }

  UserRole get userRole => UserRole.fromString(role);
  AccountStatus get accountStatus => AccountStatus.fromString(status);

  bool get isConsumerUser => role.toLowerCase().trim() == 'user';
  bool get isCmsStaff =>
      UserRole.cmsStaffValues.contains(role.toLowerCase().trim());
  bool get hasCompleteProfile => isProfileComplete;

  User copyWith({
    int? id,
    String? email,
    String? fullName,
    String? role,
    String? status,
    bool? isActive,
    bool? isProfileComplete,
    UserProfile? profile,
    bool clearProfile = false,
    String? photoUrl,
    String? photoPath,
    String? avatarPreset,
    bool clearPhoto = false,
  }) {
    final nextIsActive = isActive ?? this.isActive;
    final nextIsProfileComplete = isProfileComplete ?? this.isProfileComplete;
    final nextStatus =
        status ??
        deriveStatus(
          rawStatus:
              (isActive != null || isProfileComplete != null) ? null : this.status,
          isActive: nextIsActive,
          isProfileComplete: nextIsProfileComplete,
        );
    return User(
      id: id ?? this.id,
      email: email ?? this.email,
      fullName: fullName ?? this.fullName,
      role: role ?? this.role,
      status: nextStatus,
      isActive: nextIsActive,
      isProfileComplete: nextIsProfileComplete,
      profile: clearProfile ? null : (profile ?? this.profile),
      photoUrl: clearPhoto ? null : (photoUrl ?? this.photoUrl),
      photoPath: clearPhoto ? null : (photoPath ?? this.photoPath),
      avatarPreset: clearPhoto ? null : (avatarPreset ?? this.avatarPreset),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is User &&
          runtimeType == other.runtimeType &&
          id == other.id &&
          email == other.email &&
          fullName == other.fullName &&
          role == other.role &&
          status == other.status &&
          isActive == other.isActive &&
          isProfileComplete == other.isProfileComplete &&
          profile == other.profile &&
          photoUrl == other.photoUrl &&
          photoPath == other.photoPath &&
          avatarPreset == other.avatarPreset;

  @override
  int get hashCode => Object.hash(
    id,
    email,
    fullName,
    role,
    status,
    isActive,
    isProfileComplete,
    profile,
    photoUrl,
    photoPath,
    avatarPreset,
  );
}
