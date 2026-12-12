import 'package:oopsieeats/core/config/supabase_config.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

/// Asynchronous Firebase ID token provider signature.
///
/// Implementations must return a fresh or cached valid Firebase ID token for the
/// currently signed-in Firebase user, or `null` when no user is authenticated.
typedef FirebaseIdTokenProvider = Future<String?> Function({bool forceRefresh});

/// Holds strictly isolated Supabase clients for legacy compatibility and
/// Firebase Third-Party Auth (TPA) operations.
///
/// - [legacyClient] uses only the Supabase publishable/anon key and MUST NOT
///   attach Firebase RS256 `Authorization` headers.
/// - [firebaseTpaClient] attaches the current Firebase user's ID token via an
///   isolated `accessToken` callback and MUST NOT be used for Supabase Auth
///   session operations.
class SupabaseClientRegistry {
  final SupabaseClient? legacyClient;
  final SupabaseClient? firebaseTpaClient;
  final FirebaseIdTokenProvider? _tokenProvider;

  SupabaseClientRegistry({
    this.legacyClient,
    this.firebaseTpaClient,
    FirebaseIdTokenProvider? tokenProvider,
  }) : _tokenProvider = tokenProvider;

  /// Creates isolated clients from explicit Supabase configuration.
  factory SupabaseClientRegistry.create({
    required String url,
    required String anonKey,
    SupabaseClient? legacyClient,
    FirebaseIdTokenProvider? firebaseTokenProvider,
  }) {
    final baseLegacy = legacyClient ?? SupabaseClient(url, anonKey);
    final tpaClient = firebaseTokenProvider == null
        ? null
        : SupabaseClient(
            url,
            anonKey,
            accessToken: () async {
              try {
                final token = await firebaseTokenProvider(forceRefresh: false);
                if (token == null || token.trim().isEmpty) {
                  return null;
                }
                return token;
              } catch (_) {
                return null;
              }
            },
          );

    return SupabaseClientRegistry(
      legacyClient: baseLegacy,
      firebaseTpaClient: tpaClient,
      tokenProvider: firebaseTokenProvider,
    );
  }

  /// Resolves the exact isolated client for [mode].
  ///
  /// Throws [StateError] when [SupabaseAuthMode.firebaseThirdPartyAuth] is
  /// requested without an active authenticated Firebase ID token — never
  /// silently falling back to [legacyClient].
  Future<SupabaseClient?> resolveClient({
    required SupabaseAuthMode mode,
    bool forceRefreshToken = false,
  }) async {
    switch (mode) {
      case SupabaseAuthMode.legacyAnon:
        return legacyClient;
      case SupabaseAuthMode.firebaseThirdPartyAuth:
        final provider = _tokenProvider;
        if (provider == null) {
          throw StateError(
            'Firebase Third-Party Auth token provider belum dikonfigurasi.',
          );
        }
        final token = await provider(forceRefresh: forceRefreshToken);
        if (token == null || token.trim().isEmpty) {
          throw StateError(
            'Sesi autentikasi Firebase tidak aktif. Operasi Storage ditolak.',
          );
        }
        final client = firebaseTpaClient;
        if (client == null) {
          throw StateError(
            'Supabase Firebase TPA client belum diinisialisasi.',
          );
        }
        return client;
    }
  }

  /// Disposes any standalone clients created by this registry.
  Future<void> dispose({bool disposeLegacy = false}) async {
    if (firebaseTpaClient != null) {
      await firebaseTpaClient!.dispose();
    }
    if (disposeLegacy && legacyClient != null) {
      await legacyClient!.dispose();
    }
  }
}
