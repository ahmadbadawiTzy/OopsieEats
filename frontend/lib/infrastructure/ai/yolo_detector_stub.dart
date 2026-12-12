import 'dart:typed_data';

import 'package:oopsieeats/features/food_scanning/data/models/food_models.dart';
import 'package:oopsieeats/features/food_scanning/domain/entities/food_entities.dart';

class RawDetection {
  final int classId;
  final String className;
  final double confidence;
  final BoundingBox boundingBox;

  const RawDetection({
    required this.classId,
    required this.className,
    required this.confidence,
    required this.boundingBox,
  });

  Map<String, dynamic> toJson() {
    final bboxMap = BoundingBoxModel.fromEntity(boundingBox).toJson();
    return {
      'class_id': classId,
      'class_name': className,
      'confidence': confidence,
      'bbox': bboxMap,
      'bounding_box': bboxMap,
    };
  }
}

class YoloDetector {
  static const int inputSize = 640;
  static const int numAnchors = 8400;
  static const int numClasses = 29;

  static const List<String> defaultClasses = [
    'Apple',
    'Ayam Goreng',
    'Bakso',
    'Banana',
    'Burger',
    'Capcay',
    'Chocolate Chip Cookie',
    'Donat',
    'Ikan Goreng',
    'Kentang Goreng',
    'Kiwi',
    'Mie Goreng',
    'Nasi Goreng',
    'Nasi Putih',
    'Nugget',
    'Pempek',
    'Pineapples',
    'Pizza',
    'Rendang Sapi',
    'Sate',
    'Spaghetti',
    'Steak',
    'Strawberry',
    'Tahu Goreng',
    'Telur Goreng',
    'Telur Rebus',
    'Tempe Goreng',
    'Terong Balado',
    'Tumis Kangkung',
  ];

  bool get isAvailable => false;
  List<String> get labels => defaultClasses;

  Future<void> initialize({
    String modelAssetPath = 'assets/models/best.tflite',
    String labelsAssetPath = 'assets/models/classes.txt',
    int? numThreads,
  }) async {}

  Future<List<RawDetection>> detect(
    dynamic imageFile, {
    double confidenceThreshold = 0.15,
    double iouThreshold = 0.45,
  }) async {
    return [];
  }

  Future<List<RawDetection>> detectFromBytes(
    Uint8List imageBytes, {
    double confidenceThreshold = 0.15,
    double iouThreshold = 0.45,
  }) async {
    return [];
  }

  void close() {}
}
