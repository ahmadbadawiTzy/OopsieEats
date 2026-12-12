import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:oopsieeats/core/routes.dart';
import 'package:oopsieeats/core/theme.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/authentication/domain/repositories/auth_repository_contract.dart';
import 'package:oopsieeats/features/authentication/presentation/providers/auth_provider.dart';
import 'package:oopsieeats/features/splash/presentation/pages/splash_screen.dart';
import 'package:oopsieeats/features/splash/presentation/widgets/neo_splash_badge.dart';
import 'package:provider/provider.dart';

class MockAuthRepository extends Mock implements IAuthRepository {}

void main() {
  late MockAuthRepository mockAuthRepository;
  late AuthProvider authProvider;

  setUp(() {
    mockAuthRepository = MockAuthRepository();
    authProvider = AuthProvider(mockAuthRepository);

    when(() => mockAuthRepository.clearLegacyBiometricData())
        .thenAnswer((_) async {});
    when(() => mockAuthRepository.hasCompletedOnboarding())
        .thenAnswer((_) async => true);
  });

  Widget buildTestApp({
    required Widget child,
    bool disableAnimations = false,
    Map<String, WidgetBuilder>? routes,
  }) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider<AuthProvider>.value(value: authProvider),
      ],
      child: MediaQuery(
        data: MediaQueryData(
          size: const Size(400, 800),
          disableAnimations: disableAnimations,
        ),
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: child,
          routes:
              routes ??
              {
                AppRoutes.dashboard: (_) =>
                    const Scaffold(body: Text('DASHBOARD_SCREEN')),
                AppRoutes.completeProfile: (_) =>
                    const Scaffold(body: Text('COMPLETE_PROFILE_SCREEN')),
                AppRoutes.login: (_) =>
                    const Scaffold(body: Text('LOGIN_SCREEN')),
              },
        ),
      ),
    );
  }

  group('OopsieEatsLogoMark Widget', () {
    testWidgets('renders Apple logo mark and custom painter correctly', (
      tester,
    ) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: Center(child: OopsieEatsLogoMark(size: 140, leafAngle: 0.05)),
          ),
        ),
      );

      expect(find.byType(OopsieEatsLogoMark), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(OopsieEatsLogoMark),
          matching: find.byType(CustomPaint),
        ),
        findsOneWidget,
      );
    });
  });

  group('Consumer SplashScreen Navigation, Brand Copy & Animations', () {
    testWidgets(
      'renders consumer brand mark, wordmark, tagline and ZERO tech jargon',
      (tester) async {
        when(() => mockAuthRepository.isLoggedIn())
            .thenAnswer((_) async => const Success(false));

        await tester.pumpWidget(
          buildTestApp(
            child: const SplashScreen(
              minimumDuration: Duration(milliseconds: 1000),
            ),
          ),
        );

        // Initial frame pump
        await tester.pump();

        expect(find.byType(OopsieEatsLogoMark), findsOneWidget);
        expect(find.text('OopsieEats'), findsOneWidget);
        expect(find.text("Know what's on your plate."), findsOneWidget);

        // Strictly verify zero technical jargon
        expect(find.text('YOLO26N ENGINE'), findsNothing);
        expect(find.text('OPTIC // SCANNING'), findsNothing);
        expect(find.text('NV // PROTOKOL v1.0'), findsNothing);
        expect(find.text('TENSOR PIPELINE: ACTIVE'), findsNothing);
        expect(find.text('VERIFYING CREDENTIALS...'), findsNothing);

        await tester.pumpAndSettle();
      },
    );

    testWidgets(
      'navigates to AppRoutes.login when unauthenticated after sequence',
      (tester) async {
        when(() => mockAuthRepository.isLoggedIn())
            .thenAnswer((_) async => const Success(false));

        await tester.pumpWidget(
          buildTestApp(
            child: const SplashScreen(
              minimumDuration: Duration(milliseconds: 200),
            ),
          ),
        );

        await tester.pump();
        await tester.pumpAndSettle();

        expect(find.text('LOGIN_SCREEN'), findsOneWidget);
      },
    );

    testWidgets(
      'navigates to AppRoutes.dashboard when standard user has complete profile',
      (tester) async {
        when(() => mockAuthRepository.isLoggedIn())
            .thenAnswer((_) async => const Success(true));
        when(() => mockAuthRepository.getRole())
            .thenAnswer((_) async => 'user');
        when(() => mockAuthRepository.getUserName())
            .thenAnswer((_) async => 'Ahmad Badawi');
        when(() => mockAuthRepository.getUserEmail())
            .thenAnswer((_) async => 'ahmad@example.com');

        authProvider.setCurrentUser(User(
          id: 1,
          email: 'ahmad@example.com',
          fullName: 'Ahmad Badawi',
          role: 'user',
          isProfileComplete: true,
        ));

        await tester.pumpWidget(
          buildTestApp(
            child: const SplashScreen(
              minimumDuration: Duration(milliseconds: 200),
            ),
          ),
        );

        await tester.pump();
        await tester.pumpAndSettle();

        expect(find.text('DASHBOARD_SCREEN'), findsOneWidget);
      },
    );

    testWidgets(
      'navigates to AppRoutes.completeProfile when authenticated standard user has incomplete profile',
      (tester) async {
        when(() => mockAuthRepository.isLoggedIn())
            .thenAnswer((_) async => const Success(true));
        when(() => mockAuthRepository.getRole())
            .thenAnswer((_) async => 'user');
        when(() => mockAuthRepository.getUserName())
            .thenAnswer((_) async => 'Ahmad Badawi');
        when(() => mockAuthRepository.getUserEmail())
            .thenAnswer((_) async => 'ahmad@example.com');

        authProvider.setCurrentUser(User(
          id: 1,
          email: 'ahmad@example.com',
          fullName: 'Ahmad Badawi',
          role: 'user',
          isProfileComplete: false,
        ));

        await tester.pumpWidget(
          buildTestApp(
            child: const SplashScreen(
              minimumDuration: Duration(milliseconds: 200),
            ),
          ),
        );

        await tester.pump();
        await tester.pumpAndSettle();

        expect(find.text('COMPLETE_PROFILE_SCREEN'), findsOneWidget);
      },
    );

    testWidgets(
      'navigates staff-role session without complete profile to AppRoutes.completeProfile (zero mobile admin bypass)',
      (tester) async {
        when(() => mockAuthRepository.isLoggedIn())
            .thenAnswer((_) async => const Success(true));
        when(() => mockAuthRepository.getRole())
            .thenAnswer((_) async => 'admin');
        when(() => mockAuthRepository.getUserName())
            .thenAnswer((_) async => 'Admin OopsieEats');
        when(() => mockAuthRepository.getUserEmail())
            .thenAnswer((_) async => 'admin@example.test');

        await tester.pumpWidget(
          buildTestApp(
            child: const SplashScreen(
              minimumDuration: Duration(milliseconds: 200),
            ),
          ),
        );

        await tester.pump();
        await tester.pumpAndSettle();

        expect(find.text('COMPLETE_PROFILE_SCREEN'), findsOneWidget);
      },
    );

    testWidgets('respects disableAnimations preference without hanging', (
      tester,
    ) async {
      when(() => mockAuthRepository.isLoggedIn())
          .thenAnswer((_) async => const Success(false));

      await tester.pumpWidget(
        buildTestApp(
          disableAnimations: true,
          child: const SplashScreen(
            minimumDuration: Duration(milliseconds: 1500),
          ),
        ),
      );

      await tester.pump();
      await tester.pumpAndSettle();

      expect(find.text('LOGIN_SCREEN'), findsOneWidget);
    });
  });
}
