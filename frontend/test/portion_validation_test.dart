import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/food_scanning/domain/entities/food_entities.dart';
import 'package:oopsieeats/features/food_scanning/domain/repositories/food_repository_contract.dart';
import 'package:oopsieeats/features/food_scanning/presentation/providers/scan_flow_provider.dart';
import 'package:oopsieeats/features/meal_history/domain/entities/meal_entities.dart';
import 'package:oopsieeats/features/meal_history/domain/repositories/meal_repository_contract.dart';

class MockFoodRepository extends Mock implements IFoodRepository {}

class MockMealRepository extends Mock implements IMealRepository {}

void main() {
  setUpAll(() {
    registerFallbackValue(DateTime(2026));
  });

  group('Portion Validation & ScanFlow Tests', () {
    String? validatePortion(String? val) {
      if (val == null || val.trim().isEmpty) {
        return 'Porsi wajib diisi.';
      }
      final num = double.tryParse(val.trim());
      if (num == null || num <= 0 || num > 5000) {
        return '1-5000 g';
      }
      return null;
    }

    test('Portion validator accepts valid range 0 < g <= 5000', () {
      expect(validatePortion('100'), isNull);
      expect(validatePortion('0.5'), isNull);
      expect(validatePortion('5000'), isNull);
      expect(validatePortion('250.75'), isNull);
    });

    test('Portion validator rejects empty, zero, negative, and over 5000g', () {
      expect(validatePortion(''), 'Porsi wajib diisi.');
      expect(validatePortion('   '), 'Porsi wajib diisi.');
      expect(validatePortion(null), 'Porsi wajib diisi.');
      expect(validatePortion('0'), '1-5000 g');
      expect(validatePortion('-10'), '1-5000 g');
      expect(validatePortion('5000.1'), '1-5000 g');
      expect(validatePortion('abc'), '1-5000 g');
    });

    test('ScanFlowProvider item confirmation, replace, remove, and portion validation', () {
      final mockFoodRepo = MockFoodRepository();
      final mockMealRepo = MockMealRepository();
      final provider = ScanFlowProvider(
        foodRepository: mockFoodRepo,
        mealRepository: mockMealRepo,
      );

      // Add manual items
      final food1 = FoodItem(
        id: 1,
        name: 'Nasi Putih',
        caloriesPer100g: 130.0,
        proteinPer100g: 2.4,
        carbsPer100g: 28.6,
        fatPer100g: 0.3,
      );
      final food2 = FoodItem(
        id: 2,
        name: 'Ayam Goreng',
        caloriesPer100g: 260.0,
        proteinPer100g: 24.6,
        carbsPer100g: 0.0,
        fatPer100g: 17.5,
      );

      provider.addManualItem(food1);
      provider.addManualItem(food2);

      expect(provider.confirmedItems.length, 2);
      expect(provider.confirmedItems[0].source, 'manual');
      expect(provider.confirmedItems[0].foodName, 'Nasi Putih');

      // Replace item 1 with Ikan Bandeng
      final replacementFood = FoodItem(
        id: 5,
        name: 'Ikan Bandeng',
        caloriesPer100g: 129.0,
        proteinPer100g: 20.0,
        carbsPer100g: 0.0,
        fatPer100g: 4.8,
      );
      provider.replaceItem(1, replacementFood);
      expect(provider.confirmedItems[1].foodName, 'Ikan Bandeng');
      expect(provider.confirmedItems[1].source, 'corrected');

      // Before setting portions, validatePortions is false
      expect(provider.validatePortions(), isFalse);

      // Set portions
      provider.updatePortion(0, 150.0);
      provider.updatePortion(1, 100.0);
      expect(provider.validatePortions(), isTrue);

      // Set invalid portion
      provider.updatePortion(1, 6000.0);
      expect(provider.validatePortions(), isFalse);

      // Reset to valid portion
      provider.updatePortion(1, 120.0);
      expect(provider.validatePortions(), isTrue);

      // Remove item
      provider.removeItem(0);
      expect(provider.confirmedItems.length, 1);
      expect(provider.confirmedItems[0].foodName, 'Ikan Bandeng');
      expect(provider.validatePortions(), isTrue);
    });

    test('ScanFlowProvider submitMeal validates unmapped items and portions before saving', () async {
      final mockFoodRepo = MockFoodRepository();
      final mockMealRepo = MockMealRepository();
      final provider = ScanFlowProvider(
        foodRepository: mockFoodRepo,
        mealRepository: mockMealRepo,
      );

      // Add item without foodId (unmapped)
      provider.confirmedItems.add(
        ConfirmedFoodItem(
          foodId: null,
          foodName: 'Unknown Food',
          source: 'detected',
          portionGrams: 100.0,
        ),
      );

      final unmappedSubmit = await provider.submitMeal();
      expect(unmappedSubmit, isFalse);
      expect(provider.errorMessage, contains('belum terdaftar'));

      // Fix foodId, but leave portion empty
      provider.confirmedItems[0].foodId = 10;
      provider.confirmedItems[0].portionGrams = null;

      final invalidPortionSubmit = await provider.submitMeal();
      expect(invalidPortionSubmit, isFalse);
      expect(provider.errorMessage, contains('1 hingga 5000'));

      // Valid portion and mock createMeal success
      provider.confirmedItems[0].portionGrams = 200.0;
      final dummyRecord = MealRecord(
        id: 99,
        mealType: 'lunch',
        consumedAt: '2026-10-24T12:00:00Z',
        consumedDate: '2026-10-24',
        createdAt: '2026-10-24T12:00:00Z',
        items: [],
        totals: MealNutritionTotals(
          caloriesKcal: 260.0,
          proteinG: 20.0,
          carbsG: 25.0,
          fatG: 5.0,
        ),
      );

      when(
        () => mockMealRepo.createMeal(
          mealType: any(named: 'mealType'),
          consumedAt: any(named: 'consumedAt'),
          items: any(named: 'items'),
          imageMetadata: any(named: 'imageMetadata'),
          imageBytes: any(named: 'imageBytes'),
          customMealId: any(named: 'customMealId'),
        ),
      ).thenAnswer((_) async => Success(dummyRecord));

      final successSubmit = await provider.submitMeal();
      expect(successSubmit, isTrue);
      expect(provider.savedMealRecord?.id, 99);
      expect(provider.errorMessage, isNull);
    });
  });
}
