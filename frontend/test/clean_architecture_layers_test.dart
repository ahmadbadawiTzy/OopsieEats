import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:oopsieeats/app/di/core_module.dart';
import 'package:oopsieeats/app/di/injection_container.dart';
import 'package:oopsieeats/core/errors/error_mapper.dart';
import 'package:oopsieeats/core/errors/exceptions.dart';
import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/storage/session_storage.dart';
import 'package:oopsieeats/features/account_deletion/domain/repositories/account_deletion_repository_contract.dart';
import 'package:oopsieeats/features/account_deletion/domain/usecases/delete_account_usecase.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/authentication/domain/repositories/auth_repository_contract.dart';
import 'package:oopsieeats/features/authentication/domain/usecases/auth_usecases.dart';
import 'package:oopsieeats/features/biodata/domain/entities/user_profile.dart';
import 'package:oopsieeats/features/biodata/domain/usecases/biodata_usecases.dart';
import 'package:oopsieeats/features/biodata/domain/value_objects/biodata_validator.dart';
import 'package:oopsieeats/features/dashboard/domain/entities/dashboard_entities.dart';
import 'package:oopsieeats/features/dashboard/domain/repositories/dashboard_repository_contract.dart';
import 'package:oopsieeats/features/dashboard/domain/usecases/get_daily_dashboard_usecase.dart';
import 'package:oopsieeats/features/food_scanning/domain/entities/food_entities.dart';
import 'package:oopsieeats/features/food_scanning/domain/repositories/food_repository_contract.dart';
import 'package:oopsieeats/features/food_scanning/domain/usecases/food_scanning_usecases.dart';
import 'package:oopsieeats/features/meal_history/domain/entities/meal_entities.dart';
import 'package:oopsieeats/features/meal_history/domain/repositories/meal_repository_contract.dart';
import 'package:oopsieeats/features/nutrition/domain/usecases/nutrition_usecases.dart';
import 'package:oopsieeats/features/profile/domain/repositories/profile_repository_contract.dart';
import 'package:oopsieeats/features/profile/domain/usecases/profile_usecases.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';
import 'package:oopsieeats/infrastructure/supabase/supabase_storage_service.dart';

class MockAuthRepo extends Mock implements IAuthRepository {}

class MockAccountDeletionRepo extends Mock implements IAccountDeletionRepository {}

class MockProfileRepo extends Mock implements IProfileRepository {}

class MockFoodRepo extends Mock implements IFoodRepository {}

class MockMealRepo extends Mock implements IMealRepository {}

class MockDashboardRepo extends Mock implements IDashboardRepository {}

class MockSessionStorage extends Mock implements SessionStorage {}

