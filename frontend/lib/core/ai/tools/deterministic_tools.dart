import 'dart:typed_data';

import 'package:oopsieeats/core/ai/agent_contracts.dart';
import 'package:oopsieeats/core/ai/agent_tool.dart';
import 'package:oopsieeats/core/error_handler.dart';
import 'package:oopsieeats/core/nutrition_calculator.dart';
import 'package:oopsieeats/data/models/food.dart';
import 'package:oopsieeats/data/repositories/food_repository.dart';

// ---------------------------------------------------------------------------
// 1. FoodRecognitionTool (On-Device 29-Class YOLO + TKPI Mapping)
// ---------------------------------------------------------------------------

class FoodRecognitionInput extends ToolInput {
  final Uint8List imageBytes;
  final int maxBytes;

  const FoodRecognitionInput({
    required this.imageBytes,
    this.maxBytes = 10 * 1024 * 1024,
  });

  @override
  String? validate() {
    if (imageBytes.isEmpty) {
      return 'Data gambar tidak boleh kosong.';
    }
    if (imageBytes.length > maxBytes) {
      return 'Ukuran gambar melebihi batas maksimum.';
    }
    return null;
  }
}

class FoodRecognitionTool
    implements AgentTool<FoodRecognitionInput, List<DetectionItem>> {
  static const String toolName = 'food_recognition';

  final FoodRepository _foodRepository;

  const FoodRecognitionTool(this._foodRepository);

  @override
  String get name => toolName;

  @override
  ToolPermission get permission => ToolPermission.localOnly;

  @override
  Future<ToolResult<List<DetectionItem>>> execute(
    FoodRecognitionInput input,
  ) async {
    final validationError = input.validate();
    if (validationError != null) {
      return ToolResult.failure(
        status: AgentExecutionStatus.invalidInput,
        error: AgentError(code: 'INVALID_INPUT', message: validationError),
      );
    }

    try {
      final detections = await _foodRepository.detectFood(input.imageBytes);
      if (detections.isEmpty) {
        return ToolResult.success(detections);
      }

      final hasUnmapped = detections.any((d) => d.status != 'mapped');
      if (hasUnmapped) {
        return ToolResult.partial(
          detections,
          error: const AgentError(
            code: 'PARTIAL_TKPI_MAPPING',
            message: 'Sebagian makanan terdeteksi belum memiliki data nutrisi TKPI.',
          ),
        );
      }

      final allLowConfidence = detections.every((d) => d.lowConfidence);
      if (allLowConfidence) {
        return ToolResult.lowConfidence(detections);
      }

      return ToolResult.success(detections);
    } on FormatException {
      return ToolResult.failure(
        status: AgentExecutionStatus.invalidInput,
        error: const AgentError(
          code: 'INVALID_IMAGE',
          message: 'Format gambar tidak valid atau rusak.',
        ),
      );
    } on StateError {
      return ToolResult.failure(
        status: AgentExecutionStatus.modelUnavailable,
        error: const AgentError(
          code: 'MODEL_UNAVAILABLE',
          message: 'Model deteksi makanan di perangkat belum siap.',
        ),
      );
    } on ApiException catch (e) {
      final status = e.code == 'MODEL_UNAVAILABLE'
          ? AgentExecutionStatus.modelUnavailable
          : AgentExecutionStatus.toolFailure;
      return ToolResult.failure(
        status: status,
        error: AgentError(code: e.code, message: e.friendlyMessage),
      );
    } catch (_) {
      return ToolResult.failure(
        status: AgentExecutionStatus.toolFailure,
        error: const AgentError(
          code: 'INFERENCE_FAILED',
          message: 'Gagal memproses deteksi makanan.',
        ),
      );
    }
  }
}

// ---------------------------------------------------------------------------
// 2. TKPIQueryTool (Local-First TKPI / Seed Food Lookup)
// ---------------------------------------------------------------------------

class TkpiQueryInput extends ToolInput {
  final String query;
  final int limit;

  const TkpiQueryInput({required this.query, this.limit = 10});

  @override
  String? validate() {
    if (query.trim().isEmpty) {
      return 'Kata kunci pencarian makanan tidak boleh kosong.';
    }
    if (limit <= 0 || limit > 50) {
      return 'Batas hasil pencarian harus antara 1 hingga 50.';
    }
    return null;
  }
}

class TKPIQueryTool implements AgentTool<TkpiQueryInput, List<FoodItem>> {
  static const String toolName = 'tkpi_query';

  final FoodRepository _foodRepository;

  const TKPIQueryTool(this._foodRepository);

  @override
  String get name => toolName;

  @override
  ToolPermission get permission => ToolPermission.localOnly;

  @override
  Future<ToolResult<List<FoodItem>>> execute(TkpiQueryInput input) async {
    final validationError = input.validate();
    if (validationError != null) {
      return ToolResult.failure(
        status: AgentExecutionStatus.invalidInput,
        error: AgentError(code: 'INVALID_INPUT', message: validationError),
      );
    }

    try {
      final items = await _foodRepository.searchFoods(
        query: input.query.trim(),
        pageSize: input.limit,
      );
      return ToolResult.success(items);
    } on ApiException catch (e) {
      return ToolResult.failure(
        status: AgentExecutionStatus.toolFailure,
        error: AgentError(code: e.code, message: e.friendlyMessage),
      );
    } catch (_) {
      return ToolResult.failure(
        status: AgentExecutionStatus.toolFailure,
        error: const AgentError(
          code: 'TKPI_LOOKUP_FAILED',
          message: 'Gagal mencari data nutrisi TKPI.',
        ),
      );
    }
  }
}

// ---------------------------------------------------------------------------
// 3. NutritionLookupTool (Deterministic Portion Nutrition Calculator)
// ---------------------------------------------------------------------------

class NutritionCalculationInput extends ToolInput {
  final double caloriesPer100g;
  final double proteinPer100g;
  final double carbsPer100g;
  final double fatPer100g;
  final double portionGrams;

  const NutritionCalculationInput({
    required this.caloriesPer100g,
    required this.proteinPer100g,
    required this.carbsPer100g,
    required this.fatPer100g,
    required this.portionGrams,
  });

  @override
  String? validate() {
    if (portionGrams <= 0 || portionGrams > 5000) {
      return 'Berat porsi harus lebih dari 0g dan maksimal 5000g.';
    }
    if (caloriesPer100g < 0 ||
        proteinPer100g < 0 ||
        carbsPer100g < 0 ||
        fatPer100g < 0) {
      return 'Nilai nutrisi tidak boleh negatif.';
    }
    return null;
  }
}

class NutritionLookupTool
    implements AgentTool<NutritionCalculationInput, Map<String, double>> {
  static const String toolName = 'nutrition_lookup';

  const NutritionLookupTool();

  @override
  String get name => toolName;

  @override
  ToolPermission get permission => ToolPermission.localOnly;

  @override
  Future<ToolResult<Map<String, double>>> execute(
    NutritionCalculationInput input,
  ) async {
    final validationError = input.validate();
    if (validationError != null) {
      return ToolResult.failure(
        status: AgentExecutionStatus.invalidInput,
        error: AgentError(code: 'INVALID_INPUT', message: validationError),
      );
    }

    final result = NutritionCalculator.calculatePortionNutrition(
      caloriesPer100g: input.caloriesPer100g,
      proteinPer100g: input.proteinPer100g,
      carbsPer100g: input.carbsPer100g,
      fatPer100g: input.fatPer100g,
      portionGrams: input.portionGrams,
    );
    return ToolResult.success(result);
  }
}
