import 'package:flutter_test/flutter_test.dart';
import 'package:oopsieeats/infrastructure/ai/yolo_detector_io.dart';

void main() {
  group('P1 — YoloLetterboxTransform Preprocessing & Coordinate Mapping', () {
    test('square image produces zero padding and exact 1:1 inverse mapping', () {
      final t = YoloLetterboxTransform.compute(1000, 1000, targetSize: 640);
      expect(t.padLeft, 0);
      expect(t.padTop, 0);
      expect(t.resizedWidth, 640);
      expect(t.resizedHeight, 640);

      final bbox = t.mapNormalizedBoxToOriginal(0.5, 0.5, 0.5, 0.5);
      expect(bbox.x1, 250);
      expect(bbox.y1, 250);
      expect(bbox.x2, 750);
      expect(bbox.y2, 750);
    });

    test('landscape 16:9 image preserves aspect ratio with vertical padding', () {
      final t = YoloLetterboxTransform.compute(1280, 720, targetSize: 640);
      expect(t.resizedWidth, 640);
      expect(t.resizedHeight, 360);
      expect(t.padLeft, 0);
      expect(t.padTop, 140);
      expect(t.scale, closeTo(0.5, 1e-6));

      // Center of canvas should map to center of 1280x720 image
      final bbox = t.mapNormalizedBoxToOriginal(0.5, 0.5, 0.5, 0.28125);
      expect(bbox.x1, 320);
      expect(bbox.x2, 960);
      expect(bbox.y1, closeTo(180, 2));
      expect(bbox.y2, closeTo(540, 2));
    });

    test('portrait 9:16 image preserves aspect ratio with horizontal padding', () {
      final t = YoloLetterboxTransform.compute(720, 1280, targetSize: 640);
      expect(t.resizedWidth, 360);
      expect(t.resizedHeight, 640);
      expect(t.padLeft, 140);
      expect(t.padTop, 0);

      // Coordinates outside canvas are clamped safely to original image bounds
      final bbox = t.mapNormalizedBoxToOriginal(0.5, 0.5, 2.0, 2.0);
      expect(bbox.x1, 0);
      expect(bbox.y1, 0);
      expect(bbox.x2, 720);
      expect(bbox.y2, 1280);
    });

    test('non-positive dimensions throw ArgumentError', () {
      expect(() => YoloLetterboxTransform.compute(0, 640), throwsArgumentError);
      expect(() => YoloLetterboxTransform.compute(640, -10), throwsArgumentError);
    });
  });
}
