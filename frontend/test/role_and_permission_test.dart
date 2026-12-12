import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/authentication/domain/repositories/auth_repository_contract.dart';
import 'package:oopsieeats/features/authentication/presentation/providers/auth_provider.dart';
import 'package:oopsieeats/features/biodata/data/models/user_profile_model.dart';
import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';

class MockAuthRepository extends Mock implements IAuthRepository {}

void main() {
  group('Decoupled Role & Account Status System Tests', () {
    test(
      'User model distinguishes consumer user from CMS staff roles without exposing isAdmin in mobile',
      () {
        final regularUser = User(
          id: 1,
          email: 'user@example.test',
          fullName: 'Regular User',
          role: 'user',
        );
        expect(regularUser.role, 'user');
        expect(regularUser.userRole, UserRole.user);
        expect(regularUser.isConsumerUser, isTrue);
        expect(regularUser.isCmsStaff, isFalse);

        final adminUser = User(
          id: 2,
          email: 'admin@example.test',
          fullName: 'Administrator',
          role: 'admin',
        );
        expect(adminUser.role, 'admin');
        expect(adminUser.userRole, UserRole.admin);
        expect(adminUser.isConsumerUser, isFalse);
        expect(adminUser.isCmsStaff, isTrue);

        final superAdmin = User(
          id: 3,
          email: 'super@example.test',
          fullName: 'Super Admin',
          role: 'super_admin',
        );
        expect(superAdmin.userRole, UserRole.superAdmin);
        expect(superAdmin.isConsumerUser, isFalse);
        expect(superAdmin.isCmsStaff, isTrue);

        final contentEditor = User(
          id: 4,
          email: 'editor@example.test',
          fullName: 'Content Editor',
          role: 'content_editor',
        );
        expect(contentEditor.userRole, UserRole.contentEditor);
        expect(contentEditor.isConsumerUser, isFalse);
        expect(contentEditor.isCmsStaff, isTrue);
      },
    );

    test('Strict Separation: Display Profession does NOT change role or grant CMS staff flags', () {
      // User with profession 'Ahli Gizi' but security role 'user'
      const dietitianProfile = UserProfile(
        age: 30,
        sex: 'female',
        weightKg: 55.0,
        heightCm: 160.0,
        activityLevel: 'moderate',
        goal: 'maintain_weight',
        profession: 'Ahli Gizi',
      );

      final userWithDietitianProfession = User(
        id: 10,
        email: 'ahligizi@gmail.com',
        fullName: 'Dr. Gizi Pengguna',
        role: 'user',
        profile: dietitianProfile,
      );

      expect(userWithDietitianProfession.profile?.profession, 'Ahli Gizi');
      // Crucial security guarantee:
      expect(userWithDietitianProfession.role, 'user');
      expect(userWithDietitianProfession.isConsumerUser, isTrue);
      expect(userWithDietitianProfession.isCmsStaff, isFalse);
    });

    test('UserProfile profession serialization and defaults', () {
      const defaultProfile = UserProfile(
        age: 22,
        sex: 'male',
        weightKg: 65.0,
        heightCm: 170.0,
        activityLevel: 'active',
        goal: 'gain_weight',
      );
      expect(defaultProfile.profession, 'Umum');
      expect(UserProfileModel.fromEntity(defaultProfile).toJson()['profession'], 'Umum');

      final json = {
        'age': 29,
        'sex': 'male',
        'weight_kg': 72.0,
        'height_cm': 176.0,
        'activity_level': 'sedentary',
        'goal': 'lose_weight',
        'profession': 'Software Developer',
      };
      final parsed = UserProfileModel.fromJson(json).toEntity();
      expect(parsed.profession, 'Software Developer');
      expect(parsed.calculatedAge, 29);
    });

    test('AuthProvider reflects consumer vs CMS staff role status without any mobile admin privileges', () async {
      final mockRepo = MockAuthRepository();
      final authProvider = AuthProvider(mockRepo);

      // User role
      when(() => mockRepo.clearLegacyBiometricData()).thenAnswer((_) async {});
      when(
        () => mockRepo.isLoggedIn(),
      ).thenAnswer((_) async => const Success(true));
      when(() => mockRepo.getRole()).thenAnswer((_) async => 'user');
      when(() => mockRepo.getUserName()).thenAnswer((_) async => 'Test User');
      when(() => mockRepo.getUserEmail()).thenAnswer((_) async => 'u@nutri.id');

      await authProvider.checkAuthStatus();
      expect(authProvider.role, 'user');
      expect(authProvider.isConsumerUser, isTrue);
      expect(authProvider.isCmsStaff, isFalse);

      // CMS Staff role
      when(() => mockRepo.getRole()).thenAnswer((_) async => 'admin');
      await authProvider.checkAuthStatus();
      expect(authProvider.role, 'admin');
      expect(authProvider.isConsumerUser, isFalse);
      expect(authProvider.isCmsStaff, isTrue);
    });
  });
}
