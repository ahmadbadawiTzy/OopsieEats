import 'package:provider/provider.dart';
import 'package:provider/single_child_widget.dart';
import 'package:oopsieeats/app/di/core_module.dart';
import 'package:oopsieeats/app/router/app_router.dart';
import 'package:oopsieeats/app/router/app_routes.dart';
import 'package:oopsieeats/core/ai/agent_tool.dart';
import 'package:oopsieeats/core/storage/media_storage_gateway.dart';
import 'package:oopsieeats/core/storage/session_storage.dart';
import 'package:oopsieeats/features/account_deletion/data/datasources/remote/account_deletion_remote_datasource.dart';
import 'package:oopsieeats/features/account_deletion/data/repositories/account_deletion_repository_impl.dart';
import 'package:oopsieeats/features/account_deletion/domain/repositories/account_deletion_repository_contract.dart';
import 'package:oopsieeats/features/account_deletion/domain/usecases/delete_account_usecase.dart';
import 'package:oopsieeats/features/articles/data/datasources/remote/article_firestore_datasource.dart';
import 'package:oopsieeats/features/articles/data/repositories/article_repository_impl.dart';
import 'package:oopsieeats/features/articles/domain/repositories/article_repository_contract.dart';
import 'package:oopsieeats/features/articles/domain/usecases/article_usecases.dart';
import 'package:oopsieeats/features/articles/presentation/providers/article_provider.dart';
import 'package:oopsieeats/features/authentication/data/datasources/local/auth_local_datasource.dart';
import 'package:oopsieeats/features/authentication/data/datasources/remote/firebase_auth_remote_datasource.dart';
import 'package:oopsieeats/features/authentication/data/repositories/auth_repository_impl.dart';
import 'package:oopsieeats/features/authentication/domain/repositories/auth_repository_contract.dart';
import 'package:oopsieeats/features/authentication/domain/usecases/auth_usecases.dart';
import 'package:oopsieeats/features/authentication/presentation/providers/auth_provider.dart';
import 'package:oopsieeats/features/biodata/domain/usecases/biodata_usecases.dart';
import 'package:oopsieeats/features/dashboard/data/datasources/remote/dashboard_remote_datasource.dart';
import 'package:oopsieeats/features/dashboard/data/repositories/dashboard_repository_impl.dart';
import 'package:oopsieeats/features/dashboard/domain/repositories/dashboard_repository_contract.dart';
import 'package:oopsieeats/features/dashboard/domain/usecases/get_daily_dashboard_usecase.dart';
import 'package:oopsieeats/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:oopsieeats/features/food_scanning/data/datasources/local/food_seed_local_datasource.dart';
import 'package:oopsieeats/features/food_scanning/data/datasources/local/yolo_ml_datasource.dart';
import 'package:oopsieeats/features/food_scanning/data/datasources/remote/food_firestore_datasource.dart';
import 'package:oopsieeats/features/food_scanning/data/repositories/food_repository_impl.dart';
import 'package:oopsieeats/features/food_scanning/domain/repositories/food_repository_contract.dart';
import 'package:oopsieeats/features/food_scanning/domain/usecases/food_scanning_usecases.dart';
import 'package:oopsieeats/features/food_scanning/presentation/providers/scan_flow_provider.dart';
import 'package:oopsieeats/features/meal_history/data/datasources/remote/meal_firestore_datasource.dart';
import 'package:oopsieeats/features/meal_history/data/repositories/meal_repository_impl.dart';
import 'package:oopsieeats/features/meal_history/domain/repositories/meal_repository_contract.dart';
import 'package:oopsieeats/features/meal_history/domain/usecases/meal_history_usecases.dart';
import 'package:oopsieeats/features/meal_history/presentation/providers/meal_history_provider.dart';
import 'package:oopsieeats/features/profile/data/datasources/remote/profile_firestore_datasource.dart';
import 'package:oopsieeats/features/profile/data/repositories/profile_repository_impl.dart';
import 'package:oopsieeats/features/profile/domain/repositories/profile_repository_contract.dart';
import 'package:oopsieeats/features/profile/domain/usecases/profile_usecases.dart';
import 'package:oopsieeats/features/profile/presentation/providers/profile_provider.dart';
import 'package:oopsieeats/infrastructure/ai/agent/agent_orchestrator.dart';
import 'package:oopsieeats/infrastructure/ai/agent/deterministic_tools.dart';
import 'package:oopsieeats/infrastructure/ai/yolo_detector.dart';

