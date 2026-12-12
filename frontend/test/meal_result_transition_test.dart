import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/routes.dart';
import 'package:oopsieeats/features/food_scanning/domain/repositories/food_repository_contract.dart';
import 'package:oopsieeats/features/food_scanning/presentation/pages/meal_result_screen.dart';
import 'package:oopsieeats/features/food_scanning/presentation/providers/scan_flow_provider.dart';
import 'package:oopsieeats/features/meal_history/domain/entities/meal_entities.dart';
import 'package:oopsieeats/features/meal_history/domain/repositories/meal_repository_contract.dart';
import 'package:provider/provider.dart';

class _MockFoodRepository extends Mock implements IFoodRepository {}

class _MockMealRepository extends Mock implements IMealRepository {}

MealRecord _sampleSavedMeal() => const MealRecord(
  id: 42,
  mealType: 'lunch',
  consumedAt: '2026-12-12T10:33:30.000',
  consumedDate: '2026-12-12',
  createdAt: '2026-12-12T10:33:30.000',
  totals: MealNutritionTotals(
    caloriesKcal: 336.0,
    proteinG: 10.0,
    carbsG: 44.0,
    fatG: 14.0,
  ),
  items: [
    MealItem(
      id: 1,
      foodId: 101,
      foodName: 'Nasi Goreng Spesial',
      portionGrams: 200.0,
      caloriesKcal: 336.0,
      proteinG: 10.0,
      carbsG: 44.0,
      fatG: 14.0,
      source: 'detected',
      detectionConfidence: 0.92,
    ),
  ],
);

void main() {
  late _MockFoodRepository mockFoodRepo;
  late _MockMealRepository mockMealRepo;
  late ScanFlowProvider scanFlowProvider;

  setUpAll(() {
    registerFallbackValue(DateTime(2026, 12, 12));
    registerFallbackValue(<CreateMealItemInput>[]);
  });

  setUp(() {
    mockFoodRepo = _MockFoodRepository();
    mockMealRepo = _MockMealRepository();
    scanFlowProvider = ScanFlowProvider(
      foodRepository: mockFoodRepo,
      mealRepository: mockMealRepo,
    );
  });

  Future<void> seedSavedMeal() async {
    when(
      () => mockMealRepo.createMeal(
        mealType: any(named: 'mealType'),
        consumedAt: any(named: 'consumedAt'),
        items: any(named: 'items'),
        imageMetadata: any(named: 'imageMetadata'),
        imageBytes: any(named: 'imageBytes'),
        customMealId: any(named: 'customMealId'),
      ),
    ).thenAnswer((_) async => Success(_sampleSavedMeal()));

    scanFlowProvider.confirmedItems.add(
      ConfirmedFoodItem(
        foodId: 101,
        foodName: 'Nasi Goreng Spesial',
        portionGrams: 200.0,
        source: 'detected',
        caloriesPer100g: 168.0,
        proteinPer100g: 5.0,
        carbsPer100g: 22.0,
        fatPer100g: 7.0,
        hasNutritionData: true,
      ),
    );
    final ok = await scanFlowProvider.submitMeal();
    expect(ok, isTrue);
    expect(scanFlowProvider.savedMealRecord, isNotNull);
  }

  Widget buildApp() {
    return ChangeNotifierProvider<ScanFlowProvider>.value(
      value: scanFlowProvider,
      child: MaterialApp(
        initialRoute: AppRoutes.mealResult,
        routes: {
          AppRoutes.mealResult: (_) => const MealResultScreen(),
          AppRoutes.dashboard: (_) => const Scaffold(
            body: Center(child: Text('DASHBOARD_DESTINATION')),
          ),
        },
      ),
    );
  }

  group('MealResultScreen exit transition regression tests', () {
    testWidgets(
      'tapping Selesai & Ke Dashboard never flashes empty-record warning during route transition',
      (tester) async {
        await seedSavedMeal();
        await tester.pumpWidget(buildApp());
        await tester.pumpAndSettle();

        expect(find.text('Catatan Makan Tersimpan!'), findsOneWidget);
        expect(
          find.text('Tidak ada catatan makan yang baru disimpan.'),
          findsNothing,
        );

        final finishButton = find.text('Selesai & Ke Dashboard');
        await tester.ensureVisible(finishButton);
        await tester.pumpAndSettle();
        await tester.tap(finishButton);

        // Inspect frames during the MaterialPageRoute exit transition (~300ms)
        await tester.pump();
        expect(
          find.text('Tidak ada catatan makan yang baru disimpan.'),
          findsNothing,
        );

        await tester.pump(const Duration(milliseconds: 50));
        expect(
          find.text('Tidak ada catatan makan yang baru disimpan.'),
          findsNothing,
        );

        await tester.pump(const Duration(milliseconds: 100));
        expect(
          find.text('Tidak ada catatan makan yang baru disimpan.'),
          findsNothing,
        );

        await tester.pumpAndSettle();
        expect(find.text('DASHBOARD_DESTINATION'), findsOneWidget);
        expect(scanFlowProvider.savedMealRecord, isNull);
        expect(scanFlowProvider.confirmedItems, isEmpty);
      },
    );

    testWidgets(
      'system back navigation never flashes empty-record warning during route transition',
      (tester) async {
        await seedSavedMeal();
        await tester.pumpWidget(buildApp());
        await tester.pumpAndSettle();

        expect(find.text('Catatan Makan Tersimpan!'), findsOneWidget);

        // Trigger PopScope.onPopInvokedWithResult via system back button
        await tester.binding.handlePopRoute();

        await tester.pump();
        expect(
          find.text('Tidak ada catatan makan yang baru disimpan.'),
          findsNothing,
        );

        await tester.pump(const Duration(milliseconds: 80));
        expect(
          find.text('Tidak ada catatan makan yang baru disimpan.'),
          findsNothing,
        );

        await tester.pumpAndSettle();
        expect(find.text('DASHBOARD_DESTINATION'), findsOneWidget);
        expect(scanFlowProvider.savedMealRecord, isNull);
      },
    );

    testWidgets(
      'shows fallback card when opened directly with no saved meal record',
      (tester) async {
        expect(scanFlowProvider.savedMealRecord, isNull);
        await tester.pumpWidget(buildApp());
        await tester.pumpAndSettle();

        expect(
          find.text('Tidak ada catatan makan yang baru disimpan.'),
          findsOneWidget,
        );

        await tester.tap(find.text('Ke Dashboard'));
        await tester.pumpAndSettle();
        expect(find.text('DASHBOARD_DESTINATION'), findsOneWidget);
      },
    );
  });
}
