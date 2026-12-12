import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';

/// Local DataSource loading bundled offline TKPI food nutrition catalog (`assets/data/seed_foods.json`).
class FoodSeedLocalDataSource {
  List<Map<String, dynamic>>? _cachedSeeds;

  void invalidateCache() {
    _cachedSeeds = null;
  }

  Future<List<Map<String, dynamic>>> loadSeedFoods() async {
    if (_cachedSeeds != null && _cachedSeeds!.isNotEmpty) {
      return _cachedSeeds!;
    }

    try {
      final jsonString = await rootBundle.loadString(
        'assets/data/seed_foods.json',
      );
      final list = jsonDecode(jsonString) as List<dynamic>;
      _cachedSeeds = list
          .map((item) => Map<String, dynamic>.from(item as Map))
          .toList();
      return _cachedSeeds!;
    } catch (_) {
      final candidateFiles = [
        File('assets/data/seed_foods.json'),
        File('frontend/assets/data/seed_foods.json'),
      ];
      for (final file in candidateFiles) {
        if (file.existsSync()) {
          final content = file.readAsStringSync();
          final list = jsonDecode(content) as List<dynamic>;
          _cachedSeeds = list
              .map((item) => Map<String, dynamic>.from(item as Map))
              .toList();
          return _cachedSeeds!;
        }
      }
    }
    return const [];
  }
}
