import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';

/// Pure-Dart Domain Value Object & Validator for user biodata invariants.
/// Eliminates duplicated completeness/range validation across Auth, Profile, and UI.
class BiodataValidator {
  const BiodataValidator._();

  static const double minHeightCm = 50.0;
  static const double maxHeightCm = 250.0;
  static const double minWeightKg = 20.0;
  static const double maxWeightKg = 300.0;

  static bool isComplete(UserProfile? profile) => profile?.isComplete ?? false;

  static ValidationFailure? validateProfile(
    UserProfile profile, {
    String? fullName,
    bool requireFullName = false,
  }) {
    if (requireFullName && (fullName == null || fullName.trim().length < 2)) {
      return const ValidationFailure(
        message: 'Nama lengkap minimal terdiri dari 2 karakter.',
      );
    }
    if (profile.heightCm < minHeightCm || profile.heightCm > maxHeightCm) {
      return const ValidationFailure(
        message: 'Tinggi badan harus berada antara 50 hingga 250 cm.',
      );
    }
    if (profile.weightKg < minWeightKg || profile.weightKg > maxWeightKg) {
      return const ValidationFailure(
        message: 'Berat badan harus berada antara 20 hingga 300 kg.',
      );
    }
    if (profile.birthDate == null && profile.age <= 0) {
      return const ValidationFailure(
        message: 'Tanggal lahir atau usia wajib diisi dengan benar.',
      );
    }
    if (profile.birthDate != null && profile.birthDate!.isAfter(DateTime.now())) {
      return const ValidationFailure(
        message: 'Tanggal lahir tidak boleh berada di masa depan.',
      );
    }
    if (profile.sex.trim().isEmpty) {
      return const ValidationFailure(message: 'Jenis kelamin wajib dipilih.');
    }
    if (profile.activityLevel.trim().isEmpty) {
      return const ValidationFailure(
        message: 'Tingkat aktivitas fisik wajib dipilih.',
      );
    }
    return null;
  }
}
