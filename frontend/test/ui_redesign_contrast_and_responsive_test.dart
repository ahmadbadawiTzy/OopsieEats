import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oopsieeats/core/neo_tokens.dart';
import 'package:oopsieeats/features/dashboard/domain/entities/dashboard_entities.dart';
import 'package:oopsieeats/features/dashboard/presentation/widgets/daily_calorie_hero_card.dart';
import 'package:oopsieeats/features/dashboard/presentation/widgets/dashboard_hero_section.dart';
import 'package:oopsieeats/shared/neo/neo_badge.dart';
import 'package:oopsieeats/shared/neo/neo_bottom_nav.dart';

void main() {
  group('UI/UX Redesign — WCAG Contrast & Design Token Guardrails', () {
    test('NeoTokens.foregroundFor returns paper on dark accents and ink on light accents', () {
      expect(NeoTokens.foregroundFor(NeoTokens.cobalt), NeoTokens.paper);
      expect(NeoTokens.foregroundFor(NeoTokens.alert), NeoTokens.paper);
      expect(NeoTokens.foregroundFor(NeoTokens.primaryGreen), NeoTokens.paper);
      expect(NeoTokens.foregroundFor(NeoTokens.hud), NeoTokens.paper);

      expect(NeoTokens.foregroundFor(NeoTokens.lime), NeoTokens.ink);
      expect(NeoTokens.foregroundFor(NeoTokens.hazard), NeoTokens.ink);
      expect(NeoTokens.foregroundFor(NeoTokens.lilac), NeoTokens.ink);
      expect(NeoTokens.foregroundFor(NeoTokens.tangerine), NeoTokens.ink);
      expect(NeoTokens.foregroundFor(NeoTokens.recess), NeoTokens.ink);
      expect(NeoTokens.foregroundFor(NeoTokens.paper), NeoTokens.ink);
    });

    testWidgets('NeoBadge sky variant uses white foreground text on cobalt', (
      tester,
    ) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: NeoBadge(label: 'Protein', color: NeoBadgeColor.sky),
          ),
        ),
      );

      final text = tester.widget<Text>(find.text('Protein'));
      expect(text.style?.color, NeoTokens.white);
    });
  });

  group('UI/UX Redesign — Responsive Width & Text Scaling Safety', () {
    for (final width in [320.0, 390.0, 430.0]) {
      testWidgets(
        'DailyCalorieHeroCard renders without overflow at ${width.toInt()}px width (1.2x text scale)',
        (tester) async {
          tester.view.physicalSize = Size(width, 800);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.reset);

          final progress = NutrientProgress(
            consumed: 1480,
            target: 2200,
            percentage: 67.3,
          );

          await tester.pumpWidget(
            MaterialApp(
              home: MediaQuery(
                data: const MediaQueryData(
                  textScaler: TextScaler.linear(1.2),
                ),
                child: Scaffold(
                  body: Padding(
                    padding: const EdgeInsets.all(16),
                    child: DailyCalorieHeroCard(
                      progress: progress,
                      onCompleteProfile: () {},
                    ),
                  ),
                ),
              ),
            ),
          );

          expect(tester.takeException(), isNull);
          expect(find.text('1480'), findsOneWidget);
          expect(find.text('2200'), findsOneWidget);
          expect(find.text('720'), findsOneWidget);
        },
      );

      testWidgets(
        'NeoBottomNav renders all 5 items without overflow at ${width.toInt()}px width',
        (tester) async {
          tester.view.physicalSize = Size(width, 800);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.reset);

          await tester.pumpWidget(
            MaterialApp(
              home: Scaffold(
                bottomNavigationBar: NeoBottomNav(
                  activeTab: NeoNavTab.home,
                  onTabSelected: (_) {},
                  onScanPressed: () {},
                ),
              ),
            ),
          );

          expect(tester.takeException(), isNull);
          expect(find.text('BERANDA'), findsOneWidget);
          expect(find.text('PINDAI'), findsOneWidget);
          expect(find.text('PROFIL'), findsOneWidget);
        },
      );
    }

    testWidgets(
      'DashboardHeroSection renders clean greeting without redundant uppercase pill',
      (tester) async {
        await tester.pumpWidget(
          const MaterialApp(
            home: Scaffold(
              body: DashboardHeroSection(userName: 'Ahmad Badawi'),
            ),
          ),
        );

        expect(find.text('Halo, Ahmad Badawi'), findsOneWidget);
        expect(find.text('CATATAN GIZI HARIAN'), findsNothing);
      },
    );
  });
}