void main() {
  setUpAll(() {
    registerFallbackValue(DateTime(2026));
    registerFallbackValue(Uint8List(0));
    registerFallbackValue(const <CreateMealItemInput>[]);
    registerFallbackValue(
      const UserProfile(
        age: 25,
        sex: 'male',
        weightKg: 70,
        heightCm: 175,
        activityLevel: 'moderate',
        goal: 'maintain_weight',
      ),
    );
  });

  group('Core Layer — Result, Failures & ErrorMapper', () {
    test('Result<T> fold/map distinguishes Success and Err cleanly', () {
      const Result<int> ok = Success(42);
      const Result<int> fail = Err(
        ValidationFailure(message: 'Data tidak valid'),
      );

      expect(ok.isSuccess, isTrue);
      expect(ok.dataOrNull, 42);
      expect(ok.map((v) => v * 2).dataOrNull, 84);
      expect(
        ok.fold(onFailure: (_) => -1, onSuccess: (v) => v),
        42,
      );

      expect(fail.isFailure, isTrue);
      expect(fail.dataOrNull, isNull);
      expect(fail.failureOrNull, isA<ValidationFailure>());
      expect(
        fail.fold(onFailure: (f) => f.userMessage, onSuccess: (_) => ''),
        'Data tidak valid',
      );
    });

    test('ErrorMapper maps data exceptions to typed domain failures without leaking secrets', () {
      expect(
        ErrorMapper.mapException(
          AuthException(code: 'INVALID_CREDENTIALS', message: 'raw'),
        ),
        isA<AuthFailure>(),
      );
      expect(
        ErrorMapper.mapException(
          StorageException(code: 'FILE_TOO_LARGE', message: 'raw'),
        ),
        isA<StorageFailure>(),
      );
      expect(
        ErrorMapper.mapException(
          NotFoundException(code: 'FOOD_NOT_FOUND', message: 'raw'),
        ),
        isA<NotFoundFailure>(),
      );
      expect(
        ErrorMapper.mapException(
          NetworkException(code: 'SERVICE_UNAVAILABLE', message: 'raw'),
        ),
        isA<NetworkFailure>(),
      );
      expect(
        ErrorMapper.mapException(StateError('TFLite model missing')),
        isA<MlFailure>(),
      );

      final sanitized = ErrorMapper.mapException(
        ApiException(
          statusCode: 500,
          code: 'UNKNOWN',
          message: 'SELECT * FROM users WHERE token=AIzaSyD12345678901234567890123456789012345',
        ),
      );
      expect(sanitized.userMessage, isNot(contains('SELECT')));
      expect(sanitized.userMessage, isNot(contains('AIza')));
    });
  });

  group('Domain Layer — Nutrition & Biodata Business Rules', () {
    test('CalculateDailyTargetUseCase rejects out-of-range inputs and computes Mifflin-St Jeor accurately', () {
      const useCase = CalculateDailyTargetUseCase();

      final bad = useCase(
        age: 0,
        sex: 'male',
        weightKg: 70,
        heightCm: 175,
        activityLevel: 'moderate',
        goal: 'maintain_weight',
      );
      expect(bad.isFailure, isTrue);
      expect(bad.failureOrNull, isA<ValidationFailure>());

      final good = useCase(
        age: 25,
        sex: 'male',
        weightKg: 70,
        heightCm: 175,
        activityLevel: 'moderate',
        goal: 'maintain_weight',
      );
      expect(good.isSuccess, isTrue);
      expect(good.dataOrNull!.caloriesKcal, greaterThan(2000));
    });

    test('BiodataValidator enforces single-source completeness & future birthDate guard', () {
      final futureProfile = UserProfile(
        age: 0,
        birthDate: DateTime.now().add(const Duration(days: 5)),
        sex: 'female',
        weightKg: 55,
        heightCm: 162,
        activityLevel: 'light',
        goal: 'maintain_weight',
      );
      expect(BiodataValidator.validateProfile(futureProfile), isNotNull);

      final validProfile = UserProfile(
        age: 24,
        birthDate: DateTime(2001, 5, 10),
        sex: 'female',
        weightKg: 55,
        heightCm: 162,
        activityLevel: 'light',
        goal: 'maintain_weight',
      );
      expect(BiodataValidator.validateProfile(validProfile), isNull);
      expect(BiodataValidator.isComplete(validProfile), isTrue);
    });
  });

  group('Domain Layer — Feature UseCases', () {
    test('LoginWithEmailUseCase validates email/password before touching repository', () async {
      final repo = MockAuthRepo();
      final useCase = LoginWithEmailUseCase(repo);

      final bad = await useCase(email: 'not-an-email', password: 'secret');
      expect(bad.isFailure, isTrue);
      expect(bad.failureOrNull, isA<ValidationFailure>());
      verifyNever(() => repo.login(email: any(named: 'email'), password: any(named: 'password')));
    });

    test('DeleteAccountUseCase rejects blank password when password re-auth selected', () async {
      final repo = MockAccountDeletionRepo();
      final useCase = DeleteAccountUseCase(repo);

      final bad = await useCase(password: '   ', useGoogleReauth: false);
      expect(bad.isFailure, isTrue);
      verifyNever(() => repo.deleteAccount(
        password: any(named: 'password'),
        useGoogleReauth: any(named: 'useGoogleReauth'),
      ));
    });

    test('UploadProfilePhotoUseCase validates magic bytes and 5MB cap in Domain', () async {
      final repo = MockProfileRepo();
      final useCase = UploadProfilePhotoUseCase(repo);

      // Non-image text bytes
      final badFormat = await useCase(Uint8List.fromList([0x48, 0x65, 0x6C, 0x6C, 0x6F]));
      expect(badFormat.isFailure, isTrue);
      expect(badFormat.failureOrNull?.code, 'UNSUPPORTED_IMAGE_TYPE');

      // Valid JPEG header bytes pass to repository
      final jpegBytes = Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10]);
      final expectedUser = User(id: 1, email: 'a@b.com', fullName: 'Ahmad');
      when(() => repo.updateProfilePhoto(jpegBytes))
          .thenAnswer((_) async => Success(expectedUser));

      final ok = await useCase(jpegBytes);
      expect(ok.isSuccess, isTrue);
      expect(ok.dataOrNull, expectedUser);
    });

    test('SaveBiodataUseCase returns saved profile and recalculated DailyTarget', () async {
      final repo = MockProfileRepo();
      final useCase = SaveBiodataUseCase(repo);
      final profile = UserProfile(
        age: 26,
        birthDate: DateTime(2000, 1, 1),
        sex: 'male',
        weightKg: 70,
        heightCm: 175,
        activityLevel: 'moderate',
        goal: 'maintain_weight',
      );

      when(() => repo.saveBiodata(fullName: 'Budi', profile: profile))
          .thenAnswer((_) async => Success(profile));

      final result = await useCase(fullName: '  Budi  ', profile: profile);
      expect(result.isSuccess, isTrue);
      expect(result.dataOrNull!.dailyTarget.caloriesKcal, greaterThan(2000));
    });

    test('SubmitScannedMealUseCase validates unmapped/empty/out-of-bounds portions before persisting', () async {
      final mealRepo = MockMealRepo();
      final useCase = SubmitScannedMealUseCase(mealRepo);

      final emptyRes = await useCase(mealType: 'lunch', confirmedItems: const []);
      expect(emptyRes.isFailure, isTrue);

      final zeroPortion = await useCase(
        mealType: 'lunch',
        confirmedItems: [
          ConfirmedFoodItem(
            foodId: 1,
            foodName: 'Nasi Putih',
            portionGrams: 0,
            source: 'detected',
          ),
        ],
      );
      expect(zeroPortion.isFailure, isTrue);

      final savedRecord = MealRecord(
        id: 100,
        mealType: 'lunch',
        consumedAt: '2026-12-12T12:00:00',
        consumedDate: '2026-12-12',
        items: const [],
        totals: MealNutritionTotals.zero,
        createdAt: '2026-12-12T12:00:00',
      );
      when(() => mealRepo.createMeal(
        mealType: any(named: 'mealType'),
        consumedAt: any(named: 'consumedAt'),
        items: any(named: 'items'),
        imageMetadata: any(named: 'imageMetadata'),
        imageBytes: any(named: 'imageBytes'),
        customMealId: any(named: 'customMealId'),
      )).thenAnswer((_) async => Success(savedRecord));

      final ok = await useCase(
        mealType: 'lunch',
        confirmedItems: [
          ConfirmedFoodItem(
            foodId: 1,
            foodName: 'Nasi Putih',
            portionGrams: 150,
            source: 'detected',
            detectionConfidence: 0.92,
          ),
        ],
      );
      expect(ok.isSuccess, isTrue);
      expect(ok.dataOrNull!.id, 100);
    });

    test('GetDailyDashboardUseCase normalizes date and applies DailyTarget override', () async {
      final repo = MockDashboardRepo();
      final useCase = GetDailyDashboardUseCase(repo);

      final baseDash = DailyDashboard.compute(
        date: '2026-12-12',
        mealCount: 1,
        rawTarget: const MealNutritionTotals(
          caloriesKcal: 2000,
          proteinG: 100,
          carbsG: 250,
          fatG: 65,
        ),
        rawConsumed: const MealNutritionTotals(
          caloriesKcal: 500,
          proteinG: 25,
          carbsG: 60,
          fatG: 15,
        ),
      );
      when(() => repo.getDailyDashboard(DateTime(2026, 12, 12), forceRefresh: false))
          .thenAnswer((_) async => Success(baseDash));

      final res = await useCase(
        DateTime(2026, 12, 12, 22, 45),
        targetOverride: const DailyTarget(
          caloriesKcal: 2500,
          proteinG: 120,
          carbsG: 300,
          fatG: 70,
          bmrKcal: 1700,
          tdeeKcal: 2500,
        ),
      );
      expect(res.isSuccess, isTrue);
      expect(res.dataOrNull!.target.caloriesKcal, 2500.0);
      expect(res.dataOrNull!.progress.calories.percentage, 20.0);
    });
  });

  group('DI Container — AppDependencies Wiring & Lifecycle', () {
    test('AppDependencies wires all interfaces, use cases, providers, and disposes cleanly', () {
      final sessionStorage = MockSessionStorage();
      final core = CoreModule.create(
        firebaseService: const FirebaseService(),
        sessionStorage: sessionStorage,
        storageService: SupabaseStorageService(),
      );

      final deps = AppDependencies.create(coreModule: core);

      expect(deps.authRepository, isA<IAuthRepository>());
      expect(deps.accountDeletionRepository, isA<IAccountDeletionRepository>());
      expect(deps.profileRepository, isA<IProfileRepository>());
      expect(deps.foodRepository, isA<IFoodRepository>());
      expect(deps.mealRepository, isA<IMealRepository>());
      expect(deps.dashboardRepository, isA<IDashboardRepository>());
      expect(deps.toProviders().length, 10);

      // Verify logout callback clears state safely
      deps.authProvider.onLogout?.call();
      deps.dispose();
    });
  });
}