/// Centralized Clean Architecture Dependency Injection Container.
///
/// Wires:
/// Core/Infrastructure → Feature DataSources → Domain Repository Interfaces
/// → Domain UseCases → Presentation Providers.
class AppDependencies {
  final CoreModule core;

  // Domain Repository Contracts
  final IAuthRepository authRepository;
  final IAccountDeletionRepository accountDeletionRepository;
  final IProfileRepository profileRepository;
  final IFoodRepository foodRepository;
  final IMealRepository mealRepository;
  final IDashboardRepository dashboardRepository;
  final IArticleRepository articleRepository;

  // Offline-first Deterministic AI Orchestrator
  final AgentOrchestrator agentOrchestrator;

  // Presentation Providers
  final AuthProvider authProvider;
  final ProfileProvider profileProvider;
  final DashboardProvider dashboardProvider;
  final ScanFlowProvider scanFlowProvider;
  final MealHistoryProvider mealHistoryProvider;
  final ArticleProvider articleProvider;

  AppDependencies._({
    required this.core,
    required this.authRepository,
    required this.accountDeletionRepository,
    required this.profileRepository,
    required this.foodRepository,
    required this.mealRepository,
    required this.dashboardRepository,
    required this.articleRepository,
    required this.agentOrchestrator,
    required this.authProvider,
    required this.profileProvider,
    required this.dashboardProvider,
    required this.scanFlowProvider,
    required this.mealHistoryProvider,
    required this.articleProvider,
  });

