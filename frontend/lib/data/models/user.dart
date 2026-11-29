import 'package:oopsieeats/data/models/profile.dart';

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

  factory User.fromJson(Map<String, dynamic> json) {
    final parsedProfile = json['profile'] != null
        ? UserProfile.fromJson(
            Map<String, dynamic>.from(json['profile'] as Map),
          )
        : null;

    final bool computedComplete =
        parsedProfile != null &&
        parsedProfile.heightCm >= 50 &&
        parsedProfile.weightKg >= 20 &&
        (parsedProfile.birthDate != null || parsedProfile.age > 0) &&
        parsedProfile.sex.isNotEmpty &&
        parsedProfile.activityLevel.isNotEmpty;

    final rawStatus = (json['status'] as String?)?.toLowerCase().trim();
    final rawIsActive = json['is_active'] as bool?;
    final resolvedIsActive =
        rawIsActive != false &&
        rawStatus != AccountStatus.suspended.value &&
        rawStatus != AccountStatus.deleted.value;
    final resolvedProfileComplete =
        json['is_profile_complete'] as bool? ?? computedComplete;

    final resolvedStatus = deriveStatus(
      rawStatus: rawStatus,
      isActive: resolvedIsActive,
      isProfileComplete: resolvedProfileComplete,
    );

    return User(
      id: (json['id'] as num?)?.toInt() ?? 0,
      email: json['email'] as String? ?? '',
      fullName: json['full_name'] as String? ?? '',
      role: json['role'] as String? ?? 'user',
      status: resolvedStatus,
      isActive: resolvedIsActive,
      isProfileComplete: resolvedProfileComplete,
      profile: parsedProfile,
      photoUrl: json['photo_url'] as String?,
      photoPath: json['photo_path'] as String?,
      avatarPreset: json['avatar_preset'] as String?,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'email': email,
      'full_name': fullName,
      'role': role,
      'status': status,
      'is_active': isActive,
      'is_profile_complete': isProfileComplete,
      'profile': profile?.toJson(),
      'photo_url': photoUrl,
      'photo_path': photoPath,
      'avatar_preset': avatarPreset,
    };
  }

  User copyWith({
    int? id,
    String? email,
    String? fullName,
    String? role,
    String? status,
    bool? isActive,
    bool? isProfileComplete,
    UserProfile? profile,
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
      profile: profile ?? this.profile,
      photoUrl: clearPhoto ? null : (photoUrl ?? this.photoUrl),
      photoPath: clearPhoto ? null : (photoPath ?? this.photoPath),
      avatarPreset: clearPhoto ? null : (avatarPreset ?? this.avatarPreset),
    );
  }
}
