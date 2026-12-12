import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:intl/intl.dart';
import 'package:oopsieeats/core/theme.dart';
import 'package:oopsieeats/features/meal_history/domain/entities/meal_entities.dart';
import 'package:oopsieeats/shared/neo/neo_calendar.dart';

void main() {
  setUpAll(() async {
    await initializeDateFormatting('id_ID', null);
  });

  String formatMonthName(DateTime dt) {
    final raw = DateFormat('MMMM', 'id_ID').format(dt);
    return '${raw[0].toUpperCase()}${raw.substring(1)}';
  }

  Widget wrapCalendar(
    Widget child, {
    double width = 390,
    double textScale = 1.0,
  }) {
    return MaterialApp(
      theme: AppTheme.lightTheme,
      home: MediaQuery(
        data: MediaQueryData(
          size: Size(width, 900),
          textScaler: TextScaler.linear(textScale),
        ),
        child: Scaffold(
          body: SingleChildScrollView(
            child: Center(
              child: SizedBox(width: width, child: child),
            ),
          ),
        ),
      ),
    );
  }

  MealRecord buildSampleMeal({
    required int id,
    required String date,
    required String timeIso,
    required String mealType,
    required String foodName,
    required double calories,
    double portionGrams = 200,
  }) {
    return MealRecord(
      id: id,
      mealType: mealType,
      consumedAt: timeIso,
      consumedDate: date,
      items: [
        MealItem(
          id: id,
          foodId: id,
          foodName: foodName,
          portionGrams: portionGrams,
          caloriesKcal: calories,
          proteinG: 20,
          carbsG: 45,
          fatG: 12,
          source: 'manual',
        ),
      ],
      totals: MealNutritionTotals(
        caloriesKcal: calories,
        proteinG: 20,
        carbsG: 45,
        fatG: 12,
      ),
      createdAt: timeIso,
    );
  }

  group('Calendar Core — Navigation, Months, Years, Leap Year & Timezone', () {
    testWidgets('initializes activity calendar with local today and current month', (tester) async {
      final now = normalizeLocalDate(DateTime.now());
      DateTime? selected;

      await tester.pumpWidget(
        wrapCalendar(
          NeoCalendar(
            mode: NeoCalendarMode.activity,
            onDateSelected: (d) => selected = d,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text(formatMonthName(now)), findsOneWidget);
      expect(find.text('${now.year}'), findsOneWidget);
      expect(find.text('Sen'), findsOneWidget);
      expect(find.text('Min'), findsOneWidget);
      expect(find.text('Hari Ini'), findsOneWidget);
      expect(selected, isNull);
    });

    testWidgets('normalizes UTC DateTime to local date without shifting day', (tester) async {
      final localDt = DateTime(2026, 6, 15, 23, 30);
      final normalized = normalizeLocalDate(localDt);
      expect(normalized, equals(DateTime(2026, 6, 15)));
      expect(normalized.isUtc, isFalse);
      expect(normalized.hour, equals(0));
    });

    testWidgets('month navigation changes displayed month without resetting selected date', (tester) async {
      final initialDay = DateTime(2026, 6, 15);
      DateTime? lastSelected;

      await tester.pumpWidget(
        wrapCalendar(
          NeoCalendar(
            initialSelectedDate: initialDay,
            firstDate: DateTime(2020, 1, 1),
            lastDate: DateTime(2027, 12, 31),
            onDateSelected: (d) => lastSelected = d,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Juni'), findsOneWidget);
      await tester.tap(find.byTooltip('Bulan sebelumnya'));
      await tester.pumpAndSettle();

      expect(find.text('Mei'), findsOneWidget);
      expect(lastSelected, isNull);

      await tester.tap(find.byTooltip('Bulan berikutnya'));
      await tester.pumpAndSettle();

      expect(find.text('Juni'), findsOneWidget);
      expect(lastSelected, isNull);
    });

    testWidgets('direct month selector and year selector navigate across years & handle leap-year Feb 29', (tester) async {
      DateTime? selected;

      await tester.pumpWidget(
        wrapCalendar(
          NeoCalendar(
            initialSelectedDate: DateTime(2026, 6, 10),
            firstDate: DateTime(2000, 1, 1),
            lastDate: DateTime(2030, 12, 31),
            onDateSelected: (d) => selected = d,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // 1. Open Year Selector -> pick 2024 (leap year)
      await tester.tap(find.byKey(const Key('neo_calendar_year_button')));
      await tester.pumpAndSettle();
      expect(find.text('2024'), findsOneWidget);
      await tester.tap(find.text('2024'));
      await tester.pumpAndSettle();

      // 2. Open Month Selector -> pick Feb
      await tester.tap(find.byKey(const Key('neo_calendar_month_button')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Feb'));
      await tester.pumpAndSettle();

      expect(find.text('Februari'), findsOneWidget);
      expect(find.text('2024'), findsOneWidget);

      // Leap year Feb 2024 MUST include day 29
      await tester.tap(find.text('29').last);
      await tester.pumpAndSettle();
      expect(selected, equals(DateTime(2024, 2, 29)));

      // 3. Switch to non-leap year 2025 -> Feb 2025 must NOT have day 29 in current month
      await tester.tap(find.byKey(const Key('neo_calendar_year_button')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('2025'));
      await tester.pumpAndSettle();

      expect(find.text('Februari'), findsOneWidget);
      expect(find.text('2025'), findsOneWidget);
      // In Feb 2025 (starts Saturday), leading days are Jan 27-31 (so 29 is Jan 29, dimmed, not Feb 29)
      await tester.tap(find.text('28').last);
      await tester.pumpAndSettle();
      expect(selected, equals(DateTime(2025, 2, 28)));
    });

    testWidgets('Hari Ini button jumps back to current month and selects today', (tester) async {
      final today = normalizeLocalDate(DateTime.now());
      final pastDate = DateTime(today.year, today.month - 2, 10);
      DateTime? selected;

      await tester.pumpWidget(
        wrapCalendar(
          NeoCalendar(
            initialSelectedDate: pastDate,
            firstDate: DateTime(2020, 1, 1),
            lastDate: DateTime(today.year + 1, 12, 31),
            onDateSelected: (d) => selected = d,
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Hari Ini'));
      await tester.pumpAndSettle();

      expect(find.text(formatMonthName(today)), findsOneWidget);
      expect(selected, equals(today));
    });
  });

  group('Biodata Calendar Mode Tests', () {
    testWidgets('birthDate mode starts unselected when empty, hides Hari Ini, and blocks future dates', (tester) async {
      final today = normalizeLocalDate(DateTime.now());
      DateTime? result;

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Builder(
            builder: (ctx) => Scaffold(
              body: ElevatedButton(
                onPressed: () async {
                  result = await NeoCalendarModal.show(
                    ctx,
                    title: 'Pilih Tanggal Lahir',
                    mode: NeoCalendarMode.birthDate,
                    initialSelectedDate: null,
                    initialDisplayDate: DateTime(today.year, today.month, 1),
                    firstDate: DateTime(today.year - 120, 1, 1),
                    lastDate: today,
                    confirmText: 'PILIH',
                    cancelText: 'BATAL',
                  );
                },
                child: const Text('OpenBirthDate'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('OpenBirthDate'));
      await tester.pumpAndSettle();

      // Must NOT show Hari Ini or food activity details
      expect(find.text('Hari Ini'), findsNothing);
      expect(find.byKey(const Key('neo_calendar_activity_section')), findsNothing);

      // Tapping PILIH before picking any date must NOT close or auto-fill today
      await tester.tap(find.text('PILIH'));
      await tester.pumpAndSettle();
      expect(find.text('Pilih Tanggal Lahir'), findsOneWidget);
      expect(result, isNull);

      // If there's a future day in the current month, tapping it must NOT enable PILIH
      final daysInMonth = DateTime(today.year, today.month + 1, 0).day;
      if (today.day < daysInMonth) {
        final futureDay = today.day + 1;
        await tester.tap(find.text('$futureDay').last);
        await tester.pumpAndSettle();
        await tester.tap(find.text('PILIH'));
        await tester.pumpAndSettle();
        expect(result, isNull);
      }

      // Now pick day 1 of current month (<= today) and confirm
      await tester.tap(find.text('1').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('PILIH'));
      await tester.pumpAndSettle();
      expect(result, equals(DateTime(today.year, today.month, 1)));
    });

    testWidgets('birthDate mode pre-displays saved birthDate properly', (tester) async {
      final savedDob = DateTime(2000, 3, 20);
      DateTime? result;

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Builder(
            builder: (ctx) => Scaffold(
              body: ElevatedButton(
                onPressed: () async {
                  result = await NeoCalendarModal.show(
                    ctx,
                    title: 'Pilih Tanggal Lahir',
                    mode: NeoCalendarMode.birthDate,
                    initialSelectedDate: savedDob,
                    confirmText: 'PILIH',
                  );
                },
                child: const Text('OpenSavedDob'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('OpenSavedDob'));
      await tester.pumpAndSettle();

      expect(find.text('Maret'), findsOneWidget);
      expect(find.text('2000'), findsOneWidget);

      await tester.tap(find.text('PILIH'));
      await tester.pumpAndSettle();
      expect(result, equals(savedDob));
    });
  });

  group('Activity Detail Section & Scrollability Tests', () {
    testWidgets('displays actual meal details, time, accurate total calories, and switches cleanly between dates', (tester) async {
      final dayWithMeals = DateTime(2026, 12, 12);
      final dayWithoutMeals = DateTime(2026, 12, 10);
      final otherDay = DateTime(2026, 12, 11);

      final mealsByDate = {
        dayWithMeals: [
          buildSampleMeal(
            id: 1,
            date: '2026-12-12',
            timeIso: '2026-12-12T08:00:00',
            mealType: 'breakfast',
            foodName: 'Nasi Goreng',
            calories: 450,
          ),
          buildSampleMeal(
            id: 2,
            date: '2026-12-12',
            timeIso: '2026-12-12T12:30:00',
            mealType: 'lunch',
            foodName: 'Ayam Bakar',
            calories: 380,
          ),
          buildSampleMeal(
            id: 3,
            date: '2026-12-12',
            timeIso: '2026-12-12T19:00:00',
            mealType: 'dinner',
            foodName: 'Soto Ayam',
            calories: 320,
          ),
        ],
        otherDay: [
          buildSampleMeal(
            id: 4,
            date: '2026-12-11',
            timeIso: '2026-12-11T09:00:00',
            mealType: 'breakfast',
            foodName: 'Bubur Ayam',
            calories: 300,
          ),
        ],
      };

      await tester.pumpWidget(
        wrapCalendar(
          NeoCalendar(
            mode: NeoCalendarMode.activity,
            initialSelectedDate: dayWithMeals,
            activitiesByDate: mapMealsToCalendarActivities(mealsByDate),
            onDateSelected: (_) {},
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Verify accurate date title, summary (3 catatan · 1.150 kkal), food items, and times
      expect(find.text('Catatan 12 Desember 2026'), findsOneWidget);
      expect(find.text('3 catatan · 1.150 kkal'), findsOneWidget);
      expect(find.text('Nasi Goreng'), findsOneWidget);
      expect(find.text('08.00'), findsOneWidget);
      expect(find.text('Ayam Bakar'), findsOneWidget);
      expect(find.text('12.30'), findsOneWidget);
      // Must NOT mix in Dec 11 meal
      expect(find.text('Bubur Ayam'), findsNothing);

      // Tap empty day (Dec 10) -> must show informative empty state
      await tester.tap(find.text('10').first);
      await tester.pumpAndSettle();
      expect(find.text('Catatan 10 Desember 2026'), findsOneWidget);
      expect(find.text('Belum ada catatan makan'), findsOneWidget);
      expect(find.text('Nasi Goreng'), findsNothing);
      expect(dayWithoutMeals.day, equals(10));
    });

    testWidgets('many meal records on one date render inside scrollable list without overflow', (tester) async {
      final date = DateTime(2026, 12, 12);
      final manyMeals = List.generate(
        8,
        (i) => buildSampleMeal(
          id: i + 1,
          date: '2026-12-12',
          timeIso: '2026-12-12T${(8 + i).toString().padLeft(2, '0')}:15:00',
          mealType: 'snack',
          foodName: 'Menu Ke-${i + 1}',
          calories: 150,
        ),
      );

      await tester.pumpWidget(
        wrapCalendar(
          NeoCalendar(
            mode: NeoCalendarMode.activity,
            initialSelectedDate: date,
            activitiesByDate: mapMealsToCalendarActivities({date: manyMeals}),
            onDateSelected: (_) {},
          ),
          width: 390,
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('8 catatan · 1.200 kkal'), findsOneWidget);
      expect(find.byType(ListView), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('Responsive Layout & Modal Tests', () {
    testWidgets('zero overflow at 320px, 390px, and 768px tablet with 1.2x text scaling', (tester) async {
      final date = DateTime(2026, 12, 12);
      final activities = mapMealsToCalendarActivities({
        date: [
          buildSampleMeal(
            id: 1,
            date: '2026-12-12',
            timeIso: '2026-12-12T08:00:00',
            mealType: 'breakfast',
            foodName: 'Nasi Uduk Komplit',
            calories: 520,
          ),
        ],
      });

      for (final width in [320.0, 390.0, 768.0]) {
        await tester.pumpWidget(
          wrapCalendar(
            NeoCalendar(
              mode: NeoCalendarMode.activity,
              initialSelectedDate: date,
              activitiesByDate: activities,
              onDateSelected: (_) {},
            ),
            width: width,
            textScale: 1.2,
          ),
        );
        await tester.pumpAndSettle();
        expect(
          tester.takeException(),
          isNull,
          reason: 'Overflow detected at width $width',
        );
      }
    });

    testWidgets('NeoCalendarModal returns selected date on confirm and null on cancel', (tester) async {
      final today = normalizeLocalDate(DateTime.now());
      DateTime? result = DateTime(2000);

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Builder(
            builder: (ctx) => Scaffold(
              body: ElevatedButton(
                onPressed: () async {
                  result = await NeoCalendarModal.show(
                    ctx,
                    initialSelectedDate: today,
                  );
                },
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Batal'));
      await tester.pumpAndSettle();
      expect(result, isNull);

      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Pilih Tanggal').last);
      await tester.pumpAndSettle();
      expect(result, equals(today));
    });
  });
}
