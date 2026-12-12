import 'package:oopsieeats/core/age_calculator.dart';

/// Pure-Dart Domain Entity representing a user's physical biodata & nutrition goals.
class UserProfile {
  static const List<String> predefinedProfessions = [
    'Umum',
    'Ahli Gizi',
    'Dokter',
    'Mahasiswa',
    'Software Developer',
    'Atlet / Trainer',
    'Guru / Dosen',
    'Lainnya',
  ];

  final int age;
  final DateTime? birthDate;
  final String sex;
  final double weightKg;
  final double heightCm;
  final String activityLevel;
  final String goal;
  final String profession;

  const UserProfile({
    required this.age,
    this.birthDate,
    required this.sex,
    required this.weightKg,
    required this.heightCm,
    required this.activityLevel,
    required this.goal,
    this.profession = 'Umum',
  });

  /// Dynamic age computed from [birthDate]. Falls back to [age] if [birthDate] is null.
  int get calculatedAge => AgeCalculator.calculateAge(birthDate) ?? age;

  /// Canonical completeness rule (Single Source of Truth across app).
  bool get isComplete =>
      heightCm >= 50 &&
      weightKg >= 20 &&
      (birthDate != null || age > 0) &&
      sex.isNotEmpty &&
      activityLevel.isNotEmpty;

  UserProfile copyWith({
    int? age,
    DateTime? birthDate,
    String? sex,
    double? weightKg,
    double? heightCm,
    String? activityLevel,
    String? goal,
    String? profession,
  }) {
    return UserProfile(
      age: age ?? this.age,
      birthDate: birthDate ?? this.birthDate,
      sex: sex ?? this.sex,
      weightKg: weightKg ?? this.weightKg,
      heightCm: heightCm ?? this.heightCm,
      activityLevel: activityLevel ?? this.activityLevel,
      goal: goal ?? this.goal,
      profession: profession ?? this.profession,
    );
  }

  bool hasSameNutritionMetrics(UserProfile? other) {
    if (other == null) return false;
    return calculatedAge == other.calculatedAge &&
        sex == other.sex &&
        weightKg == other.weightKg &&
        heightCm == other.heightCm &&
        activityLevel == other.activityLevel &&
        goal == other.goal;
  }

  String get sexLabel => sex == 'male' ? 'Laki-laki' : 'Perempuan';

  String get activityLabel {
    switch (activityLevel) {
      case 'sedentary':
        return 'Sedentari (jarang olahraga)';
      case 'light':
        return 'Ringan (olahraga 1-3 hari/minggu)';
      case 'moderate':
        return 'Sedang (olahraga 3-5 hari/minggu)';
      case 'active':
        return 'Aktif (olahraga 6-7 hari/minggu)';
      case 'very_active':
        return 'Sangat Aktif (latihan fisik berat)';
      default:
        return activityLevel;
    }
  }

  String get goalLabel {
    switch (goal) {
      case 'lose_weight':
        return 'Menurunkan berat badan';
      case 'maintain_weight':
        return 'Mempertahankan berat badan';
      case 'gain_weight':
        return 'Menambah berat badan';
      default:
        return goal;
    }
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is UserProfile &&
          runtimeType == other.runtimeType &&
          age == other.age &&
          birthDate == other.birthDate &&
          sex == other.sex &&
          weightKg == other.weightKg &&
          heightCm == other.heightCm &&
          activityLevel == other.activityLevel &&
          goal == other.goal &&
          profession == other.profession;

  @override
  int get hashCode => Object.hash(
    age,
    birthDate,
    sex,
    weightKg,
    heightCm,
    activityLevel,
    goal,
    profession,
  );
}