  factory AppDependencies.create({CoreModule? coreModule}) {
    final core = coreModule ?? CoreModule.create();

    // 1. Feature DataSources
    final authLocalDs = AuthLocalDataSource(core.sessionStorage);
    final authRemoteDs = FirebaseAuthRemoteDataSource(
      firebase: core.firebaseService,
    );
    final accountDeletionRemoteDs = AccountDeletionRemoteDataSource(
      firebase: core.firebaseService,
      sessionStorage: core.sessionStorage,
      storageGateway: core.mediaStorageGateway,
    );
    final profileFirestoreDs = ProfileFirestoreDataSource(core.firebaseService);
    final foodFirestoreDs = FoodFirestoreDataSource(core.firebaseService);
    final foodSeedLocalDs = FoodSeedLocalDataSource();
    final yoloMlDs = YoloMlDataSource(core.yoloDetector);
    final mealFirestoreDs = MealFirestoreDataSource(
      firebase: core.firebaseService,
      sessionStorage: core.sessionStorage,
    );
    final dashboardRemoteDs = DashboardRemoteDataSource(
      firebase: core.firebaseService,
      sessionStorage: core.sessionStorage,
    );
    final articleFirestoreDs = ArticleFirestoreDataSource(core.firebaseService);

    // 2. Repositories bound through Domain Interfaces
    final IAuthRepository authRepo = AuthRepositoryImpl(
      remoteDataSource: authRemoteDs,
      localDataSource: authLocalDs,
    );
    final IAccountDeletionRepository accountDeletionRepo =
        AccountDeletionRepositoryImpl(accountDeletionRemoteDs);
    final IProfileRepository profileRepo = ProfileRepositoryImpl(
      firestoreDataSource: profileFirestoreDs,
      sessionStorage: core.sessionStorage,
      storageGateway: core.mediaStorageGateway,
    );
    final IFoodRepository foodRepo = FoodRepositoryImpl(
      remoteDataSource: foodFirestoreDs,
      localSeedDataSource: foodSeedLocalDs,
      mlDataSource: yoloMlDs,
    );
    final IMealRepository mealRepo = MealRepositoryImpl(
      firestoreDataSource: mealFirestoreDs,
      foodRepository: foodRepo,
      storageGateway: core.mediaStorageGateway,
    );
    final IDashboardRepository dashboardRepo = DashboardRepositoryImpl(
      dashboardRemoteDs,
    );
    final IArticleRepository articleRepo = ArticleRepositoryImpl(
      articleFirestoreDs,
    );

    // 3. Offline-first Hybrid AI Orchestrator
    final toolRegistry = ToolRegistry()
      ..register(FoodRecognitionTool(foodRepo))
      ..register(TKPIQueryTool(foodRepo))
      ..register(const NutritionLookupTool());
    final orchestrator = AgentOrchestrator(registry: toolRegistry);

    // 4. Domain UseCases
    final checkAuthStatus = CheckAuthStatusUseCase(authRepo);
    final loginWithEmail = LoginWithEmailUseCase(authRepo);
    final loginWithGoogle = LoginWithGoogleUseCase(authRepo);
    final registerUser = RegisterUserUseCase(authRepo);
    final sendPasswordReset = SendPasswordResetUseCase(authRepo);
    final logoutUseCase = LogoutUseCase(authRepo);
    final checkOnboarding = CheckOnboardingStatusUseCase(authRepo);
    final completeOnboarding = CompleteOnboardingUseCase(authRepo);
    final deleteAccount = DeleteAccountUseCase(accountDeletionRepo);

    final getUserProfile = GetUserProfileUseCase(profileRepo);
    final updateUserProfile = UpdateUserProfileUseCase(profileRepo);
    final uploadProfilePhoto = UploadProfilePhotoUseCase(profileRepo);
    final deleteProfilePhoto = DeleteProfilePhotoUseCase(profileRepo);
    final updateAvatar = UpdateAvatarUseCase(profileRepo);
    final saveBiodata = SaveBiodataUseCase(profileRepo);
    final deleteBiodata = DeleteBiodataUseCase(profileRepo);

    final getDailyDashboard = GetDailyDashboardUseCase(dashboardRepo);
    final getMealHistory = GetMealHistoryUseCase(mealRepo);
    final getMealDetail = GetMealDetailUseCase(mealRepo);
    final deleteMealRecord = DeleteMealRecordUseCase(mealRepo);

    final scanFood = ScanFoodUseCase(foodRepo);
    final searchFoods = SearchFoodsUseCase(foodRepo);
    final submitScannedMeal = SubmitScannedMealUseCase(mealRepo);

    final getArticles = GetArticlesUseCase(articleRepo);
    final getArticleDetail = GetArticleDetailUseCase(articleRepo);
    final getRelatedArticles = GetRelatedArticlesUseCase(articleRepo);
    final getArticleCategories = GetArticleCategoriesUseCase(articleRepo);
    final getActiveAnnouncements = GetActiveAnnouncementsUseCase(articleRepo);

    // 5. Presentation Providers
    final authProvider = AuthProvider(
      authRepo,
      accountDeletionRepository: accountDeletionRepo,
      checkAuthStatus: checkAuthStatus,
      loginWithEmail: loginWithEmail,
      loginWithGoogle: loginWithGoogle,
      registerUser: registerUser,
      sendPasswordReset: sendPasswordReset,
      logout: logoutUseCase,
      checkOnboardingStatus: checkOnboarding,
      completeOnboarding: completeOnboarding,
      deleteAccount: deleteAccount,
    );
    final profileProvider = ProfileProvider(
      profileRepo,
      getUserProfile: getUserProfile,
      updateUserProfile: updateUserProfile,
      uploadProfilePhoto: uploadProfilePhoto,
      deleteProfilePhoto: deleteProfilePhoto,
      updateAvatar: updateAvatar,
      saveBiodata: saveBiodata,
      deleteBiodata: deleteBiodata,
    );
    final dashboardProvider = DashboardProvider(
      dashboardRepo,
      getDailyDashboard: getDailyDashboard,
      getMealHistory: getMealHistory,
      getArticles: getArticles,
      getActiveAnnouncements: getActiveAnnouncements,
    );
    final scanFlowProvider = ScanFlowProvider(
      scanFood: scanFood,
      searchFoods: searchFoods,
      submitScannedMeal: submitScannedMeal,
    );
    final mealHistoryProvider = MealHistoryProvider(
      mealRepo,
      getMealHistory: getMealHistory,
      getMealDetail: getMealDetail,
      deleteMealRecord: deleteMealRecord,
    );
    final articleProvider = ArticleProvider(
      articleRepo,
      getArticles: getArticles,
      getArticleDetail: getArticleDetail,
      getRelatedArticles: getRelatedArticles,
      getCategories: getArticleCategories,
      getAnnouncements: getActiveAnnouncements,
    );

    // 6. Cross-feature reactive lifecycle hooks
    authProvider.onLogout = () {
      dashboardRepo.invalidateUserCache();
      dashboardProvider.clear();
      profileProvider.clear();
      scanFlowProvider.reset();
      mealHistoryProvider.clear();
      articleProvider.clear();
      foodRepo.invalidateCache();
      articleRepo.invalidateCache();
      core.mediaStorageGateway.clearUrlCache();
    };

    profileProvider.onProfileUpdated = () {
      dashboardRepo.invalidateUserCache();
      if (profileProvider.dailyTarget != null) {
        dashboardProvider.updateTargetFromBiodata(profileProvider.dailyTarget!);
      } else if (!profileProvider.hasProfile) {
        authProvider.clearProfileCompletion();
        dashboardProvider.handleBiodataDeleted();
      }
    };

    core.sessionStorage.onUnauthorized = () {
      authProvider.handleSessionExpired();
      navigatorKey.currentState?.pushNamedAndRemoveUntil(
        AppRoutes.login,
        (route) => false,
      );
    };

    return AppDependencies._(
      core: core,
      authRepository: authRepo,
      accountDeletionRepository: accountDeletionRepo,
      profileRepository: profileRepo,
      foodRepository: foodRepo,
      mealRepository: mealRepo,
      dashboardRepository: dashboardRepo,
      articleRepository: articleRepo,
      agentOrchestrator: orchestrator,
      authProvider: authProvider,
      profileProvider: profileProvider,
      dashboardProvider: dashboardProvider,
      scanFlowProvider: scanFlowProvider,
      mealHistoryProvider: mealHistoryProvider,
      articleProvider: articleProvider,
    );
  }

