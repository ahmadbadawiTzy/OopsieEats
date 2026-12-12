import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/biodata/data/models/user_profile_model.dart';
import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';
import 'package:oopsieeats/features/biodata/domain/value_objects/biodata_validator.dart';

/// Data-layer DTO & JSON/Firestore mapper for [User].
class UserModel {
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

  const UserModel({
    required this.id,
    required this.email,
    required this.fullName,
    required this.role,
    required this.status,
    required this.isActive,
    required this.isProfileComplete,
    this.profile,
    this.photoUrl,
    this.photoPath,
    this.avatarPreset,
  });

  factory UserModel.fromJson(Map<String, dynamic> json) {
    final parsedProfile = json['profile'] != null
        ? UserProfileModel.fromJson(
            Map<String, dynamic>.from(json['profile'] as Map),
          ).toEntity()
        : null;

    final bool computedComplete = BiodataValidator.isComplete(parsedProfile);

    final rawStatus = (json['status'] as String?)?.toLowerCase().trim();
    final rawIsActive = json['is_active'] as bool?;
    final resolvedIsActive =
        rawIsActive != false &&
        rawStatus != AccountStatus.suspended.value &&
        rawStatus != AccountStatus.deleted.value;
    final resolvedProfileComplete =
        json['is_profile_complete'] as bool? ?? computedComplete;

    final resolvedStatus = User.deriveStatus(
      rawStatus: rawStatus,
      isActive: resolvedIsActive,
      isProfileComplete: resolvedProfileComplete,
    );

    return UserModel(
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

  factory UserModel.fromEntity(User entity) => UserModel(
    id: entity.id,
    email: entity.email,
    fullName: entity.fullName,
    role: entity.role,
    status: entity.status,
    isActive: entity.isActive,
    isProfileComplete: entity.isProfileComplete,
    profile: entity.profile,
    photoUrl: entity.photoUrl,
    photoPath: entity.photoPath,
    avatarPreset: entity.avatarPreset,
  );

  User toEntity() => User(
    id: id,
    email: email,
    fullName: fullName,
    role: role,
    status: status,
    isActive: isActive,
    isProfileComplete: isProfileComplete,
    profile: profile,
    photoUrl: photoUrl,
    photoPath: photoPath,
    avatarPreset: avatarPreset,
  );

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'email': email,
      'full_name': fullName,
      'role': role,
      'status': status,
      'is_active': isActive,
      'is_profile_complete': isProfileComplete,
      'profile': profile != null
          ? UserProfileModel.fromEntity(profile!).toJson()
          : null,
      'photo_url': photoUrl,
      'photo_path': photoPath,
      'avatar_preset': avatarPreset,
    };
  }
}
