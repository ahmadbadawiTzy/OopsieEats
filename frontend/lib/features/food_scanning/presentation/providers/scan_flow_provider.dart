import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:oopsieeats/core/errors/error_mapper.dart';
import 'package:oopsieeats/features/food_scanning/domain/entities/food_entities.dart';
import 'package:oopsieeats/features/food_scanning/domain/repositories/food_repository_contract.dart';
import 'package:oopsieeats/features/food_scanning/domain/usecases/food_scanning_usecases.dart';
import 'package:oopsieeats/features/meal_history/domain/entities/meal_entities.dart';
import 'package:oopsieeats/features/meal_history/domain/repositories/meal_repository_contract.dart';

export 'package:oopsieeats/features/food_scanning/domain/entities/food_entities.dart'
    show ConfirmedFoodItem;

/// Clean Architecture Presentation Provider for the Food Scanning → Confirmation
/// → Portion Input → Save Meal flow.
///
/// Zero direct imports of Firebase, Supabase, or concrete data sources.
/// All recognition, catalog search, validation, image upload, and rollback
/// execute strictly through Domain UseCases.
class ScanFlowProvider extends ChangeNotifier {
  final ScanFoodUseCase _scanFood;
  final SearchFoodsUseCase _searchFoods;
  final SubmitScannedMealUseCase _submitScannedMeal;
  final ImagePicker _picker;

  File? _imageFile;
  Uint8List? _imageBytes;
  bool _isProcessing = false;
  String? _errorMessage;
  List<ConfirmedFoodItem> _confirmedItems = [];
  List<DetectionItem> _rawDetections = [];
  String _mealType = 'lunch';
  MealRecord? _savedMealRecord;

  ScanFlowProvider({
    IFoodRepository? foodRepository,
    IMealRepository? mealRepository,
    ScanFoodUseCase? scanFood,
    SearchFoodsUseCase? searchFoods,
    SubmitScannedMealUseCase? submitScannedMeal,
    ImagePicker? picker,
  }) : assert(
         (scanFood != null && searchFoods != null) || foodRepository != null,
         'Provide either ScanFoodUseCase/SearchFoodsUseCase or IFoodRepository',
       ),
       assert(
         submitScannedMeal != null || mealRepository != null,
         'Provide either SubmitScannedMealUseCase or IMealRepository',
       ),
       _scanFood = scanFood ?? ScanFoodUseCase(foodRepository!),
       _searchFoods = searchFoods ?? SearchFoodsUseCase(foodRepository!),
       _submitScannedMeal =
           submitScannedMeal ?? SubmitScannedMealUseCase(mealRepository!),
       _picker = picker ?? ImagePicker() {
    _suggestDefaultMealType();
  }

  File? get imageFile => _imageFile;
  Uint8List? get imageBytes => _imageBytes;
  bool get isProcessing => _isProcessing;
  String? get errorMessage => _errorMessage;
  List<ConfirmedFoodItem> get confirmedItems => _confirmedItems;
  List<DetectionItem> get rawDetections => _rawDetections;
  String get mealType => _mealType;
  MealRecord? get savedMealRecord => _savedMealRecord;

  double get totalEstimatedCalories =>
      _confirmedItems.fold(0.0, (acc, item) => acc + item.estimatedCalories);

  double get totalEstimatedProtein =>
      _confirmedItems.fold(0.0, (acc, item) => acc + item.estimatedProtein);

  double get totalEstimatedCarbs =>
      _confirmedItems.fold(0.0, (acc, item) => acc + item.estimatedCarbs);

  double get totalEstimatedFat =>
      _confirmedItems.fold(0.0, (acc, item) => acc + item.estimatedFat);

  void _suggestDefaultMealType() {
    final hour = DateTime.now().hour;
    if (hour >= 5 && hour < 11) {
      _mealType = 'breakfast';
    } else if (hour >= 11 && hour < 16) {
      _mealType = 'lunch';
    } else if (hour >= 16 && hour < 21) {
      _mealType = 'dinner';
    } else {
      _mealType = 'snack';
    }
  }

  void setMealType(String type) {
    _mealType = type;
    notifyListeners();
  }

  /// Searches the TKPI/Firestore food catalog via [SearchFoodsUseCase] so
  /// [FoodSearchModal] never touches any repository directly.
  Future<({List<FoodItem> items, String? error})> searchFoods({
    String? query,
    int page = 1,
    int pageSize = 20,
  }) async {
    final result = await _searchFoods(
      query: query,
      page: page,
      pageSize: pageSize,
    );
    return result.fold(
      onFailure: (failure) => (items: const <FoodItem>[], error: failure.userMessage),
      onSuccess: (items) => (items: items, error: null),
    );
  }

