import 'dart:io';
import 'dart:typed_data';

import 'package:oopsieeats/infrastructure/ai/yolo_detector.dart';

/// Local ML DataSource isolating the 29-class on-device TFLite [YoloDetector].
class YoloMlDataSource {
  final YoloDetector _detector;

  const YoloMlDataSource(this._detector);

  Future<List<RawDetection>> detectFromBytes(Uint8List imageBytes) async {
    if (!_detector.isAvailable) {
      await _detector.initialize();
    }
    return _detector.detectFromBytes(imageBytes);
  }

  Future<List<RawDetection>> detectFromFile(File imageFile) async {
    if (!_detector.isAvailable) {
      await _detector.initialize();
    }
    return _detector.detect(imageFile);
  }
}
