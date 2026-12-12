import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:oopsieeats/core/ai/agent_contracts.dart';
import 'package:oopsieeats/core/ai/agent_tool.dart';
import 'package:oopsieeats/features/food_scanning/data/datasources/local/food_seed_local_datasource.dart';
import 'package:oopsieeats/features/food_scanning/data/datasources/local/yolo_ml_datasource.dart';
import 'package:oopsieeats/features/food_scanning/data/datasources/remote/food_firestore_datasource.dart';
import 'package:oopsieeats/features/food_scanning/data/repositories/food_repository_impl.dart';
import 'package:oopsieeats/features/food_scanning/domain/entities/food_entities.dart';
import 'package:oopsieeats/features/food_scanning/domain/repositories/food_repository_contract.dart';
import 'package:oopsieeats/infrastructure/ai/agent/agent_orchestrator.dart';
import 'package:oopsieeats/infrastructure/ai/agent/deterministic_tools.dart';
import 'package:oopsieeats/infrastructure/ai/yolo_detector.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('P1 — AI Agent Foundation (Deterministic-First & Offline)', () {
    late ToolRegistry registry;
    late AgentOrchestrator orchestrator;
    late IFoodRepository foodRepository;

    setUp(() {
      foodRepository = FoodRepositoryImpl(
        remoteDataSource: FoodFirestoreDataSource(const FirebaseService()),
        localSeedDataSource: FoodSeedLocalDataSource(),
        mlDataSource: YoloMlDataSource(YoloDetector()),
      );
      registry = ToolRegistry()
        ..register(FoodRecognitionTool(foodRepository))
        ..register(TKPIQueryTool(foodRepository))
        ..register(const NutritionLookupTool());
      orchestrator = AgentOrchestrator(registry: registry);
    });

    test('NutritionLookupTool executes deterministically via AgentOrchestrator', () async {
      final response =
          await orchestrator.execute<NutritionCalculationInput, Map<String, double>>(
            const AgentRequest(
              intent: AgentIntent.nutritionCalculation,
              input: NutritionCalculationInput(
                caloriesPer100g: 200,
                proteinPer100g: 20,
                carbsPer100g: 10,
                fatPer100g: 8,
                portionGrams: 150,
              ),
            ),
          );

      expect(response.isSuccess, isTrue);
      expect(response.status, AgentExecutionStatus.success);
      expect(response.executedTools, [NutritionLookupTool.toolName]);
      expect(response.data?['calories_kcal'], closeTo(300.0, 0.01));
      expect(response.data?['protein_g'], closeTo(30.0, 0.01));
      expect(response.data?['carbs_g'], closeTo(15.0, 0.01));
      expect(response.data?['fat_g'], closeTo(12.0, 0.01));
    });

    test('Invalid input is rejected before tool execution', () async {
      final response =
          await orchestrator.execute<NutritionCalculationInput, Map<String, double>>(
            const AgentRequest(
              intent: AgentIntent.nutritionCalculation,
              input: NutritionCalculationInput(
                caloriesPer100g: 200,
                proteinPer100g: 20,
                carbsPer100g: 10,
                fatPer100g: 8,
                portionGrams: 0,
              ),
            ),
          );

      expect(response.isSuccess, isFalse);
      expect(response.status, AgentExecutionStatus.invalidInput);
      expect(response.executedTools, isEmpty);
      expect(response.error?.code, 'INVALID_INPUT');
    });

    test('TKPIQueryTool resolves offline seed_foods.json via AgentOrchestrator', () async {
      final response =
          await orchestrator.execute<TkpiQueryInput, List<FoodItem>>(
            const AgentRequest(
              intent: AgentIntent.tkpiLookup,
              input: TkpiQueryInput(query: 'Nasi'),
            ),
          );

      expect(response.isSuccess, isTrue);
      expect(response.executedTools, [TKPIQueryTool.toolName]);
      expect(response.data, isNotEmpty);
    });

    test('FoodRecognitionTool rejects empty image bytes cleanly', () async {
      final response =
          await orchestrator.execute<FoodRecognitionInput, List<DetectionItem>>(
            AgentRequest(
              intent: AgentIntent.foodRecognition,
              input: FoodRecognitionInput(imageBytes: Uint8List(0)),
            ),
          );

      expect(response.isSuccess, isFalse);
      expect(response.status, AgentExecutionStatus.invalidInput);
    });

    test('Unregistered / cloud-only intent returns modelUnavailable offline', () async {
      final response =
          await orchestrator.execute<TkpiQueryInput, dynamic>(
            const AgentRequest(
              intent: AgentIntent.generalNutritionQa,
              input: TkpiQueryInput(query: 'Menu diet'),
            ),
          );

      expect(response.isSuccess, isFalse);
      expect(response.status, AgentExecutionStatus.modelUnavailable);
      expect(response.error?.code, 'TOOL_NOT_REGISTERED');
    });
  });
}
