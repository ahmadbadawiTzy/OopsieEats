import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Machine-checked Clean Architecture & Dependency Rule enforcement suite.
///
/// Enforces real, verifiable dependency boundaries across `lib/`:
/// - Domain Layer is 100% pure Dart (zero Flutter, Firebase, Supabase, TFLite,
///   Provider, Data, Presentation, or Infrastructure dependencies).
/// - Presentation Layer never imports Firebase, Supabase, TFLite, SecureStorage,
///   DataSources, Concrete Repository Impls, or Infrastructure directly.
/// - Data Layer never imports Presentation Layer.
/// - Shared Widgets & Design System never import Firebase, Supabase, or DataSources.
/// - Core Layer never imports Presentation or Data Layer.
/// - Zero circular dependencies across the entire `lib/` graph.
void main() {
  final libDir = Directory('lib');
  final dartFiles =
      libDir
          .listSync(recursive: true)
          .whereType<File>()
          .where((f) => f.path.endsWith('.dart'))
          .toList()
        ..sort((a, b) => a.path.compareTo(b.path));

  final importRe = RegExp(r'''^\s*(?:import|export)\s+['"]([^'"]+)['"]''', multiLine: true);

  List<String> extractImports(File file) {
    final content = file.readAsStringSync();
    return importRe.allMatches(content).map((m) => m.group(1)!).toList();
  }

  String relPath(File file) => file.path.replaceAll('\\', '/');

  group('Clean Architecture Dependency Boundaries', () {
    test('Domain Layer is 100% pure Dart (no Flutter/Firebase/Supabase/Data/UI)', () {
      const forbiddenPrefixes = [
        'package:flutter/',
        'package:firebase_',
        'package:cloud_firestore/',
        'package:supabase_flutter/',
        'package:google_sign_in/',
        'package:tflite_flutter/',
        'package:flutter_secure_storage/',
        'package:image_picker/',
        'package:provider/',
        'package:oopsieeats/infrastructure/',
        'package:oopsieeats/shared/',
        'package:oopsieeats/app/',
      ];

      final violations = <String>[];
      for (final file in dartFiles) {
        final path = relPath(file);
        if (!path.contains('/domain/')) continue;

        for (final imp in extractImports(file)) {
          final isForbiddenPkg = forbiddenPrefixes.any(imp.startsWith);
          final isForbiddenLayer =
              imp.contains('/data/') || imp.contains('/presentation/');
          if (isForbiddenPkg || isForbiddenLayer) {
            violations.add('$path -> $imp');
          }
        }
      }

      expect(
        violations,
        isEmpty,
        reason: 'Domain Layer dependency violations:\n${violations.join('\n')}',
      );
    });

    test('Presentation Layer never imports Firebase, Supabase, Infrastructure, DataSources, or Concrete Repos', () {
      const forbiddenPrefixes = [
        'package:firebase_',
        'package:cloud_firestore/',
        'package:supabase_flutter/',
        'package:google_sign_in/',
        'package:tflite_flutter/',
        'package:flutter_secure_storage/',
        'package:oopsieeats/infrastructure/',
      ];

      final violations = <String>[];
      for (final file in dartFiles) {
        final path = relPath(file);
        if (!path.contains('/presentation/')) continue;

        for (final imp in extractImports(file)) {
          final isForbiddenPkg = forbiddenPrefixes.any(imp.startsWith);
          final isForbiddenData =
              imp.contains('/data/datasources/') ||
              imp.contains('/data/repositories/') ||
              imp.contains('/data/models/');
          if (isForbiddenPkg || isForbiddenData) {
            violations.add('$path -> $imp');
          }
        }
      }

      expect(
        violations,
        isEmpty,
        reason:
            'Presentation Layer dependency violations:\n${violations.join('\n')}',
      );
    });

    test('Data Layer never imports Presentation Layer', () {
      final violations = <String>[];
      for (final file in dartFiles) {
        final path = relPath(file);
        if (!path.contains('/data/')) continue;

        for (final imp in extractImports(file)) {
          if (imp.contains('/presentation/') ||
              imp.startsWith('package:oopsieeats/shared/')) {
            violations.add('$path -> $imp');
          }
        }
      }

      expect(
        violations,
        isEmpty,
        reason: 'Data Layer -> Presentation violations:\n${violations.join('\n')}',
      );
    });

    test('Shared Layer never imports Firebase, Supabase, Infrastructure, or DataSources', () {
      const forbiddenPrefixes = [
        'package:firebase_',
        'package:cloud_firestore/',
        'package:supabase_flutter/',
        'package:tflite_flutter/',
        'package:flutter_secure_storage/',
        'package:oopsieeats/infrastructure/',
      ];

      final violations = <String>[];
      for (final file in dartFiles) {
        final path = relPath(file);
        if (!path.startsWith('lib/shared/')) continue;

        for (final imp in extractImports(file)) {
          final isForbiddenPkg = forbiddenPrefixes.any(imp.startsWith);
          final isForbiddenData = imp.contains('/data/');
          if (isForbiddenPkg || isForbiddenData) {
            violations.add('$path -> $imp');
          }
        }
      }

      expect(
        violations,
        isEmpty,
        reason: 'Shared Layer violations:\n${violations.join('\n')}',
      );
    });

    test('Core Layer never imports Presentation, Data, or Infrastructure', () {
      final violations = <String>[];
      for (final file in dartFiles) {
        final path = relPath(file);
        if (!path.startsWith('lib/core/')) continue;

        for (final imp in extractImports(file)) {
          if (imp.contains('/presentation/') ||
              imp.contains('/data/') ||
              imp.startsWith('package:oopsieeats/infrastructure/')) {
            violations.add('$path -> $imp');
          }
        }
      }

      expect(
        violations,
        isEmpty,
        reason: 'Core Layer violations:\n${violations.join('\n')}',
      );
    });

    test('Zero circular dependencies across lib/', () {
      final graph = <String, List<String>>{};
      for (final file in dartFiles) {
        final path = relPath(file).substring(4); // strip leading 'lib/'
        final deps = <String>[];
        for (final imp in extractImports(file)) {
          if (imp.startsWith('package:oopsieeats/')) {
            deps.add(imp.replaceFirst('package:oopsieeats/', ''));
          }
        }
        graph[path] = deps;
      }

      final visited = <String>{};
      final stack = <String>{};
      final cycles = <String>[];

      void dfs(String node, List<String> trail) {
        visited.add(node);
        stack.add(node);
        for (final next in graph[node] ?? const <String>[]) {
          if (!graph.containsKey(next)) continue;
          if (stack.contains(next)) {
            final idx = trail.indexOf(next);
            cycles.add('${trail.sublist(idx).join(' -> ')} -> $next');
          } else if (!visited.contains(next)) {
            dfs(next, [...trail, next]);
          }
        }
        stack.remove(node);
      }

      for (final node in graph.keys) {
        if (!visited.contains(node)) {
          dfs(node, [node]);
        }
      }

      expect(
        cycles,
        isEmpty,
        reason: 'Circular dependencies detected:\n${cycles.join('\n')}',
      );
    });
  });
}
