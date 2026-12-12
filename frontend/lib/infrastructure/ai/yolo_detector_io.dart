import 'dart:async';
import 'dart:io';
import 'dart:isolate';
import 'dart:math';
import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:image/image.dart' as img;
import 'package:tflite_flutter/tflite_flutter.dart';
import 'package:oopsieeats/features/food_scanning/data/models/food_models.dart';
import 'package:oopsieeats/features/food_scanning/domain/entities/food_entities.dart';

/// Deterministic aspect-ratio-preserving letterbox transform for YOLO models.
/// Maintains 1:1 compatibility for square inputs while eliminating aspect-ratio
/// distortion for portrait/landscape camera photos (4:3, 16:9).
class YoloLetterboxTransform {
  final int origWidth;
  final int origHeight;
  final int targetSize;
  final double scale;
  final int resizedWidth;
  final int resizedHeight;
  final int padLeft;
  final int padTop;

  const YoloLetterboxTransform({
    required this.origWidth,
    required this.origHeight,
    required this.targetSize,
    required this.scale,
    required this.resizedWidth,
    required this.resizedHeight,
    required this.padLeft,
    required this.padTop,
  });

  factory YoloLetterboxTransform.compute(
    int origWidth,
    int origHeight, {
    int targetSize = YoloDetector.inputSize,
  }) {
    if (origWidth <= 0 || origHeight <= 0) {
      throw ArgumentError('Image dimensions must be positive.');
    }
    final scale = min(targetSize / origWidth, targetSize / origHeight);
    final resizedWidth = (origWidth * scale).round().clamp(1, targetSize);
    final resizedHeight = (origHeight * scale).round().clamp(1, targetSize);
    final padLeft = (targetSize - resizedWidth) ~/ 2;
    final padTop = (targetSize - resizedHeight) ~/ 2;

    return YoloLetterboxTransform(
      origWidth: origWidth,
      origHeight: origHeight,
      targetSize: targetSize,
      scale: scale,
      resizedWidth: resizedWidth,
      resizedHeight: resizedHeight,
      padLeft: padLeft,
      padTop: padTop,
    );
  }

  /// Maps normalized YOLO output coordinates (cx, cy, w, h in 0..1 on the
  /// letterboxed canvas) back to original image pixel coordinates.
  BoundingBox mapNormalizedBoxToOriginal(
    double cx,
    double cy,
    double w,
    double h,
  ) {
    final cxCanvas = cx * targetSize;
    final cyCanvas = cy * targetSize;
    final wCanvas = w * targetSize;
    final hCanvas = h * targetSize;

    final x1 = ((cxCanvas - (wCanvas / 2.0) - padLeft) / scale)
        .clamp(0.0, origWidth.toDouble());
    final y1 = ((cyCanvas - (hCanvas / 2.0) - padTop) / scale)
        .clamp(0.0, origHeight.toDouble());
    final x2 = ((cxCanvas + (wCanvas / 2.0) - padLeft) / scale)
        .clamp(0.0, origWidth.toDouble());
    final y2 = ((cyCanvas + (hCanvas / 2.0) - padTop) / scale)
        .clamp(0.0, origHeight.toDouble());

    return BoundingBox(
      x1: x1.toInt(),
      y1: y1.toInt(),
      x2: x2.toInt(),
      y2: y2.toInt(),
    );
  }
}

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

class _InferenceParams {
  final Uint8List imageBytes;
  final int interpreterAddress;
  final List<String> labels;
  final double confidenceThreshold;
  final double iouThreshold;

  const _InferenceParams({
    required this.imageBytes,
    required this.interpreterAddress,
    required this.labels,
    required this.confidenceThreshold,
    required this.iouThreshold,
  });
}