  /// Exposes ONLY abstractions & Presentation Providers to the widget tree.
  /// Concrete DataSources and Repositories are intentionally NOT exposed directly to UI.
  List<SingleChildWidget> toProviders() => [
    Provider<SessionStorage>.value(value: core.sessionStorage),
    Provider<MediaUrlResolver>.value(value: core.mediaStorageGateway),
    Provider<YoloDetector>.value(value: core.yoloDetector),
    Provider<AgentOrchestrator>.value(value: agentOrchestrator),
    ChangeNotifierProvider<AuthProvider>.value(value: authProvider),
    ChangeNotifierProvider<ProfileProvider>.value(value: profileProvider),
    ChangeNotifierProvider<DashboardProvider>.value(value: dashboardProvider),
    ChangeNotifierProvider<ScanFlowProvider>.value(value: scanFlowProvider),
    ChangeNotifierProvider<MealHistoryProvider>.value(
      value: mealHistoryProvider,
    ),
    ChangeNotifierProvider<ArticleProvider>.value(value: articleProvider),
  ];

  void dispose() {
    authProvider.dispose();
    profileProvider.dispose();
    dashboardProvider.dispose();
    scanFlowProvider.dispose();
    mealHistoryProvider.dispose();
    articleProvider.dispose();
    core.dispose();
  }
}
