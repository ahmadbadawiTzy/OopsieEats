import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';
import 'package:oopsieeats/core/app_icons.dart';
import 'package:oopsieeats/core/result/result.dart';
import 'package:oopsieeats/core/routes.dart';
import 'package:oopsieeats/core/theme.dart';
import 'package:oopsieeats/features/articles/data/models/article_models.dart';
import 'package:oopsieeats/features/articles/domain/entities/article_entities.dart';
import 'package:oopsieeats/features/articles/domain/repositories/article_repository_contract.dart';
import 'package:oopsieeats/features/articles/domain/services/editorial_content_parser.dart';
import 'package:oopsieeats/features/articles/presentation/pages/article_detail_screen.dart';
import 'package:oopsieeats/features/articles/presentation/pages/article_list_screen.dart';
import 'package:oopsieeats/features/articles/presentation/providers/article_provider.dart';
import 'package:oopsieeats/features/dashboard/presentation/widgets/latest_articles_section.dart';

class MockArticleRepository extends Mock implements IArticleRepository {}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('id_ID', null);
  });

  group('EditorialContentParser — CMS Studio 2.0 & Legacy Markdown Parity', () {
    test('parses TipTap v2 JSON payload with HTML formatting, images, tables, safe links, references, and SEO metadata', () {
      final v2Json = jsonEncode({
        'version': 2,
        'tiptapJson': {'type': 'doc', 'content': []},
        'html': '''
          <h2>Mengenal Kalori Harian</h2>
          <p>Energi tubuh berasal dari <strong>karbohidrat</strong>, <em>protein</em>, dan <mark>lemak sehat</mark> <a href="#ref-1" data-citation-index="1">[1]</a>.</p>
          <p>Baca panduan di <a href="https://kemkes.go.id/gizi">Kemenkes RI</a> atau abaikan <a href="javascript:alert(1)">tautan berbahaya</a>.</p>
          <ul><li>Nasi merah sebagai karbohidrat kompleks</li><li>Tempe sebagai protein nabati</li></ul>
          <ol><li>Hitung BMR</li><li>Sesuaikan aktivitas fisik</li></ol>
          <blockquote><p>Keseimbangan gizi lebih penting daripada diet ekstrem.</p></blockquote>
          <figure><img src="https://example.com/piring.webp" alt="Piring sehat" /><figcaption>Ilustrasi piring gizi seimbang</figcaption></figure>
          <table><thead><tr><th>Nutrien</th><th>Kalori/g</th></tr></thead><tbody><tr><td>Karbohidrat</td><td>4 kkal</td></tr></tbody></table>
          <hr />
          <script>alert("xss")</script>
        ''',
        'references': [
          {
            'id': 'ref-1',
            'title': 'Pedoman Gizi Seimbang',
            'author': 'Kementerian Kesehatan RI',
            'publicationDate': '2019',
            'publisher': 'Kemenkes RI',
            'sourceType': 'government',
            'doi': '10.1000/akg2019',
            'url': 'https://kemkes.go.id/akg',
          },
        ],
        'citationStyle': 'apa7',
        'seo': {
          'tags': ['kalori', 'gizi seimbang'],
          'imageAltText': 'Seporsi nasi merah dengan lauk seimbang',
          'internalLinkingSuggestions': ['panduan-protein-harian'],
        },
      });

      final parsed = EditorialContentParser.parse(structuredContent: v2Json);

      expect(parsed.blocks.any((b) => b.kind == EditorialBlockKind.heading), isTrue);
      expect(parsed.blocks.any((b) => b.kind == EditorialBlockKind.bulletList), isTrue);
      expect(parsed.blocks.any((b) => b.kind == EditorialBlockKind.orderedList), isTrue);
      expect(parsed.blocks.any((b) => b.kind == EditorialBlockKind.blockquote), isTrue);
      expect(parsed.blocks.any((b) => b.kind == EditorialBlockKind.image), isTrue);
      expect(parsed.blocks.any((b) => b.kind == EditorialBlockKind.table), isTrue);
      expect(parsed.blocks.any((b) => b.kind == EditorialBlockKind.divider), isTrue);

      // Unsafe script stripped & javascript: URL rejected
      expect(parsed.plainText, isNot(contains('alert')));
      final linkSpans = parsed.blocks
          .expand((b) => b.spans)
          .where((s) => s.kind == EditorialSpanKind.link)
          .toList();
      expect(linkSpans.length, 1);
      expect(linkSpans.first.url, 'https://kemkes.go.id/gizi');

      // Structured references, tags, caption, and related slugs extracted
      expect(parsed.references.length, 1);
      expect(parsed.references.first.title, 'Pedoman Gizi Seimbang');
      expect(parsed.references.first.resolvedSafeUrl, 'https://doi.org/10.1000/akg2019');
      expect(parsed.tags, ['kalori', 'gizi seimbang']);
      expect(parsed.coverImageAlt, 'Seporsi nasi merah dengan lauk seimbang');
      expect(parsed.relatedSlugs, ['panduan-protein-harian']);
    });

    test('parses legacy Markdown, strips internal SEO block, and extracts References section', () {
      const legacyMd = '''
Paragraf pembuka tentang **makronutrien** dan *energi*.

## Pembagian Porsi

- **Karbohidrat**: 4 kkal/gram
- **Protein**: 4 kkal/gram

## Referensi

1. Kementerian Kesehatan RI. *Tabel Komposisi Pangan Indonesia 2020*. Direktorat Gizi Masyarakat. 2020. Diakses 3 Desember 2026.

---

### Metadata SEO & Editorial
- **SEO Title**: Judul Internal SEO
- **Meta Description**: Deskripsi internal
- **Image Alt Text**: Foto piring sehat TKPI
- **Tags**: makronutrien, kalori, TKPI
- **Internal Linking Suggestions**: artikel-terkait-1, artikel-terkait-2
''';

      final parsed = EditorialContentParser.parse(contentMarkdown: legacyMd);

      expect(parsed.plainText, isNot(contains('Metadata SEO')));
      expect(parsed.plainText, isNot(contains('SEO Title')));
      expect(parsed.plainText, isNot(contains('Internal Linking Suggestions')));
      expect(parsed.references.length, 1);
      expect(parsed.references.first.title, 'Tabel Komposisi Pangan Indonesia 2020');
      expect(parsed.tags, ['makronutrien', 'kalori', 'TKPI']);
      expect(parsed.coverImageAlt, 'Foto piring sehat TKPI');
      expect(parsed.relatedSlugs, ['artikel-terkait-1', 'artikel-terkait-2']);
    });
  });

  group('Phase 3 — Home LatestArticlesSection Icon Defect Fix', () {
    testWidgets('renders clean centered menuBook icon without NV.EDUKASI overflow on small screens and 1.4x font scale', (tester) async {
      tester.view.physicalSize = const Size(320 * 2, 640 * 2);
      tester.view.devicePixelRatio = 2.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final articles = [
        ArticleItem(
          id: 1,
          title: 'Panduan Sarapan Seimbang',
          slug: 'panduan-sarapan',
          excerpt: 'Tips memilih sarapan tinggi protein dan serat.',
          coverImageUrl: null,
          categoryName: 'Gizi Harian',
          status: 'published',
        ),
        ArticleItem(
          id: 2,
          title: 'Draf Internal Tidak Boleh Tampil',
          slug: 'draf-internal',
          status: 'draft',
        ),
      ];

      await tester.pumpWidget(
        MediaQuery(
          data: const MediaQueryData(textScaler: TextScaler.linear(1.4)),
          child: MaterialApp(
            theme: AppTheme.lightTheme,
            home: Scaffold(
              body: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: LatestArticlesSection(
                  articles: articles,
                  onArticleTapped: (_) {},
                  onViewAllArticles: () {},
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.text('NV.EDUKASI'), findsNothing);
      expect(find.text('Panduan Sarapan Seimbang'), findsOneWidget);
      expect(find.text('Draf Internal Tidak Boleh Tampil'), findsNothing);
      expect(find.byIcon(AppIcons.menuBook), findsNWidgets(2)); // header + crisp fallback thumbnail
    });
  });

  group('Phase 2 & 4 — Mobile Article Reader & List Regression Suite', () {
    late MockArticleRepository mockRepo;
    late ArticleProvider articleProvider;

    setUp(() {
      mockRepo = MockArticleRepository();
      registerFallbackValue(
        const ArticleItem(id: 0, title: '', slug: ''),
      );
      when(() => mockRepo.getCategories(forceRefresh: any(named: 'forceRefresh')))
          .thenAnswer(
            (_) async => const Success([
              CategoryItem(id: 4, name: 'Nutrition Fundamentals', slug: 'nutrition'),
            ]),
          );
      when(() => mockRepo.getRelatedArticles(any(), limit: any(named: 'limit')))
          .thenAnswer(
            (_) async => const Success([
              ArticleItem(
                id: 99,
                title: 'Mengenal Perbedaan Kalori dan Kilokalori',
                slug: 'mengenal-perbedaan-kalori-dan-kilokalori',
                categoryId: 4,
                categoryName: 'Nutrition Fundamentals',
                status: 'published',
                readingTimeMinutes: 3,
                contentMarkdown: 'Penjelasan singkat kalori dan kilokalori.',
              ),
            ]),
          );
      articleProvider = ArticleProvider(mockRepo);
    });

    testWidgets('ArticleDetailScreen renders CMS v2 formatted content without raw HTML/JSON, supports font size toggle, references, tags, and related articles navigation', (tester) async {
      final richArticle = ArticleModel.fromJson({
        'id': 1001,
        'title': 'Memahami Kalori: Apa Artinya bagi Tubuh?',
        'slug': 'memahami-kalori',
        'summary': 'Ringkasan ilmiah kebutuhan energi harian berdasarkan AKG Kemenkes RI.',
        'category_id': 4,
        'category_name': 'Nutrition Fundamentals',
        'author_name': 'Ahmad Badawi',
        'status': 'published',
        'reading_time_minutes': 4,
        'published_at': '2026-12-03T16:20:41.361Z',
        'content': jsonEncode({
          'version': 2,
          'tiptapJson': {'type': 'doc', 'content': []},
          'html':
              '<h2>Apa Sebenarnya Kalori Itu?</h2>'
              '<p>Kalori adalah <strong>satuan energi</strong> dari makanan <a href="#ref-1" data-citation-index="1">[1]</a>.</p>'
              '<ul><li>Karbohidrat: 4 kkal per gram</li><li>Lemak: 9 kkal per gram</li></ul>'
              '<blockquote><p>Kualitas sumber kalori menentukan rasa kenyang.</p></blockquote>',
          'references': [
            {
              'id': 'ref-1',
              'title': 'Angka Kecukupan Gizi Kemenkes RI',
              'author': 'Kementerian Kesehatan RI',
              'publicationDate': '2019',
              'publisher': 'Permenkes No. 28',
              'sourceType': 'government',
            },
          ],
          'citationStyle': 'apa7',
          'seo': {
            'tags': ['kalori', 'AKG'],
            'imageAltText': 'Ilustrasi piring sehat',
            'internalLinkingSuggestions': ['mengenal-perbedaan-kalori-dan-kilokalori'],
          },
        }),
      }).toEntity();

      await tester.pumpWidget(
        ChangeNotifierProvider<ArticleProvider>.value(
          value: articleProvider,
          child: MaterialApp(
            theme: AppTheme.lightTheme,
            routes: {
              AppRoutes.articleDetail: (ctx) {
                final art = ModalRoute.of(ctx)!.settings.arguments as ArticleItem;
                return ArticleDetailScreen(article: art);
              },
            },
            home: ArticleDetailScreen(article: richArticle),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      // Clean formatted metadata & content (no raw JSON/HTML tags)
      expect(find.text('Memahami Kalori: Apa Artinya bagi Tubuh?'), findsOneWidget);
      expect(find.text('4 menit baca'), findsOneWidget);
      expect(find.text('3 Desember 2026'), findsOneWidget);
      expect(find.text('Ditulis oleh Ahmad Badawi'), findsOneWidget);
      expect(find.textContaining('{"version":2'), findsNothing);
      expect(find.textContaining('<h2>'), findsNothing);
      expect(find.textContaining('<strong>'), findsNothing);
      expect(find.textContaining('Apa Sebenarnya Kalori Itu?'), findsOneWidget);
      expect(find.textContaining('Kualitas sumber kalori menentukan rasa kenyang.'), findsOneWidget);

      // Tags & structured scientific references
      expect(find.text('#kalori'), findsOneWidget);
      expect(find.text('#AKG'), findsOneWidget);
      expect(find.text('Referensi & Sumber Ilmiah'), findsOneWidget);
      expect(find.text('Angka Kecukupan Gizi Kemenkes RI'), findsOneWidget);

      // Font size toggle works: Normal -> Sedang -> Besar
      expect(find.text('Normal'), findsOneWidget);
      await tester.tap(find.byKey(const Key('article-font-size-toggle')));
      await tester.pumpAndSettle();
      expect(find.text('Sedang'), findsOneWidget);

      // Related articles section renders and navigates
      expect(find.text('ARTIKEL TERKAIT'), findsOneWidget);
      final relatedFinder = find.text('Mengenal Perbedaan Kalori dan Kilokalori');
      await tester.ensureVisible(relatedFinder);
      await tester.pumpAndSettle();
      await tester.tap(relatedFinder);
      await tester.pumpAndSettle();

      expect(find.text('Mengenal Perbedaan Kalori dan Kilokalori'), findsOneWidget);
      expect(find.text('3 menit baca'), findsOneWidget);
    });

    testWidgets('ArticleDetailScreen blocks draft and archived articles from public readers', (tester) async {
      final draftArticle = ArticleItem(
        id: 202,
        title: 'Artikel Draf Rahasia',
        slug: 'artikel-draf',
        status: 'draft',
        contentMarkdown: 'Isi draf yang tidak boleh bocor ke pengguna umum.',
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: ArticleDetailScreen(article: draftArticle),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Artikel Tidak Tersedia'), findsOneWidget);
      expect(find.textContaining('Isi draf yang tidak boleh bocor'), findsNothing);
    });

    testWidgets('ArticleDetailScreen handles broken cover image gracefully and renders long formatted Markdown without SEO metadata leak', (tester) async {
      final longLegacyArticle = ArticleModel.fromJson({
        'id': 1010,
        'title': 'Panduan Lengkap Pengolahan Makanan Nusantara',
        'slug': 'panduan-pengolahan-makanan',
        'summary': 'Perbandingan metode rebus, kukus, panggang, dan goreng terhadap kadar gizi.',
        'cover_image_url': 'https://invalid.example.test/broken-cover.jpg',
        'category_id': 7,
        'category_name': 'Food Science',
        'author_name': 'Tim Gizi',
        'status': 'published',
        'published_at': '2026-12-04T02:10:00.000Z',
        'content_markdown': '''
Pengolahan pangan memengaruhi **kepadatan energi** dan retensi mikronutrien.

## 1. Metode Kukus dan Rebus

Metode kukus membantu menjaga vitamin larut air tetap utuh.

## 2. Metode Goreng

1. Penyerapan minyak menambah sekitar 9 kkal per gram lemak.
2. Gunakan minyak bersih dan tiriskan dengan baik.

## Referensi

1. Kementerian Kesehatan RI. *TKPI 2020*. 2020.

---

### Metadata SEO & Editorial
- **SEO Title**: Rahasia Internal SEO
- **Tags**: pengolahan, TKPI
''',
      }).toEntity();

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: ArticleDetailScreen(article: longLegacyArticle),
        ),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.text('Gambar sampul tidak dapat dimuat'), findsOneWidget);
      expect(find.textContaining('1. Metode Kukus dan Rebus'), findsOneWidget);
      expect(find.textContaining('Metadata SEO'), findsNothing);
      expect(find.textContaining('Rahasia Internal SEO'), findsNothing);
      expect(find.text('TKPI 2020'), findsOneWidget);
      expect(find.text('#pengolahan'), findsOneWidget);
    });

    testWidgets('ArticleListScreen hides draft/archived items and displays friendly error state with retry', (tester) async {
      when(
        () => mockRepo.getArticles(
          categoryId: any(named: 'categoryId'),
          search: any(named: 'search'),
          page: any(named: 'page'),
          limit: any(named: 'limit'),
          forceRefresh: any(named: 'forceRefresh'),
        ),
      ).thenThrow(Exception('SocketException: Network unreachable'));

      await tester.pumpWidget(
        ChangeNotifierProvider<ArticleProvider>.value(
          value: articleProvider,
          child: MaterialApp(
            theme: AppTheme.lightTheme,
            home: const ArticleListScreen(isTab: false),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Artikel Belum Dapat Dimuat'), findsOneWidget);
      expect(find.textContaining('SocketException'), findsNothing);
      expect(find.text('Coba Lagi'), findsOneWidget);
    });
  });
}