/// Standalone top-level function executed inside background isolate.
/// Handles decoding, aspect-ratio-preserving letterboxing, flat Float32List
/// tensor creation, inference, inverse coordinate mapping, and NMS
/// completely off the main thread with zero nested Dart List allocations.
List<RawDetection> _runInferencePipeline(_InferenceParams params) {
  img.Image? decoded = img.decodeImage(params.imageBytes);
  if (decoded == null) {
    throw const FormatException('Gambar tidak valid atau rusak.');
  }

  // Handle EXIF orientation
  decoded = img.bakeOrientation(decoded);
  final transform = YoloLetterboxTransform.compute(
    decoded.width,
    decoded.height,
    targetSize: YoloDetector.inputSize,
  );

  // Aspect-ratio-preserving resize
  final resized = img.copyResize(
    decoded,
    width: transform.resizedWidth,
    height: transform.resizedHeight,
    interpolation: img.Interpolation.linear,
  );

  // Flat NCHW Float32List buffer: [1, 3, 640, 640] filled with YOLO pad value (114/255)
  const int size = YoloDetector.inputSize;
  const int planeSize = size * size;
  const double padValue = 114.0 / 255.0;
  final inputBuffer = Float32List(3 * planeSize);
  inputBuffer.fillRange(0, inputBuffer.length, padValue);

  final int padLeft = transform.padLeft;
  final int padTop = transform.padTop;
  final int resW = transform.resizedWidth;
  final int resH = transform.resizedHeight;
  const double inv255 = 1.0 / 255.0;

  for (int y = 0; y < resH; y++) {
    final int rowBase = (padTop + y) * size + padLeft;
    for (int x = 0; x < resW; x++) {
      final pixel = resized.getPixel(x, y);
      final int idx = rowBase + x;
      // Channels first (NCHW): 0=R, 1=G, 2=B, normalized 0.0 to 1.0
      inputBuffer[idx] = pixel.r * inv255;
      inputBuffer[planeSize + idx] = pixel.g * inv255;
      inputBuffer[2 * planeSize + idx] = pixel.b * inv255;
    }
  }

  // Flat output Float32List buffer: [1, 33, 8400]
  // 33 = 4 (cx, cy, w, h) + 29 class scores
  const int numChannels = 4 + YoloDetector.numClasses;
  const int numAnchors = YoloDetector.numAnchors;
  final outputBuffer = Float32List(numChannels * numAnchors);

  final interpreter = Interpreter.fromAddress(
    params.interpreterAddress,
    allocated: true,
  );
  interpreter.run(inputBuffer.buffer, outputBuffer.buffer);

  // Flat stride indexing directly on Float32List (zero nested List allocations)
  const int cyOffset = numAnchors;
  const int wOffset = 2 * numAnchors;
  const int hOffset = 3 * numAnchors;

  final List<_CandidateBox> candidates = [];

  for (int i = 0; i < numAnchors; i++) {
    double maxScore = -1.0;
    int bestClassId = -1;

    for (int c = 0; c < YoloDetector.numClasses; c++) {
      final score = outputBuffer[(4 + c) * numAnchors + i];
      if (score > maxScore) {
        maxScore = score;
        bestClassId = c;
      }
    }

    if (maxScore >= params.confidenceThreshold && bestClassId >= 0) {
      final cx = outputBuffer[i];
      final cy = outputBuffer[cyOffset + i];
      final w = outputBuffer[wOffset + i];
      final h = outputBuffer[hOffset + i];

      final bbox = transform.mapNormalizedBoxToOriginal(cx, cy, w, h);

      final className = bestClassId < params.labels.length
          ? params.labels[bestClassId]
          : 'Class_$bestClassId';

      candidates.add(
        _CandidateBox(
          classId: bestClassId,
          className: className,
          confidence: maxScore,
          x1: bbox.x1,
          y1: bbox.y1,
          x2: bbox.x2,
          y2: bbox.y2,
        ),
      );
    }
  }

  // Apply Non-Maximum Suppression (NMS)
  final suppressed = _nonMaximumSuppression(candidates, params.iouThreshold);

  return suppressed.map((c) {
    return RawDetection(
      classId: c.classId,
      className: c.className,
      confidence: double.parse(c.confidence.toStringAsFixed(4)),
      boundingBox: BoundingBox(x1: c.x1, y1: c.y1, x2: c.x2, y2: c.y2),
    );
  }).toList();
}

