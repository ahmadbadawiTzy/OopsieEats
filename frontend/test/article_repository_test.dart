import 'package:flutter_test/flutter_test.dart';
import 'package:oopsieeats/core/failures/failure.dart';
import 'package:oopsieeats/features/articles/data/datasources/remote/article_firestore_datasource.dart';
import 'package:oopsieeats/features/articles/data/models/article_models.dart';
import 'package:oopsieeats/features/articles/data/repositories/article_repository_impl.dart';
import 'package:oopsieeats/features/articles/domain/repositories/article_repository_contract.dart';
import 'package:oopsieeats/infrastructure/firebase/firebase_service.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('Article Models & Serialization Tests', () {
    test('ArticleModel.fromJson parses correctly', () {
      final json = {
        'id': 1,
        'title': 'Panduan Gizi Seimbang',
        'slug': 'panduan-gizi-seimbang',
        'excerpt': 'Mengenal piring makanku...',
        'content_markdown': '### Isi Panduan Gizi...',
        'category_id': 2,
        'category_name': 'Edukasi',
        'author_name': 'Dr. Nutrisi',
        'cover_image_url': 'https://images.unsplash.com/photo-1498837167922',
        'status': 'published',
        'published_at': '2026-10-24T00:00:00.000Z',
        'created_at': '2026-10-24T00:00:00.000Z',
      };

      final item = ArticleModel.fromJson(json).toEntity();
      expect(item.id, 1);
      expect(item.title, 'Panduan Gizi Seimbang');
      expect(item.slug, 'panduan-gizi-seimbang');
      expect(item.excerpt, 'Mengenal piring makanku...');
      expect(
        item.coverImageUrl,
        'https://images.unsplash.com/photo-1498837167922',
      );
      expect(item.contentMarkdown, '### Isi Panduan Gizi...');
      expect(item.categoryId, 2);
      expect(item.categoryName, 'Edukasi');
      expect(item.authorName, 'Dr. Nutrisi');
      expect(item.status, 'published');
      expect(item.publishedAt, '2026-10-24T00:00:00.000Z');
    });

    test('ArticleModel handles null cover_image_url gracefully', () {
      final json = {'id': 2, 'title': 'Tanpa Gambar', 'slug': 'tanpa-gambar'};
      final item = ArticleModel.fromJson(json).toEntity();
      expect(item.coverImageUrl, isNull);
    });

    test('CategoryModel.fromJson parses correctly', () {
      final json = {
        'id': 10,
        'name': 'Diet Sehat',
        'slug': 'diet-sehat',
        'description': 'Artikel seputar diet sehat',
      };

      final cat = CategoryModel.fromJson(json).toEntity();
      expect(cat.id, 10);
      expect(cat.name, 'Diet Sehat');
      expect(cat.slug, 'diet-sehat');
      expect(cat.description, 'Artikel seputar diet sehat');
    });

    test('AnnouncementModel.fromJson parses correctly', () {
      final json = {
        'id': 100,
        'title': 'Fitur Baru Tersedia',
        'message': 'Pemindaian makanan kini berjalan langsung di HP Anda.',
        'type': 'info',
        'is_active': true,
      };

      final ann = AnnouncementModel.fromJson(json).toEntity();
      expect(ann.id, 100);
      expect(ann.title, 'Fitur Baru Tersedia');
      expect(ann.type, 'info');
      expect(ann.isActive, true);
    });
  });

  group('ArticleRepository Uninitialized / Offline Tests', () {
    late IArticleRepository articleRepository;

    setUp(() {
      articleRepository = ArticleRepositoryImpl(
        ArticleFirestoreDataSource(const FirebaseService()),
      );
    });

    test('getArticles returns empty list when uninitialized', () async {
      final res = await articleRepository.getArticles(limit: 5);
      expect(res.isSuccess, isTrue);
      final page = res.dataOrNull!;
      expect(page.items, isEmpty);
      expect(page.total, 0);
    });

    test(
      'getArticleDetail returns NotFoundFailure on uninitialized Firestore',
      () async {
        final res = await articleRepository.getArticleDetail(
          'panduan-gizi-seimbang',
        );
        expect(res.isFailure, isTrue);
        expect(
          res.failureOrNull,
          isA<NotFoundFailure>().having(
            (e) => e.code,
            'code',
            'ARTICLE_NOT_FOUND',
          ),
        );
      },
    );

    test('getCategories returns empty list when uninitialized', () async {
      final res = await articleRepository.getCategories();
      expect(res.isSuccess, isTrue);
      expect(res.dataOrNull, isEmpty);
    });

    test(
      'getActiveAnnouncements returns empty list when uninitialized',
      () async {
        final res = await articleRepository.getActiveAnnouncements();
        expect(res.isSuccess, isTrue);
        expect(res.dataOrNull, isEmpty);
      },
    );

    test('invalidateCache cleans in-memory state cleanly without error', () {
      expect(() => articleRepository.invalidateCache(), returnsNormally);
    });
  });
}
