import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/storage/media_storage_gateway.dart';
import 'package:oopsieeats/features/food_scanning/domain/entities/food_entities.dart';
import 'package:oopsieeats/features/food_scanning/domain/repositories/food_repository_contract.dart';
import 'package:oopsieeats/features/food_scanning/presentation/providers/scan_flow_provider.dart';
import 'package:oopsieeats/features/meal_history/data/datasources/remote/meal_firestore_datasource.dart';
import 'package:oopsieeats/features/meal_history/data/repositories/meal_repository_impl.dart';

class MockFoodRepository extends Mock implements IFoodRepository {}

class MockMealFirestoreDataSource extends Mock
    implements MealFirestoreDataSource {}

class MockMediaStorageGateway extends Mock implements MediaStorageGateway {}

void main() {
  setUpAll(() {
    registerFallbackValue(Uint8List(0));
  });

  late MockFoodRepository mockFoodRepo;
  late MockMealFirestoreDataSource mockFirestoreDs;
  late MockMediaStorageGateway mockStorageGateway;
  late MealRepositoryImpl mealRepo;
  late ScanFlowProvider provider;

  setUp(() {
    mockFoodRepo = MockFoodRepository();
    mockFirestoreDs = MockMealFirestoreDataSource();
    mockStorageGateway = MockMediaStorageGateway();

    when(() => mockFirestoreDs.resolveUserId())
        .thenAnswer((_) async => 'test-user-uuid-12345');
    when(() => mockFoodRepo.getFoodDetail(42)).thenAnswer(
      (_) async => const Success(
        FoodDetail(
          id: 42,
          name: 'Sate Ayam',
          caloriesPer100g: 233.33,
          proteinPer100g: 16.67,
          carbsPer100g: 6.67,
          fatPer100g: 10.0,
          source: 'TKPI',
        ),
      ),
    );

    mealRepo = MealRepositoryImpl(
      firestoreDataSource: mockFirestoreDs,
      foodRepository: mockFoodRepo,
      storageGateway: mockStorageGateway,
    );

    provider = ScanFlowProvider(
      foodRepository: mockFoodRepo,
      mealRepository: mealRepo,
    );

    // Setup valid confirmed food item
    provider.confirmedItems.add(
      ConfirmedFoodItem(
        foodId: 42,
        foodName: 'Sate Ayam',
        portionGrams: 150.0,
        source: 'detected',
      ),
    );
  });

  group('Meal Photo Persistence & Error Handling Tests', () {
    test('Successful camera photo upload persists image metadata to Firestore record', () async {
      final dummyBytes = Uint8List.fromList([1, 2, 3, 4, 5]);
      provider.setImageBytesForTesting(dummyBytes);

      const dummyUpload = UploadedMediaInfo(
        provider: 'supabase',
        bucket: 'food-history-images',
        path: 'test-user-uuid-12345/123456789/food_123456789.jpg',
        width: 1280,
        height: 720,
      );

      when(
        () => mockStorageGateway.uploadFoodImageInfo(
          userId: any(named: 'userId'),
          mealId: any(named: 'mealId'),
          imageBytes: dummyBytes,
        ),
      ).thenAnswer((_) async => dummyUpload);

      when(
        () => mockFirestoreDs.saveMeal(
          uid: any(named: 'uid'),
          mealId: any(named: 'mealId'),
          mealData: any(named: 'mealData'),
        ),
      ).thenAnswer((_) async {});

      final result = await provider.submitMeal();

      expect(result, isTrue);
      expect(provider.savedMealRecord?.image?.path, dummyUpload.path);
      verify(
        () => mockStorageGateway.uploadFoodImageInfo(
          userId: 'test-user-uuid-12345',
          mealId: any(named: 'mealId'),
          imageBytes: dummyBytes,
        ),
      ).called(1);
      final captured = verify(
        () => mockFirestoreDs.saveMeal(
          uid: 'test-user-uuid-12345',
          mealId: any(named: 'mealId'),
          mealData: captureAny(named: 'mealData'),
        ),
      ).captured.single as Map<String, dynamic>;
      expect((captured['image'] as Map<String, dynamic>)['path'], dummyUpload.path);
    });

    test('Storage upload failure is transparently reported and meal is NOT saved without photo', () async {
      final dummyBytes = Uint8List.fromList([9, 8, 7]);
      provider.setImageBytesForTesting(dummyBytes);

      when(
        () => mockStorageGateway.uploadFoodImageInfo(
          userId: any(named: 'userId'),
          mealId: any(named: 'mealId'),
          imageBytes: dummyBytes,
        ),
      ).thenThrow(Exception('Supabase connection timed out'));

      final result = await provider.submitMeal();

      expect(result, isFalse);
      expect(provider.errorMessage, contains('Gagal mengunggah foto makanan'));
      // Verify Firestore saveMeal was NOT called
      verifyNever(
        () => mockFirestoreDs.saveMeal(
          uid: any(named: 'uid'),
          mealId: any(named: 'mealId'),
          mealData: any(named: 'mealData'),
        ),
      );
    });

    test('Firestore failure after storage upload triggers rollback to prevent orphaned images', () async {
      final dummyBytes = Uint8List.fromList([10, 20, 30]);
      provider.setImageBytesForTesting(dummyBytes);

      const dummyUpload = UploadedMediaInfo(
        provider: 'supabase',
        bucket: 'food-history-images',
        path: 'test-user-uuid-12345/999/food_999.jpg',
      );

      when(
        () => mockStorageGateway.uploadFoodImageInfo(
          userId: any(named: 'userId'),
          mealId: any(named: 'mealId'),
          imageBytes: dummyBytes,
        ),
      ).thenAnswer((_) async => dummyUpload);

      when(
        () => mockFirestoreDs.saveMeal(
          uid: any(named: 'uid'),
          mealId: any(named: 'mealId'),
          mealData: any(named: 'mealData'),
        ),
      ).thenThrow(Exception('Firestore write rejected'));

      when(() => mockStorageGateway.deleteFoodImage(dummyUpload.path))
          .thenAnswer((_) async {});

      final result = await provider.submitMeal();

      expect(result, isFalse);
      // Verify rollback delete was called
      verify(() => mockStorageGateway.deleteFoodImage(dummyUpload.path)).called(1);
    });

    test('ScanFlowProvider reset completely flushes imageBytes and imageFile from memory', () {
      provider.setImageBytesForTesting(Uint8List.fromList([1, 2, 3]));
      expect(provider.imageBytes, isNotNull);

      provider.reset();

      expect(provider.imageBytes, isNull);
      expect(provider.imageFile, isNull);
      expect(provider.confirmedItems, isEmpty);
    });
  });
}