List<_CandidateBox> _nonMaximumSuppression(
  List<_CandidateBox> boxes,
  double iouThreshold,
) {
  if (boxes.isEmpty) return [];

  // Sort descending by confidence
  boxes.sort((a, b) => b.confidence.compareTo(a.confidence));

  final List<_CandidateBox> selected = [];

  for (final box in boxes) {
    bool keep = true;
    for (final prev in selected) {
      if (prev.classId == box.classId) {
        final iou = _calculateIoU(box, prev);
        if (iou > iouThreshold) {
          keep = false;
          break;
        }
      }
    }
    if (keep) {
      selected.add(box);
    }
  }

  return selected;
}

double _calculateIoU(_CandidateBox a, _CandidateBox b) {
  final x1 = max(a.x1, b.x1);
  final y1 = max(a.y1, b.y1);
  final x2 = min(a.x2, b.x2);
  final y2 = min(a.y2, b.y2);

  final intersectionArea = max(0, x2 - x1) * max(0, y2 - y1);
  final areaA = (a.x2 - a.x1) * (a.y2 - a.y1);
  final areaB = (b.x2 - b.x1) * (b.y2 - b.y1);
  final unionArea = areaA + areaB - intersectionArea;

  if (unionArea <= 0) return 0.0;
  return intersectionArea / unionArea;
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

  Interpreter? _interpreter;
  List<String> _labels = defaultClasses;
  bool _isInitialized = false;
  bool _isClosing = false;
  Future<void>? _initFuture;
  Future<void> _inferenceQueue = Future<void>.value();
  int _inFlightInferences = 0;

  bool get isAvailable => _isInitialized && !_isClosing && _interpreter != null;
  List<String> get labels => _labels;

  Future<void> initialize({
    String modelAssetPath = 'assets/models/best.tflite',
    String labelsAssetPath = 'assets/models/classes.txt',
    int? numThreads,
  }) {
    if (_isInitialized && !_isClosing && _interpreter != null) {
      return Future<void>.value();
    }
    final existing = _initFuture;
    if (existing != null) {
      return existing;
    }

    final future = _initializeInternal(
      modelAssetPath: modelAssetPath,
      labelsAssetPath: labelsAssetPath,
      numThreads: numThreads,
    );
    _initFuture = future;
    return future.whenComplete(() {
      if (identical(_initFuture, future)) {
        _initFuture = null;
      }
    });
  }

  Future<void> _initializeInternal({
    required String modelAssetPath,
    required String labelsAssetPath,
    int? numThreads,
  }) async {
    _isClosing = false;
    final threads = numThreads ?? (Platform.numberOfProcessors >= 4 ? 4 : 2);

    try {
      // 1. Load labels
      try {
        final labelsContent = await rootBundle.loadString(labelsAssetPath);
        final parsed = labelsContent
            .split('\n')
            .map((s) => s.trim())
            .where((s) => s.isNotEmpty)
            .toList();
        if (parsed.length == numClasses) {
          _labels = parsed;
        }
      } catch (_) {
        // Fallback to local file in test/headless environments
        final localFile = File(labelsAssetPath);
        if (localFile.existsSync()) {
          final lines = localFile
              .readAsLinesSync()
              .map((s) => s.trim())
              .where((s) => s.isNotEmpty)
              .toList();
          if (lines.length == numClasses) {
            _labels = lines;
          }
        }
      }

      // 2. Load Interpreter
      final options = InterpreterOptions()..threads = threads;
      Interpreter? loadedInterpreter;
      try {
        loadedInterpreter = await Interpreter.fromAsset(
          modelAssetPath,
          options: options,
        );
      } catch (_) {
        // Fallback for tests or local paths
        final candidateFiles = [
          File(modelAssetPath),
          File('frontend/$modelAssetPath'),
          File('assets/models/best.tflite'),
          File('frontend/assets/models/best.tflite'),
        ];
        for (final candidate in candidateFiles) {
          if (candidate.existsSync()) {
            loadedInterpreter = Interpreter.fromFile(
              candidate,
              options: options,
            );
            break;
          }
        }
        if (loadedInterpreter == null) {
          rethrow;
        }
      }

      // If close() was called while model asset was still loading, free immediately
      if (_isClosing) {
        loadedInterpreter.close();
        _interpreter = null;
        _isInitialized = false;
        return;
      }

      _interpreter = loadedInterpreter;
      _isInitialized = true;
    } catch (e) {
      _isInitialized = false;
      _interpreter = null;
      rethrow;
    }
  }

  Future<List<RawDetection>> detect(
    File imageFile, {
    double confidenceThreshold = 0.15,
    double iouThreshold = 0.45,
  }) async {
    if (!_isInitialized || _interpreter == null || _isClosing) {
      await initialize();
    }

    final bytes = await imageFile.readAsBytes();
    return detectFromBytes(
      bytes,
      confidenceThreshold: confidenceThreshold,
      iouThreshold: iouThreshold,
    );
  }

  Future<List<RawDetection>> detectFromBytes(
    Uint8List imageBytes, {
    double confidenceThreshold = 0.15,
    double iouThreshold = 0.45,
  }) {
    if (_isClosing || _interpreter == null) {
      return Future<List<RawDetection>>.error(
        StateError('YOLO interpreter is not initialized.'),
      );
    }

    // Serialize native TfLiteInterpreter* access across calls so background
    // isolates never invoke the same native interpreter handle concurrently
    // or after close() frees it.
    final prev = _inferenceQueue;
    final done = Completer<void>();
    _inferenceQueue = done.future;

    return _runSerializedInference(
      previous: prev,
      signal: done,
      imageBytes: imageBytes,
      confidenceThreshold: confidenceThreshold,
      iouThreshold: iouThreshold,
    );
  }

  Future<List<RawDetection>> _runSerializedInference({
    required Future<void> previous,
    required Completer<void> signal,
    required Uint8List imageBytes,
    required double confidenceThreshold,
    required double iouThreshold,
  }) async {
    try {
      await previous;
      final interpreter = _interpreter;
      if (_isClosing || interpreter == null) {
        throw StateError('YOLO interpreter is closed or not initialized.');
      }

      _inFlightInferences++;
      try {
        final params = _InferenceParams(
          imageBytes: imageBytes,
          interpreterAddress: interpreter.address,
          labels: List<String>.unmodifiable(_labels),
          confidenceThreshold: confidenceThreshold,
          iouThreshold: iouThreshold,
        );
        return await Isolate.run(() => _runInferencePipeline(params));
      } finally {
        _inFlightInferences--;
      }
    } finally {
      if (!signal.isCompleted) {
        signal.complete();
      }
    }
  }

  void close() {
    _isClosing = true;
    _isInitialized = false;
    final interpreterToClose = _interpreter;
    _interpreter = null;

    if (interpreterToClose == null) return;

    if (_inFlightInferences == 0) {
      interpreterToClose.close();
    } else {
      // Wait for any active background isolate using this pointer to finish before freeing
      _inferenceQueue.whenComplete(() {
        interpreterToClose.close();
      });
    }
  }
}

class _CandidateBox {
  final int classId;
  final String className;
  final double confidence;
  final int x1;
  final int y1;
  final int x2;
  final int y2;

  const _CandidateBox({
    required this.classId,
    required this.className,
    required this.confidence,
    required this.x1,
    required this.y1,
    required this.x2,
    required this.y2,
  });
}
