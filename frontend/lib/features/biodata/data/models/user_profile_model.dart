import 'package:oopsieeats/core/age_calculator.dart';
import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';

/// Data-layer DTO & JSON/Firestore mapper for [UserProfile].
class UserProfileModel {
  final int age;
  final DateTime? birthDate;
  final String sex;
  final double weightKg;
  final double heightCm;
  final String activityLevel;
  final String goal;
  final String profession;

  const UserProfileModel({
    required this.age,
    this.birthDate,
    required this.sex,
    required this.weightKg,
    required this.heightCm,
    required this.activityLevel,
    required this.goal,
    this.profession = 'Umum',
  });

  factory UserProfileModel.fromJson(Map<String, dynamic> json) {
    final rawBirthDate = json['birth_date'] as String?;
    final parsedBirthDate = AgeCalculator.parseIsoDate(rawBirthDate);
    final rawAge = (json['age'] as num?)?.toInt() ?? 25;
    final dynamicAge = AgeCalculator.calculateAge(parsedBirthDate) ?? rawAge;

    return UserProfileModel(
      age: dynamicAge,
      birthDate: parsedBirthDate,
      sex: json['sex'] as String? ?? 'male',
      weightKg: (json['weight_kg'] as num?)?.toDouble() ?? 60.0,
      heightCm: (json['height_cm'] as num?)?.toDouble() ?? 165.0,
      activityLevel: json['activity_level'] as String? ?? 'moderate',
      goal: json['goal'] as String? ?? 'maintain_weight',
      profession: json['profession'] as String? ?? 'Umum',
    );
  }

  factory UserProfileModel.fromEntity(UserProfile entity) => UserProfileModel(
    age: entity.calculatedAge,
    birthDate: entity.birthDate,
    sex: entity.sex,
    weightKg: entity.weightKg,
    heightCm: entity.heightCm,
    activityLevel: entity.activityLevel,
    goal: entity.goal,
    profession: entity.profession,
  );

  UserProfile toEntity() => UserProfile(
    age: age,
    birthDate: birthDate,
    sex: sex,
    weightKg: weightKg,
    heightCm: heightCm,
    activityLevel: activityLevel,
    goal: goal,
    profession: profession,
  );

  Map<String, dynamic> toJson() {
    final dynamicAge = AgeCalculator.calculateAge(birthDate) ?? age;
    return {
      'age': dynamicAge,
      'birth_date': birthDate != null
          ? AgeCalculator.formatIsoDate(birthDate!)
          : null,
      'sex': sex,
      'weight_kg': weightKg,
      'height_cm': heightCm,
      'activity_level': activityLevel,
      'goal': goal,
      'profession': profession,
    };
  }
}
