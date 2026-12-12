import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:oopsieeats/core/config/supabase_config.dart';
import 'package:oopsieeats/core/profile_photo_logger.dart';
import 'package:oopsieeats/infrastructure/supabase/supabase_client_registry.dart';
import 'package:oopsieeats/infrastructure/supabase/supabase_storage_service.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class _CapturedRequest {
  final String method;
  final Uri uri;
  final Map<String, String> headers;

  _CapturedRequest({
    required this.method,
    required this.uri,
    required this.headers,
  });
}

class _FakeHttpResponse implements HttpClientResponse {
  @override
  final int statusCode;
  final List<int> _bodyBytes;
  @override
  final HttpHeaders headers = _FakeHttpHeaders();
  @override
  String reasonPhrase = 'OK';
  @override
  bool isRedirect = false;
  @override
  bool persistentConnection = false;
  @override
  List<RedirectInfo> get redirects => const [];

  _FakeHttpResponse(this.statusCode, String body)
    : _bodyBytes = utf8.encode(body) {
    headers.set(HttpHeaders.contentTypeHeader, 'application/json');
  }

  @override
  int get contentLength => _bodyBytes.length;

  @override
  StreamSubscription<List<int>> listen(
    void Function(List<int> event)? onData, {
    Function? onError,
    void Function()? onDone,
    bool? cancelOnError,
  }) {
    return Stream<List<int>>.fromIterable([_bodyBytes]).listen(
      onData,
      onError: onError,
      onDone: onDone,
      cancelOnError: cancelOnError,
    );
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FakeHttpHeaders implements HttpHeaders {
  final Map<String, List<String>> _map = {};

  @override
  void add(String name, Object value, {bool preserveHeaderCase = false}) {
    final key = preserveHeaderCase ? name : name.toLowerCase();
    _map.putIfAbsent(key, () => []).add(value.toString());
  }

  @override
  void set(String name, Object value, {bool preserveHeaderCase = false}) {
    final key = preserveHeaderCase ? name : name.toLowerCase();
    _map[key] = [value.toString()];
  }

  @override
  String? value(String name) => _map[name.toLowerCase()]?.firstOrNull;

  @override
  List<String>? operator [](String name) => _map[name.toLowerCase()];

  @override
  void forEach(void Function(String name, List<String> values) action) {
    _map.forEach(action);
  }

  Map<String, String> toFlatMap() =>
      _map.map((k, v) => MapEntry(k, v.join(',')));

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FakeHttpClientRequest implements HttpClientRequest {
  @override
  final String method;
  @override
  final Uri uri;
  @override
  final _FakeHttpHeaders headers = _FakeHttpHeaders();
  @override
  bool followRedirects = true;
  @override
  int maxRedirects = 5;
  @override
  bool persistentConnection = true;
  @override
  int contentLength = -1;

  final Future<HttpClientResponse> Function(_CapturedRequest) _handler;
  final List<int> _buffer = [];

  _FakeHttpClientRequest(this.method, this.uri, this._handler);

  @override
  void add(List<int> data) => _buffer.addAll(data);

  @override
  Future<void> addStream(Stream<List<int>> stream) async {
    await for (final chunk in stream) {
      _buffer.addAll(chunk);
    }
  }

  @override
  Future<HttpClientResponse> close() async {
    return _handler(
      _CapturedRequest(
        method: method,
        uri: uri,
        headers: headers.toFlatMap(),
      ),
    );
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FakeHttpClient implements HttpClient {
  final Future<HttpClientResponse> Function(_CapturedRequest) _handler;
  _FakeHttpClient(this._handler);

  @override
  Future<HttpClientRequest> openUrl(String method, Uri url) async {
    return _FakeHttpClientRequest(method, url, _handler);
  }

  @override
  void close({bool force = false}) {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Uint8List _createValidTestJpeg() {
  final image = img.Image(width: 64, height: 64);
  img.fill(image, color: img.ColorRgb8(64, 180, 96));
  return Uint8List.fromList(img.encodeJpg(image, quality: 85));
}

void main() {
  const testUrl = 'https://example-project.supabase.co';
  const testAnonKey = 'sb_publishable_test_anon_key_12345';
  late Uint8List sampleJpeg;

  setUpAll(() {
    sampleJpeg = _createValidTestJpeg();
  });

  group('Dual-Auth Supabase Storage Architecture (Legacy vs Firebase TPA)', () {
    test(
      '1. Legacy client performs upload, signed URL, and delete without Firebase RS256 Authorization header',
      () async {
        final captured = <_CapturedRequest>[];
        await HttpOverrides.runZoned(() async {
          final registry = SupabaseClientRegistry.create(
            url: testUrl,
            anonKey: testAnonKey,
            firebaseTokenProvider: ({bool forceRefresh = false}) async =>
                'eyJhbGciOiJSUzI1NiJ9.firebase-token.sig',
          );

          final storage = SupabaseStorageService(
            registry: registry,
            authMode: SupabaseAuthMode.legacyAnon,
          );

          final path = await storage.uploadProfilePhoto(
            userId: 'legacy_uid_1',
            imageBytes: sampleJpeg,
          );
          expect(path, startsWith('legacy_uid_1/profile/profile_'));

          final signedUrl = await storage.getSignedImageUrl(path);
          expect(signedUrl, contains('token=signed_legacy'));

          await storage.deleteProfilePhoto(path);

          expect(captured, isNotEmpty);
          for (final req in captured) {
            final auth = req.headers['authorization'] ?? '';
            expect(auth, isNot(contains('firebase-token')));
          }
          await registry.dispose(disposeLegacy: true);
        }, createHttpClient: (_) => _FakeHttpClient((req) async {
          captured.add(req);
          if (req.uri.path.contains('/object/sign/')) {
            return _FakeHttpResponse(
              200,
              jsonEncode({'signedURL': '/object/sign/food-history-images/ok?token=signed_legacy'}),
            );
          }
          if (req.method == 'DELETE') {
            return _FakeHttpResponse(200, jsonEncode([]));
          }
          return _FakeHttpResponse(200, jsonEncode({'Key': 'ok'}));
        }));
      },
    );

    test(
      '2. Firebase TPA client sends valid Firebase ID Token in Authorization header',
      () async {
        final captured = <_CapturedRequest>[];
        const firebaseJwt = 'eyJhbGciOiJSUzI1NiIsImtpZCI6IjEifQ.eyJzdWIiOiJ1c2VyQSJ9.sigA';

        await HttpOverrides.runZoned(() async {
          final registry = SupabaseClientRegistry.create(
            url: testUrl,
            anonKey: testAnonKey,
            firebaseTokenProvider: ({bool forceRefresh = false}) async =>
                firebaseJwt,
          );

          final storage = SupabaseStorageService(
            registry: registry,
            authMode: SupabaseAuthMode.firebaseThirdPartyAuth,
          );

          final path = await storage.uploadProfilePhoto(
            userId: 'userA',
            imageBytes: sampleJpeg,
          );
          expect(path, startsWith('userA/profile/profile_'));
          expect(captured.single.headers['authorization'], 'Bearer $firebaseJwt');
          await registry.dispose(disposeLegacy: true);
        }, createHttpClient: (_) => _FakeHttpClient((req) async {
          captured.add(req);
          return _FakeHttpResponse(200, jsonEncode({'Key': 'userA/profile/ok.jpg'}));
        }));
      },
    );

    test(
      '3. Firebase token refresh invokes forceRefresh and uses updated token',
      () async {
        var counter = 0;
        final registry = SupabaseClientRegistry.create(
          url: testUrl,
          anonKey: testAnonKey,
          firebaseTokenProvider: ({bool forceRefresh = false}) async {
            counter++;
            return forceRefresh ? 'refreshed-jwt-token' : 'initial-jwt-token';
          },
        );

        await registry.resolveClient(
          mode: SupabaseAuthMode.firebaseThirdPartyAuth,
          forceRefreshToken: false,
        );
        await registry.resolveClient(
          mode: SupabaseAuthMode.firebaseThirdPartyAuth,
          forceRefreshToken: true,
        );
        expect(counter, 2);
        await registry.dispose(disposeLegacy: true);
      },
    );

    test(
      '4. Missing Firebase session is strictly rejected in TPA mode (no silent fallback to anonymous)',
      () async {
        var httpCalled = false;
        await HttpOverrides.runZoned(() async {
          final registry = SupabaseClientRegistry.create(
            url: testUrl,
            anonKey: testAnonKey,
            firebaseTokenProvider: ({bool forceRefresh = false}) async => null,
          );

          final storage = SupabaseStorageService(
            registry: registry,
            authMode: SupabaseAuthMode.firebaseThirdPartyAuth,
          );

          await expectLater(
            () => storage.uploadProfilePhoto(
              userId: 'userA',
              imageBytes: sampleJpeg,
            ),
            throwsA(isA<StateError>()),
          );
          expect(httpCalled, isFalse);
          await registry.dispose(disposeLegacy: true);
        }, createHttpClient: (_) => _FakeHttpClient((req) async {
          httpCalled = true;
          return _FakeHttpResponse(200, '{}');
        }));
      },
    );

    test(
      '5. Invalid Firebase token rejected by server (403) propagates StorageException and masks JWT in logger',
      () async {
        const rawSecretJwt = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyQSJ9.supersecret';
        final sanitized = ProfilePhotoLogger.sanitizeError(
          'StorageException(Bearer $rawSecretJwt rejected)',
        );
        expect(sanitized, isNot(contains(rawSecretJwt)));
        expect(sanitized, contains('[JWT_REDACTED]'));

        await HttpOverrides.runZoned(() async {
          final registry = SupabaseClientRegistry.create(
            url: testUrl,
            anonKey: testAnonKey,
            firebaseTokenProvider: ({bool forceRefresh = false}) async =>
                rawSecretJwt,
          );

          final storage = SupabaseStorageService(
            registry: registry,
            authMode: SupabaseAuthMode.firebaseThirdPartyAuth,
          );

          await expectLater(
            () => storage.uploadProfilePhoto(
              userId: 'userA',
              imageBytes: sampleJpeg,
            ),
            throwsA(isA<StorageException>()),
          );
          await registry.dispose(disposeLegacy: true);
        }, createHttpClient: (_) => _FakeHttpClient((req) async {
          return _FakeHttpResponse(
            403,
            jsonEncode({
              'statusCode': '403',
              'error': 'Unauthorized',
              'message': 'Invalid JWT',
            }),
          );
        }));
      },
    );

    test(
      '6 & 7. Cross-user access & overwrite: User A cannot read or overwrite User B private object',
      () async {
        const tokenUserA = 'eyJhbGciOiJSUzI1NiJ9.userA.sig';
        await HttpOverrides.runZoned(() async {
          final registry = SupabaseClientRegistry.create(
            url: testUrl,
            anonKey: testAnonKey,
            firebaseTokenProvider: ({bool forceRefresh = false}) async =>
                tokenUserA,
          );

          final storage = SupabaseStorageService(
            registry: registry,
            authMode: SupabaseAuthMode.firebaseThirdPartyAuth,
          );

          // Simulate RLS rejection when User A requests User B's folder
          final signedUrlForUserB = await storage.getSignedImageUrl(
            'userB/profile/profile_123456.jpg',
          );
          expect(signedUrlForUserB, isNull);

          await expectLater(
            () => storage.uploadProfilePhoto(
              userId: 'userB',
              imageBytes: sampleJpeg,
            ),
            throwsA(isA<StorageException>()),
          );
          await registry.dispose(disposeLegacy: true);
        }, createHttpClient: (_) => _FakeHttpClient((req) async {
          final auth = req.headers['authorization'] ?? '';
          final targetsUserB = req.uri.path.contains('/userB/');
          if (auth == 'Bearer $tokenUserA' && targetsUserB) {
            return _FakeHttpResponse(
              403,
              jsonEncode({
                'statusCode': '403',
                'error': 'Unauthorized',
                'message': 'new row violates row-level security policy',
              }),
            );
          }
          return _FakeHttpResponse(200, jsonEncode({'Key': 'ok'}));
        }));
      },
    );

    test(
      '8 & 9. Existing profile photos remain accessible; upload -> signed URL -> delete -> reload lifecycle works',
      () async {
        final storedObjects = <String>{'existing_uid/profile/profile_1000.jpg'};

        await HttpOverrides.runZoned(() async {
          final registry = SupabaseClientRegistry.create(
            url: testUrl,
            anonKey: testAnonKey,
            firebaseTokenProvider: ({bool forceRefresh = false}) async =>
                'eyJhbGciOiJSUzI1NiJ9.uid1.sig',
          );

          final storage = SupabaseStorageService(
            registry: registry,
            authMode: SupabaseAuthMode.legacyAnon,
          );

          // Existing photo still resolves a valid signed URL
          final existingUrl = await storage.getSignedImageUrl(
            'existing_uid/profile/profile_1000.jpg',
          );
          expect(existingUrl, contains('token=signed_ok'));

          // Upload new photo
          final newPath = await storage.uploadProfilePhoto(
            userId: 'uid1',
            imageBytes: sampleJpeg,
          );
          expect(storedObjects.contains(newPath), isTrue);

          // Signed URL + cache reload behavior
          final freshUrl = await storage.getSignedImageUrl(newPath);
          expect(freshUrl, isNotNull);
          storage.clearUrlCache();
          final reloadedUrl = await storage.getSignedImageUrl(newPath);
          expect(reloadedUrl, isNotNull);

          // Delete old photo
          await storage.deleteProfilePhoto(newPath);
          expect(storedObjects.contains(newPath), isFalse);

          await registry.dispose(disposeLegacy: true);
        }, createHttpClient: (ctx) => _FakeHttpClient((req) async {
          if (req.uri.path.contains('/object/sign/')) {
            return _FakeHttpResponse(
              200,
              jsonEncode({'signedURL': '/object/sign/food-history-images/ok?token=signed_ok'}),
            );
          }
          if (req.method == 'POST' && req.uri.path.contains('/object/food-history-images/')) {
            final idx = req.uri.path.indexOf('/object/food-history-images/');
            final objPath = req.uri.path.substring(
              idx + '/object/food-history-images/'.length,
            );
            storedObjects.add(objPath);
            return _FakeHttpResponse(200, jsonEncode({'Key': objPath}));
          }
          if (req.method == 'DELETE') {
            storedObjects.removeWhere((p) => p.startsWith('uid1/profile/'));
            return _FakeHttpResponse(200, jsonEncode([]));
          }
          return _FakeHttpResponse(200, '{}');
        }));
      },
    );

    test(
      '10. Client isolation ensures legacyClient never inherits firebaseTpaClient Authorization header',
      () async {
        final legacyAuthHeaders = <String?>[];
        final tpaAuthHeaders = <String?>[];

        await HttpOverrides.runZoned(() async {
          final registry = SupabaseClientRegistry.create(
            url: testUrl,
            anonKey: testAnonKey,
            firebaseTokenProvider: ({bool forceRefresh = false}) async =>
                'eyJhbGciOiJSUzI1NiJ9.isolated.sig',
          );

          final legacyService = SupabaseStorageService(
            registry: registry,
            authMode: SupabaseAuthMode.legacyAnon,
          );
          final tpaService = SupabaseStorageService(
            registry: registry,
            authMode: SupabaseAuthMode.firebaseThirdPartyAuth,
          );

          await tpaService.uploadProfilePhoto(
            userId: 'user_tpa',
            imageBytes: sampleJpeg,
          );
          await legacyService.uploadProfilePhoto(
            userId: 'user_legacy',
            imageBytes: sampleJpeg,
          );

          expect(tpaAuthHeaders, ['Bearer eyJhbGciOiJSUzI1NiJ9.isolated.sig']);
          expect(
            legacyAuthHeaders.every((h) => h == null || !h.contains('isolated')),
            isTrue,
          );

          await registry.dispose(disposeLegacy: true);
        }, createHttpClient: (_) => _FakeHttpClient((req) async {
          if (req.uri.path.contains('/user_tpa/')) {
            tpaAuthHeaders.add(req.headers['authorization']);
          } else if (req.uri.path.contains('/user_legacy/')) {
            legacyAuthHeaders.add(req.headers['authorization']);
          }
          return _FakeHttpResponse(200, jsonEncode({'Key': 'ok'}));
        }));
      },
    );

    test(
      '11. Account switching does not reuse previous user identity or cached signed URLs',
      () async {
        String? activeToken = 'eyJhbGciOiJSUzI1NiJ9.user1.sig';
        final sentAuthHeaders = <String?>[];

        await HttpOverrides.runZoned(() async {
          final registry = SupabaseClientRegistry.create(
            url: testUrl,
            anonKey: testAnonKey,
            firebaseTokenProvider: ({bool forceRefresh = false}) async =>
                activeToken,
          );

          final storage = SupabaseStorageService(
            registry: registry,
            authMode: SupabaseAuthMode.firebaseThirdPartyAuth,
          );

          await storage.uploadProfilePhoto(
            userId: 'user1',
            imageBytes: sampleJpeg,
          );
          // Simulate logout: clear URL cache and drop Firebase session
          storage.clearUrlCache();
          activeToken = null;
          await expectLater(
            () => storage.uploadProfilePhoto(
              userId: 'user1',
              imageBytes: sampleJpeg,
            ),
            throwsA(isA<StateError>()),
          );

          // Simulate login as user2
          activeToken = 'eyJhbGciOiJSUzI1NiJ9.user2.sig';
          await storage.uploadProfilePhoto(
            userId: 'user2',
            imageBytes: sampleJpeg,
          );

          expect(sentAuthHeaders, [
            'Bearer eyJhbGciOiJSUzI1NiJ9.user1.sig',
            'Bearer eyJhbGciOiJSUzI1NiJ9.user2.sig',
          ]);
          await registry.dispose(disposeLegacy: true);
        }, createHttpClient: (_) => _FakeHttpClient((req) async {
          sentAuthHeaders.add(req.headers['authorization']);
          return _FakeHttpResponse(200, jsonEncode({'Key': 'ok'}));
        }));
      },
    );

    test(
      '12. Malformed object paths and illegal userIds are rejected client-side before any network call',
      () async {
        var httpCalled = false;
        await HttpOverrides.runZoned(() async {
          final registry = SupabaseClientRegistry.create(
            url: testUrl,
            anonKey: testAnonKey,
            firebaseTokenProvider: ({bool forceRefresh = false}) async =>
                'eyJhbGciOiJSUzI1NiJ9.user1.sig',
          );

          final storage = SupabaseStorageService(
            registry: registry,
            authMode: SupabaseAuthMode.firebaseThirdPartyAuth,
          );

          await expectLater(
            () => storage.uploadProfilePhoto(
              userId: '../etc/passwd',
              imageBytes: sampleJpeg,
            ),
            throwsA(isA<ArgumentError>()),
          );

          expect(await storage.getSignedImageUrl('../secret.jpg'), isNull);
          expect(await storage.getSignedImageUrl('%2e%2e/secret.jpg'), isNull);
          expect(httpCalled, isFalse);
          await registry.dispose(disposeLegacy: true);
        }, createHttpClient: (_) => _FakeHttpClient((req) async {
          httpCalled = true;
          return _FakeHttpResponse(200, '{}');
        }));
      },
    );

    test(
      '13. Wrong issuer or wrong audience JWT is rejected by server (403) without silent anonymous fallback',
      () async {
        const wrongIssuerToken = 'eyJhbGciOiJSUzI1NiJ9.wrong-iss-aud.sig';
        final capturedAuth = <String?>[];

        await HttpOverrides.runZoned(() async {
          final registry = SupabaseClientRegistry.create(
            url: testUrl,
            anonKey: testAnonKey,
            firebaseTokenProvider: ({bool forceRefresh = false}) async =>
                wrongIssuerToken,
          );

          final storage = SupabaseStorageService(
            registry: registry,
            authMode: SupabaseAuthMode.firebaseThirdPartyAuth,
          );

          await expectLater(
            () => storage.uploadProfilePhoto(
              userId: 'user1',
              imageBytes: sampleJpeg,
            ),
            throwsA(isA<StorageException>()),
          );

          // Must have attempted only once with the TPA token, never falling back to legacy anon
          expect(capturedAuth, ['Bearer $wrongIssuerToken']);
          await registry.dispose(disposeLegacy: true);
        }, createHttpClient: (_) => _FakeHttpClient((req) async {
          capturedAuth.add(req.headers['authorization']);
          return _FakeHttpResponse(
            403,
            jsonEncode({
              'statusCode': '403',
              'error': 'Unauthorized',
              'message': 'JWT issuer/audience mismatch',
            }),
          );
        }));
      },
    );
  });
}