  Future<bool> pickAndScanImage(ImageSource source) async {
    _errorMessage = null;
    try {
      XFile? picked = await _picker.pickImage(
        source: source,
        maxWidth: 1280,
        maxHeight: 1280,
        imageQuality: 85,
      );

      if (picked == null &&
          !kIsWeb &&
          defaultTargetPlatform == TargetPlatform.android) {
        final LostDataResponse lostData = await _picker.retrieveLostData();
        if (!lostData.isEmpty && lostData.file != null) {
          picked = lostData.file;
        }
      }

      if (picked == null) return false;

      final bytes = await picked.readAsBytes();
      _imageBytes = bytes;
      if (!kIsWeb) {
        _imageFile = File(picked.path);
      }
      _isProcessing = true;
      _confirmedItems = [];
      _rawDetections = [];
      _savedMealRecord = null;
      notifyListeners();

      final result = await _scanFood(bytes);
      final ok = result.fold<bool>(
        onFailure: (failure) {
          _errorMessage = failure.userMessage;
          return false;
        },
        onSuccess: (detections) {
          _rawDetections = detections;
          _confirmedItems = detections.map((d) {
            return ConfirmedFoodItem(
              foodId: d.foodId,
              foodName: d.displayName,
              portionGrams: 0.0,
              source: 'detected',
              detectionConfidence: d.confidence,
              lowConfidence: d.lowConfidence,
              boundingBox: d.boundingBox,
              status: d.status,
              error: d.error,
              caloriesPer100g: d.caloriesPer100g,
              proteinPer100g: d.proteinPer100g,
              carbsPer100g: d.carbsPer100g,
              fatPer100g: d.fatPer100g,
              hasNutritionData: d.hasNutritionData,
            );
          }).toList();
          return true;
        },
      );
      return ok;
    } on PlatformException catch (e) {
      if (e.code == 'camera_access_denied') {
        _errorMessage =
            'Akses kamera ditolak. Silakan izinkan akses kamera pada Pengaturan perangkat untuk memindai makanan.';
      } else {
        _errorMessage = ErrorMapper.sanitizeMessage(
          e.message,
          fallback: 'Gagal mengakses kamera atau galeri. Silakan coba lagi.',
        );
      }
      return false;
    } catch (_) {
      _errorMessage = 'Gagal memproses gambar makanan. Silakan coba lagi.';
      return false;
    } finally {
      _isProcessing = false;
      notifyListeners();
    }
  }

  void removeItem(int index) {
    if (index >= 0 && index < _confirmedItems.length) {
      _confirmedItems.removeAt(index);
      notifyListeners();
    }
  }

  void replaceItem(int index, FoodItem newFood) {
    if (index >= 0 && index < _confirmedItems.length) {
      final old = _confirmedItems[index];
      _confirmedItems[index] = ConfirmedFoodItem(
        foodId: newFood.id,
        foodName: newFood.name,
        portionGrams: old.portionGrams,
        source: 'corrected',
        detectionConfidence: old.detectionConfidence,
        lowConfidence: false,
        boundingBox: old.boundingBox,
        status: 'mapped',
        error: null,
        caloriesPer100g: newFood.caloriesKcalPer100g,
        proteinPer100g: newFood.proteinGPer100g,
        carbsPer100g: newFood.carbsGPer100g,
        fatPer100g: newFood.fatGPer100g,
        hasNutritionData: newFood.hasNutritionData,
      );
      notifyListeners();
    }
  }

  void addManualItem(FoodItem newFood) {
    _confirmedItems.add(
      ConfirmedFoodItem(
        foodId: newFood.id,
        foodName: newFood.name,
        portionGrams: 0.0,
        source: 'manual',
        detectionConfidence: null,
        lowConfidence: false,
        status: 'mapped',
        caloriesPer100g: newFood.caloriesKcalPer100g,
        proteinPer100g: newFood.proteinGPer100g,
        carbsPer100g: newFood.carbsGPer100g,
        fatPer100g: newFood.fatGPer100g,
        hasNutritionData: newFood.hasNutritionData,
      ),
    );
    notifyListeners();
  }

  void updatePortion(int index, double grams) {
    if (index >= 0 && index < _confirmedItems.length) {
      _confirmedItems[index].portionGrams = grams;
      notifyListeners();
    }
  }

  bool validatePortions() =>
      _submitScannedMeal.validateItems(_confirmedItems) == null;

  Future<bool> submitMeal() async {
    if (_isProcessing) return false;

    final validationFailure = _submitScannedMeal.validateItems(_confirmedItems);
    if (validationFailure != null) {
      _errorMessage = validationFailure.userMessage;
      notifyListeners();
      return false;
    }

    _isProcessing = true;
    _errorMessage = null;
    notifyListeners();

    try {
      // Recover image bytes from local file if evicted under low-memory pressure
      if (_imageBytes == null && _imageFile != null) {
        try {
          if (await _imageFile!.exists()) {
            _imageBytes = await _imageFile!.readAsBytes();
          }
        } catch (_) {}
      }

      final result = await _submitScannedMeal(
        mealType: _mealType,
        confirmedItems: List<ConfirmedFoodItem>.from(_confirmedItems),
        imageBytes: _imageBytes,
      );

      final ok = result.fold<bool>(
        onFailure: (failure) {
          _errorMessage = failure.userMessage;
          return false;
        },
        onSuccess: (record) {
          _savedMealRecord = record;
          return true;
        },
      );
      return ok;
    } catch (_) {
      _errorMessage = 'Gagal menyimpan catatan makan ke server.';
      return false;
    } finally {
      _isProcessing = false;
      notifyListeners();
    }
  }

  void reset() {
    _imageFile = null;
    _imageBytes = null;
    _isProcessing = false;
    _errorMessage = null;
    _confirmedItems = [];
    _rawDetections = [];
    _savedMealRecord = null;
    _suggestDefaultMealType();
    notifyListeners();
  }

  @visibleForTesting
  void setImageBytesForTesting(Uint8List? bytes) {
    _imageBytes = bytes;
  }

  @visibleForTesting
  void setImageFileForTesting(File? file) {
    _imageFile = file;
  }
}
