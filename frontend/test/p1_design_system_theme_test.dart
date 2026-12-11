import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oopsieeats/core/neo_tokens.dart';
import 'package:oopsieeats/core/theme.dart';

void main() {
  group('P1 — NeoTypography & Dark Theme Parity Tests', () {
    test('NeoTypography enforces clear descending hierarchy', () {
      expect(NeoTypography.display.fontSize!, greaterThan(NeoTypography.headline.fontSize!));
      expect(NeoTypography.headline.fontSize!, greaterThan(NeoTypography.title.fontSize!));
      expect(NeoTypography.title.fontSize!, greaterThan(NeoTypography.body.fontSize!));
      expect(NeoTypography.body.fontSize!, greaterThan(NeoTypography.label.fontSize!));
      expect(NeoTypography.label.fontSize!, greaterThan(NeoTypography.caption.fontSize!));
    });

    test('AppTheme.darkTheme has full Neo-Brutalist component parity with lightTheme', () {
      final light = AppTheme.lightTheme;
      final dark = AppTheme.darkTheme;

      expect(light.brightness, Brightness.light);
      expect(dark.brightness, Brightness.dark);

      expect(dark.elevatedButtonTheme.style, isNotNull);
      expect(dark.outlinedButtonTheme.style, isNotNull);
      expect(dark.inputDecorationTheme.filled, isTrue);
      expect(dark.inputDecorationTheme.border, isA<OutlineInputBorder>());
      expect(dark.dialogTheme.shape, isA<RoundedRectangleBorder>());
      expect(dark.bottomSheetTheme.shape, isA<RoundedRectangleBorder>());
      expect(dark.popupMenuTheme.shape, isA<RoundedRectangleBorder>());
      expect(dark.dividerTheme.thickness, 2);

      // Typography attached on both themes
      expect(light.textTheme.displaySmall?.color, NeoTokens.ink);
      expect(dark.textTheme.displaySmall?.color, NeoTokens.inkOnDark);
    });

    testWidgets('Dark theme renders core form and button widgets cleanly', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.darkTheme,
          home: Scaffold(
            appBar: AppBar(title: const Text('Dark Mode Check')),
            body: Column(
              children: [
                const TextField(decoration: InputDecoration(hintText: 'Cari makanan')),
                ElevatedButton(onPressed: () {}, child: const Text('Simpan')),
                OutlinedButton(onPressed: () {}, child: const Text('Batal')),
              ],
            ),
          ),
        ),
      );

      expect(find.text('Dark Mode Check'), findsOneWidget);
      expect(find.text('Simpan'), findsOneWidget);
      expect(find.text('Batal'), findsOneWidget);
    });
  });
}
