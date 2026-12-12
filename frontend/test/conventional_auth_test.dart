import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:oopsieeats/core/errors/exceptions.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/routes.dart';
import 'package:oopsieeats/core/theme.dart';
import 'package:oopsieeats/features/authentication/domain/entities/user_entity.dart';
import 'package:oopsieeats/features/authentication/domain/repositories/auth_repository_contract.dart';
import 'package:oopsieeats/features/authentication/presentation/providers/auth_provider.dart';
import 'package:oopsieeats/features/authentication/presentation/pages/login_screen.dart';
import 'package:oopsieeats/features/splash/presentation/pages/splash_screen.dart';
import 'package:oopsieeats/infrastructure/local/secure_session_storage.dart';
import 'package:provider/provider.dart';

class _MockSecureStorage extends Mock implements FlutterSecureStorage {}

class _MockAuthRepository extends Mock implements IAuthRepository {}

void main() {
  group('Conventional Auth — Legacy Biometric Migration Safety', () {
    test('SecureSessionStorage.clearLegacyBiometricData deletes ONLY legacy biometric keys and preserves session/onboarding', () async {
      final mockStorage = _MockSecureStorage();
      when(() => mockStorage.delete(key: any(named: 'key')))
          .thenAnswer((_) async {});

      final sessionStorage = SecureSessionStorage(storage: mockStorage);
      await sessionStorage.clearLegacyBiometricData();

      verify(() => mockStorage.delete(key: 'oopsieeats_biometric_enabled'))
          .called(1);
      verify(() => mockStorage.delete(key: 'oopsieeats_biometric_user_email'))
          .called(1);
      verify(() => mockStorage.delete(key: 'oopsieeats_biometric_uid'))
          .called(1);
      verify(() => mockStorage.delete(key: 'oopsieeats_biometric_prompted'))
          .called(1);
      verify(() => mockStorage.delete(key: 'nutriview_biometric_enabled'))
          .called(1);
      verify(() => mockStorage.delete(key: 'nutriview_biometric_user_email'))
          .called(1);
      verify(() => mockStorage.delete(key: 'nutriview_biometric_uid'))
          .called(1);
      verify(() => mockStorage.delete(key: 'nutriview_biometric_prompted'))
          .called(1);

      // Must NEVER touch active session or onboarding keys
      verifyNever(() => mockStorage.delete(key: 'oopsieeats_access_token'));
      verifyNever(() => mockStorage.delete(key: 'oopsieeats_user_role'));
      verifyNever(
        () => mockStorage.delete(key: 'oopsieeats_onboarding_completed'),
      );
    });

    test('Upgrading user with legacy biometric keys still restores persistent session cleanly', () async {
      final mockRepo = _MockAuthRepository();
      final authProvider = AuthProvider(mockRepo);

      when(() => mockRepo.clearLegacyBiometricData()).thenAnswer((_) async {});
      when(() => mockRepo.isLoggedIn())
          .thenAnswer((_) async => const Success(true));
      when(() => mockRepo.getRole()).thenAnswer((_) async => 'user');
      when(() => mockRepo.getUserName()).thenAnswer((_) async => 'Legacy User');
      when(() => mockRepo.getUserEmail())
          .thenAnswer((_) async => 'legacy@example.com');

      await authProvider.checkAuthStatus();

      verify(() => mockRepo.clearLegacyBiometricData()).called(1);
      expect(authProvider.isLoggedIn, isTrue);
      expect(authProvider.isAuthenticated, isTrue);
      expect(authProvider.lifecycleState, AuthLifecycleState.authenticated);
      expect(authProvider.email, 'legacy@example.com');
    });
  });

  group('Conventional Auth — AuthProvider Flows', () {
    late _MockAuthRepository mockRepo;
    late AuthProvider authProvider;

    setUp(() {
      mockRepo = _MockAuthRepository();
      authProvider = AuthProvider(mockRepo);
      when(() => mockRepo.clearLegacyBiometricData()).thenAnswer((_) async {});
    });

    test('Email/Password login authenticates user without biometric prompts', () async {
      when(
        () => mockRepo.login(
          email: 'user@example.com',
          password: 'Password123!',
        ),
      ).thenAnswer(
        (_) async => Success(
          User(
            id: 10,
            email: 'user@example.com',
            fullName: 'Budi',
            role: 'user',
            isProfileComplete: true,
          ),
        ),
      );

      final user = await authProvider.login('user@example.com', 'Password123!');

      expect(user, isNotNull);
      expect(authProvider.isLoggedIn, isTrue);
      expect(authProvider.isAuthenticated, isTrue);
      expect(authProvider.role, 'user');
      expect(authProvider.errorMessage, isNull);
    });

    test('Google Sign-In authenticates user and handles cancellation cleanly', () async {
      when(() => mockRepo.loginWithGoogle())
          .thenAnswer((_) async => const Success(null));
      final cancelled = await authProvider.loginWithGoogle();
      expect(cancelled, isNull);
      expect(authProvider.isUnauthenticated, isTrue);

      when(() => mockRepo.loginWithGoogle()).thenAnswer(
        (_) async => Success(
          User(
            id: 11,
            email: 'google@example.com',
            fullName: 'Google User',
            role: 'user',
            isProfileComplete: false,
          ),
        ),
      );
      final loggedIn = await authProvider.loginWithGoogle();
      expect(loggedIn, isNotNull);
      expect(authProvider.isAuthenticated, isTrue);
      expect(authProvider.isProfileComplete, isFalse);
    });

    test('CMS staff persistent session sets isCmsStaff true on cold start without mobile admin access', () async {
      when(() => mockRepo.isLoggedIn())
          .thenAnswer((_) async => const Success(true));
      when(() => mockRepo.getRole()).thenAnswer((_) async => 'admin');
      when(() => mockRepo.getUserName()).thenAnswer((_) async => 'Admin');
      when(() => mockRepo.getUserEmail())
          .thenAnswer((_) async => 'admin@oopsieeats.app');

      await authProvider.checkAuthStatus();

      expect(authProvider.isAuthenticated, isTrue);
      expect(authProvider.isCmsStaff, isTrue);
      expect(authProvider.isConsumerUser, isFalse);
    });

    test('Logout & switchAccount both clear state and trigger onLogout callback', () async {
      int callbackCount = 0;
      authProvider.onLogout = () => callbackCount++;
      when(() => mockRepo.logout())
          .thenAnswer((_) async => const Success(null));

      authProvider.setCurrentUser(
        User(id: 1, email: 'a@b.com', fullName: 'A', role: 'user'),
      );
      await authProvider.logout();
      expect(authProvider.isLoggedIn, isFalse);
      expect(authProvider.isUnauthenticated, isTrue);
      expect(authProvider.currentUser, isNull);
      expect(callbackCount, 1);

      authProvider.setCurrentUser(
        User(id: 2, email: 'c@d.com', fullName: 'C', role: 'user'),
      );
      await authProvider.switchAccount();
      expect(authProvider.isLoggedIn, isFalse);
      expect(authProvider.isUnauthenticated, isTrue);
      expect(callbackCount, 2);
    });

    test('Unauthorized / sessionExpired resets session, sets errorMessage, and fires onLogout', () {
      int callbackCount = 0;
      authProvider.onLogout = () => callbackCount++;

      authProvider.setCurrentUser(
        User(id: 1, email: 'a@b.com', fullName: 'A', role: 'user'),
      );
      authProvider.handleSessionExpired();

      expect(authProvider.isLoggedIn, isFalse);
      expect(authProvider.lifecycleState, AuthLifecycleState.sessionExpired);
      expect(authProvider.errorCode, 'SESSION_EXPIRED');
      expect(authProvider.errorMessage, isNotNull);
      expect(callbackCount, 1);
    });

    test('Deactivated account on checkAuthStatus resets session and sets ACCOUNT_DEACTIVATED', () async {
      int callbackCount = 0;
      authProvider.onLogout = () => callbackCount++;

      when(() => mockRepo.isLoggedIn())
          .thenAnswer((_) async => const Success(true));
      when(() => mockRepo.getRole()).thenThrow(
        AuthException(
          statusCode: 403,
          code: 'ACCOUNT_DEACTIVATED',
          message: 'Akun Anda telah dinonaktifkan oleh administrator.',
        ),
      );

      await authProvider.checkAuthStatus();

      expect(authProvider.isLoggedIn, isFalse);
      expect(authProvider.isUnauthenticated, isTrue);
      expect(authProvider.errorCode, 'ACCOUNT_DEACTIVATED');
      expect(callbackCount, 1);
    });
  });

  group('Conventional Auth — UI & Routing Verification', () {
    testWidgets('LoginScreen renders only standard Email/Password & Google login with zero biometric UI', (tester) async {
      final mockRepo = _MockAuthRepository();
      final authProvider = AuthProvider(mockRepo);

      await tester.pumpWidget(
        MultiProvider(
          providers: [
            ChangeNotifierProvider<AuthProvider>.value(value: authProvider),
          ],
          child: MaterialApp(
            theme: AppTheme.lightTheme,
            home: const LoginScreen(),
          ),
        ),
      );

      expect(find.byKey(const Key('standard_login_card')), findsOneWidget);
      expect(find.text('Masuk ke Akun'), findsOneWidget);
      expect(find.text('Lanjutkan dengan Google'), findsOneWidget);
      expect(find.text('Lupa Password?'), findsOneWidget);
      expect(find.text('Daftar Sekarang'), findsOneWidget);

      // Zero biometric UI remnants
      expect(find.byKey(const Key('biometric_locked_card')), findsNothing);
      expect(find.byKey(const Key('password_fallback_card')), findsNothing);
      expect(find.textContaining('Sidik Jari'), findsNothing);
      expect(find.textContaining('Biometrik'), findsNothing);
    });

    testWidgets('SplashScreen routes incomplete biodata user to CompleteProfile', (tester) async {
      final mockRepo = _MockAuthRepository();
      final authProvider = AuthProvider(mockRepo);

      when(() => mockRepo.clearLegacyBiometricData()).thenAnswer((_) async {});
      when(() => mockRepo.isLoggedIn())
          .thenAnswer((_) async => const Success(true));
      when(() => mockRepo.getRole()).thenAnswer((_) async => 'user');
      when(() => mockRepo.getUserName()).thenAnswer((_) async => 'New User');
      when(() => mockRepo.getUserEmail())
          .thenAnswer((_) async => 'new@example.com');

      await tester.pumpWidget(
        MultiProvider(
          providers: [
            ChangeNotifierProvider<AuthProvider>.value(value: authProvider),
          ],
          child: MaterialApp(
            theme: AppTheme.lightTheme,
            home: const SplashScreen(minimumDuration: Duration.zero),
            routes: {
              AppRoutes.completeProfile: (_) =>
                  const Scaffold(body: Text('COMPLETE_PROFILE')),
              AppRoutes.dashboard: (_) => const Scaffold(body: Text('DASHBOARD')),
              AppRoutes.login: (_) => const Scaffold(body: Text('LOGIN')),
            },
          ),
        ),
      );

      await tester.pumpAndSettle();
      expect(find.text('COMPLETE_PROFILE'), findsOneWidget);
    });

    testWidgets('SplashScreen routes staff persistent session through consumer flow (CompleteProfile when biodata incomplete)', (tester) async {
      final mockRepo = _MockAuthRepository();
      final adminAuth = AuthProvider(mockRepo);

      when(() => mockRepo.clearLegacyBiometricData()).thenAnswer((_) async {});
      when(() => mockRepo.isLoggedIn())
          .thenAnswer((_) async => const Success(true));
      when(() => mockRepo.getRole()).thenAnswer((_) async => 'admin');
      when(() => mockRepo.getUserName()).thenAnswer((_) async => 'Admin');
      when(() => mockRepo.getUserEmail())
          .thenAnswer((_) async => 'admin@oopsieeats.app');

      await tester.pumpWidget(
        MultiProvider(
          providers: [
            ChangeNotifierProvider<AuthProvider>.value(value: adminAuth),
          ],
          child: MaterialApp(
            theme: AppTheme.lightTheme,
            home: const SplashScreen(minimumDuration: Duration.zero),
            routes: {
              AppRoutes.completeProfile: (_) =>
                  const Scaffold(body: Text('COMPLETE_PROFILE')),
              AppRoutes.dashboard: (_) => const Scaffold(body: Text('DASHBOARD')),
              AppRoutes.login: (_) => const Scaffold(body: Text('LOGIN')),
            },
          ),
        ),
      );

      await tester.pumpAndSettle();
      expect(find.text('COMPLETE_PROFILE'), findsOneWidget);
    });
  });
}
