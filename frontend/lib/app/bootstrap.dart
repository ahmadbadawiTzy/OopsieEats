import 'dart:ui';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:provider/provider.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:oopsieeats/app/app.dart';
import 'package:oopsieeats/app/di/injection_container.dart';
import 'package:oopsieeats/core/config/supabase_config.dart';
import 'package:oopsieeats/core/logging/app_logger.dart';
import 'package:oopsieeats/core/neo_tokens.dart';
import 'package:oopsieeats/firebase_options.dart';

/// Application bootstrap handling global error boundaries, parallel SDK startup
/// (Intl, Firebase, Supabase), DI container assembly, and root mounting.
Future<void> bootstrap() async {
  WidgetsFlutterBinding.ensureInitialized();

  if (kDebugMode) {
    AppLogger.configure(debugPrint);
  }

  // Global error boundaries
  FlutterError.onError = (FlutterErrorDetails details) {
    if (kDebugMode) {
      FlutterError.presentError(details);
    }
  };
  PlatformDispatcher.instance.onError = (Object error, StackTrace stack) {
    if (kDebugMode) {
      AppLogger.error('GlobalAsyncError', 'Unhandled async exception', error);
    }
    return true;
  };
  if (kReleaseMode) {
    ErrorWidget.builder = (FlutterErrorDetails _) => const Material(
      color: NeoTokens.canvas,
      child: Center(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Text(
            'Terjadi gangguan tampilan. Silakan mulai ulang halaman ini.',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: NeoTokens.ink,
              fontSize: 14,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
      ),
    );
  }

  // Parallel startup of locale formatting, Firebase, and Supabase
  await Future.wait([
    initializeDateFormatting('id_ID', null),
    () async {
      try {
        await Firebase.initializeApp(
          options: DefaultFirebaseOptions.currentPlatform,
        );
        fb.FirebaseAuth.instance.setLanguageCode('id').catchError((_) {});
        FirebaseFirestore.instance.settings = const Settings(
          persistenceEnabled: true,
          cacheSizeBytes: 104857600,
        );
      } catch (e) {
        AppLogger.warn('Bootstrap', 'Firebase initialization warning: $e');
      }
    }(),
    () async {
      if (SupabaseConfig.isConfigured) {
        try {
          await Supabase.initialize(
            url: SupabaseConfig.url,
            publishableKey: SupabaseConfig.anonKey,
          );
        } catch (e) {
          AppLogger.warn('Bootstrap', 'Supabase initialization warning: $e');
        }
      }
    }(),
  ]);

  final dependencies = AppDependencies.create();

  runApp(
    MultiProvider(
      providers: dependencies.toProviders(),
      child: const OopsieEatsApp(),
    ),
  );
}
