import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:oopsieeats/infrastructure/ai/yolo_detector.dart';

/// Baseline contract test: MUST pass before, during, and after Supabase migration.
/// Enforces exact 29-class food taxonomy preservation across classes.txt,
/// YoloDetector.defaultClasses, and assets/data/seed_foods.json.
void main() {
  const expected29Classes = <String>[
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

  group('29-Class Food Taxonomy Protected Contract', () {
    test('YoloDetector.numClasses and defaultClasses match exact 29 labels & order', () {
      expect(YoloDetector.numClasses, equals(29));
      expect(YoloDetector.defaultClasses.length, equals(29));
      for (var i = 0; i < expected29Classes.length; i++) {
        expect(
          YoloDetector.defaultClasses[i],
          equals(expected29Classes[i]),
          reason: 'Mismatch at class index $i',
        );
      }
    });

    test('assets/models/classes.txt matches exact 29 labels & order', () {
      final file = File('assets/models/classes.txt');
      expect(file.existsSync(), isTrue, reason: 'classes.txt must exist');
      final lines = file
          .readAsLinesSync()
          .map((l) => l.trim())
          .where((l) => l.isNotEmpty)
          .toList();
      expect(lines.length, equals(29));
      expect(lines, equals(expected29Classes));
    });

    test('assets/data/seed_foods.json maps all 29 YOLO classes exactly', () {
      final file = File('assets/data/seed_foods.json');
      expect(file.existsSync(), isTrue, reason: 'seed_foods.json must exist');
      final decoded = jsonDecode(file.readAsStringSync()) as List<dynamic>;
      expect(decoded.length, greaterThanOrEqualTo(29));

      final yoloMapped = decoded
          .cast<Map<String, dynamic>>()
          .where((e) => e['yolo_class'] != null)
          .toList();
      expect(yoloMapped.length, equals(29));

      final mappedLabels = yoloMapped.map((e) => e['yolo_class'] as String).toList();
      expect(mappedLabels.toSet(), equals(expected29Classes.toSet()));

      for (final item in decoded.cast<Map<String, dynamic>>()) {
        final yc = item['yolo_class'];
        if (yc != null) {
          expect(
            expected29Classes.contains(yc),
            isTrue,
            reason: 'Food ${item['id']} has invalid yolo_class: $yc',
          );
        }
        expect(
          ((item['calories_kcal_per_100g'] ?? item['calories_per_100g']) as num).toDouble(),
          greaterThanOrEqualTo(0),
        );
      }
    });
  });
}
