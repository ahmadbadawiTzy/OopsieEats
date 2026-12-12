import 'package:oopsieeats/core/storage/media_storage_gateway.dart';
import 'package:oopsieeats/features/meal_history/domain/entities/meal_entities.dart';
import 'package:oopsieeats/features/nutrition/data/models/nutrition_models.dart';

/// Data-layer DTOs & JSON/Firestore mappers for Meal records.
class MealItemModel {
  final int id;
  final int foodId;
  final String foodName;
  final double portionGrams;
  final double caloriesKcal;
  final double proteinG;
  final double carbsG;
  final double fatG;
  final String source;
  final double? detectionConfidence;

  const MealItemModel({
    required this.id,
    required this.foodId,
    required this.foodName,
    required this.portionGrams,
    required this.caloriesKcal,
    required this.proteinG,
    required this.carbsG,
    required this.fatG,
    required this.source,
    this.detectionConfidence,
  });

  factory MealItemModel.fromJson(Map<String, dynamic> json) {
    return MealItemModel(
      id: (json['id'] as num).toInt(),
      foodId: (json['food_id'] as num).toInt(),
      foodName: json['food_name'] as String,
      portionGrams: (json['portion_grams'] as num).toDouble(),
      caloriesKcal: (json['calories_kcal'] as num).toDouble(),
      proteinG: (json['protein_g'] as num).toDouble(),
      carbsG: (json['carbs_g'] as num).toDouble(),
      fatG: (json['fat_g'] as num).toDouble(),
      source: json['source'] as String,
      detectionConfidence: json['detection_confidence'] != null
          ? (json['detection_confidence'] as num).toDouble()
          : null,
    );
  }

  factory MealItemModel.fromEntity(MealItem entity) => MealItemModel(
    id: entity.id,
    foodId: entity.foodId,
    foodName: entity.foodName,
    portionGrams: entity.portionGrams,
    caloriesKcal: entity.caloriesKcal,
    proteinG: entity.proteinG,
    carbsG: entity.carbsG,
    fatG: entity.fatG,
    source: entity.source,
    detectionConfidence: entity.detectionConfidence,
  );

  MealItem toEntity() => MealItem(
    id: id,
    foodId: foodId,
    foodName: foodName,
    portionGrams: portionGrams,
    caloriesKcal: caloriesKcal,
    proteinG: proteinG,
    carbsG: carbsG,
    fatG: fatG,
    source: source,
    detectionConfidence: detectionConfidence,
  );

  Map<String, dynamic> toJson() => {
    'id': id,
    'food_id': foodId,
    'food_name': foodName,
    'portion_grams': portionGrams,
    'calories_kcal': caloriesKcal,
    'protein_g': proteinG,
    'carbs_g': carbsG,
    'fat_g': fatG,
    'source': source,
    if (detectionConfidence != null) 'detection_confidence': detectionConfidence,
  };
}

class MealImageMetadataModel {
  final String provider;
  final String bucket;
  final String path;
  final String? mimeType;
  final int? sizeBytes;
  final int? width;
  final int? height;

  const MealImageMetadataModel({
    this.provider = 'supabase',
    this.bucket = 'food-history-images',
    required this.path,
    this.mimeType,
    this.sizeBytes,
    this.width,
    this.height,
  });

  factory MealImageMetadataModel.fromJson(Map<String, dynamic> json) {
    return MealImageMetadataModel(
      provider: json['provider'] as String? ?? 'supabase',
      bucket: json['bucket'] as String? ?? 'food-history-images',
      path: json['path'] as String? ?? '',
      mimeType: json['mime_type'] as String?,
      sizeBytes: (json['size_bytes'] as num?)?.toInt(),
      width: (json['width'] as num?)?.toInt(),
      height: (json['height'] as num?)?.toInt(),
    );
  }

  factory MealImageMetadataModel.fromEntity(MealImageMetadata entity) =>
      MealImageMetadataModel(
        provider: entity.provider,
        bucket: entity.bucket,
        path: entity.path,
        mimeType: entity.mimeType,
        sizeBytes: entity.sizeBytes,
        width: entity.width,
        height: entity.height,
      );

  factory MealImageMetadataModel.fromUploadedInfo(UploadedMediaInfo info) =>
      MealImageMetadataModel(
        provider: info.provider,
        bucket: info.bucket,
        path: info.path,
        mimeType: info.mimeType,
        sizeBytes: info.sizeBytes,
        width: info.width,
        height: info.height,
      );

  MealImageMetadata toEntity() => MealImageMetadata(
    provider: provider,
    bucket: bucket,
    path: path,
    mimeType: mimeType,
    sizeBytes: sizeBytes,
    width: width,
    height: height,
  );

  Map<String, dynamic> toJson() => {
    'provider': provider,
    'bucket': bucket,
    'path': path,
    if (mimeType != null) 'mime_type': mimeType,
    if (sizeBytes != null) 'size_bytes': sizeBytes,
    if (width != null) 'width': width,
    if (height != null) 'height': height,
  };
}

class MealRecordModel {
  final int id;
  final String mealType;
  final String consumedAt;
  final String consumedDate;
  final List<MealItemModel> items;
  final MealNutritionTotalsModel totals;
  final String createdAt;
  final MealImageMetadataModel? image;

  const MealRecordModel({
    required this.id,
    required this.mealType,
    required this.consumedAt,
    required this.consumedDate,
    required this.items,
    required this.totals,
    required this.createdAt,
    this.image,
  });

  factory MealRecordModel.fromJson(Map<String, dynamic> json) {
    return MealRecordModel(
      id: (json['id'] as num).toInt(),
      mealType: json['meal_type'] as String,
      consumedAt: json['consumed_at'] as String,
      consumedDate: json['consumed_date'] as String,
      items: json['items'] != null
          ? (json['items'] as List)
                .map(
                  (item) => MealItemModel.fromJson(
                    Map<String, dynamic>.from(item as Map),
                  ),
                )
                .toList()
          : const [],
      totals: MealNutritionTotalsModel.fromJson(
        Map<String, dynamic>.from(json['totals'] as Map),
      ),
      createdAt: json['created_at'] as String? ?? '',
      image: json['image'] != null
          ? MealImageMetadataModel.fromJson(
              Map<String, dynamic>.from(json['image'] as Map),
            )
          : null,
    );
  }

  factory MealRecordModel.fromEntity(MealRecord entity) => MealRecordModel(
    id: entity.id,
    mealType: entity.mealType,
    consumedAt: entity.consumedAt,
    consumedDate: entity.consumedDate,
    items: entity.items.map(MealItemModel.fromEntity).toList(),
    totals: MealNutritionTotalsModel.fromEntity(entity.totals),
    createdAt: entity.createdAt,
    image: entity.image != null
        ? MealImageMetadataModel.fromEntity(entity.image!)
        : null,
  );

  MealRecord toEntity() => MealRecord(
    id: id,
    mealType: mealType,
    consumedAt: consumedAt,
    consumedDate: consumedDate,
    items: items.map((i) => i.toEntity()).toList(),
    totals: totals.toEntity(),
    createdAt: createdAt,
    image: image?.toEntity(),
  );

  Map<String, dynamic> toJson() => {
    'id': id,
    'meal_type': mealType,
    'consumed_at': consumedAt,
    'consumed_date': consumedDate,
    'items': items.map((i) => i.toJson()).toList(),
    'totals': totals.toJson(),
    'created_at': createdAt,
    if (image != null) 'image': image!.toJson(),
  };
}
