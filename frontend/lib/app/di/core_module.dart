import 'package:oopsieeats/core/config/supabase_config.dart';
import 'package:oopsieeats/core/storage/media_storage_gateway.dart';
import 'package:oopsieeats/core/storage/session_storage.dart';
import 'package:oopsieeats/infrastructure/ai/yolo_detector.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';
import 'package:oopsieeats/infrastructure/local/secure_session_storage.dart';
import 'package:oopsieeats/infrastructure/supabase/supabase_client_registry.dart';
import 'package:oopsieeats/infrastructure/supabase/supabase_storage_service.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

/// Core & Infrastructure DI module constructing shared platform gateways
/// with explicit dependencies and zero uncontrolled global singletons.
class CoreModule {
  final FirebaseService firebaseService;
  final SessionStorage sessionStorage;
  final SupabaseClientRegistry? supabaseRegistry;
  final SupabaseStorageService storageService;
  final MediaStorageGateway mediaStorageGateway;
  final YoloDetector yoloDetector;

  const CoreModule({
    required this.firebaseService,
    required this.sessionStorage,
    required this.supabaseRegistry,
    required this.storageService,
    required this.mediaStorageGateway,
    required this.yoloDetector,
  });

  factory CoreModule.create({
    FirebaseService? firebaseService,
    SessionStorage? sessionStorage,
    SupabaseClientRegistry? supabaseRegistry,
    SupabaseStorageService? storageService,
    YoloDetector? yoloDetector,
  }) {
    final firebase = firebaseService ?? const FirebaseService();
    final session = sessionStorage ?? SecureSessionStorage();

    SupabaseClientRegistry? resolvedRegistry = supabaseRegistry;
    if (resolvedRegistry == null && SupabaseConfig.isConfigured) {
      SupabaseClient? legacyClient;
      try {
        legacyClient = Supabase.instance.client;
      } catch (_) {
        legacyClient = null;
      }
      if (legacyClient != null) {
        resolvedRegistry = SupabaseClientRegistry.create(
          url: SupabaseConfig.url,
          anonKey: SupabaseConfig.anonKey,
          legacyClient: legacyClient,
          firebaseTokenProvider: firebase.getIdToken,
        );
      }
    }

    final resolvedStorage =
        storageService ??
        SupabaseStorageService(
          registry: resolvedRegistry,
          authMode: SupabaseConfig.activeAuthMode,
          firebaseTokenProvider: firebase.getIdToken,
        );

    final detector = yoloDetector ?? YoloDetector();

    return CoreModule(
      firebaseService: firebase,
      sessionStorage: session,
      supabaseRegistry: resolvedRegistry,
      storageService: resolvedStorage,
      mediaStorageGateway: resolvedStorage,
      yoloDetector: detector,
    );
  }

  void dispose() {
    yoloDetector.close();
    storageService.clearUrlCache();
  }
}
