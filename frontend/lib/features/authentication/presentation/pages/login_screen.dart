import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:oopsieeats/core/app_icons.dart';
import 'package:oopsieeats/core/neo_tokens.dart';
import 'package:oopsieeats/core/routes.dart';
import 'package:oopsieeats/features/authentication/presentation/providers/auth_provider.dart';
import 'package:oopsieeats/features/authentication/presentation/widgets/forgot_password_modal.dart';
import 'package:oopsieeats/features/splash/presentation/widgets/neo_splash_badge.dart';
import 'package:oopsieeats/shared/neo/neo.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscurePassword = true;
  bool _isNavigating = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final auth = context.read<AuthProvider>();
      if (auth.lifecycleState == AuthLifecycleState.authenticated &&
          auth.isLoggedIn) {
        _routePostLogin(auth.currentUser);
      }
    });
  }

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _handleLogin() async {
    if (!_formKey.currentState!.validate()) return;

    final auth = context.read<AuthProvider>();
    final user = await auth.login(
      _emailController.text.trim(),
      _passwordController.text,
    );

    if (user != null && mounted) {
      _routePostLogin(user);
    }
  }

  Future<void> _handleGoogleLogin() async {
    final auth = context.read<AuthProvider>();
    final user = await auth.loginWithGoogle();

    if (user != null && mounted) {
      _routePostLogin(user);
    }
  }

  void _routePostLogin(dynamic user) {
    if (_isNavigating || !mounted) return;
    _isNavigating = true;

    final auth = context.read<AuthProvider>();
    final isComplete =
        user?.isProfileComplete == true || auth.isProfileComplete;
    final targetRoute = isComplete
        ? AppRoutes.dashboard
        : AppRoutes.completeProfile;

    Navigator.pushNamedAndRemoveUntil(context, targetRoute, (route) => false);
  }

  void _showForgotPasswordModal() {
    ForgotPasswordModal.show(
      context,
      initialEmail: _emailController.text.trim(),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();

    return Scaffold(
      backgroundColor: NeoTokens.warmBackground,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(
              horizontal: NeoTokens.space24,
              vertical: NeoTokens.space24,
            ),
            child: Form(
              key: _formKey,
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // Neo Hero Brand Logo Mark
                  const Center(child: OopsieEatsLogoMark(size: 96)),
                  const SizedBox(height: NeoTokens.space12),
                  const Text(
                    'OopsieEats',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 34,
                      fontWeight: FontWeight.w900,
                      color: NeoTokens.black,
                      letterSpacing: -1.0,
                    ),
                  ),
                  const SizedBox(height: NeoTokens.space8),
                  const Text(
                    'Kenali Makanan & Lacak Asupan Gizi Harian',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: NeoTokens.textMuted,
                      height: 1.3,
                    ),
                  ),
                  const SizedBox(height: NeoTokens.space28),

                  // Error Banner with smooth entrance/exit
                  AnimatedSwitcher(
                    duration: NeoMotion.getDuration(
                      context,
                      NeoMotion.durationShort,
                    ),
                    switchInCurve: NeoMotion.curveDecelerate,
                    switchOutCurve: NeoMotion.curveAccelerate,
                    transitionBuilder: (child, animation) {
                      return FadeTransition(
                        opacity: animation,
                        child: SizeTransition(
                          sizeFactor: animation,
                          alignment: Alignment.topCenter,
                          child: child,
                        ),
                      );
                    },
                    child:
                        (auth.errorMessage != null &&
                            auth.errorMessage!.isNotEmpty)
                        ? Padding(
                            key: ValueKey(auth.errorMessage),
                            padding: const EdgeInsets.only(
                              bottom: NeoTokens.space20,
                            ),
                            child: NeoCard(
                              backgroundColor: NeoTokens.coralRed,
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                                vertical: 12,
                              ),
                              shadowOffset: NeoTokens.shadowOffsetSmall,
                              child: Row(
                                children: [
                                  const Icon(
                                    AppIcons.error,
                                    color: NeoTokens.white,
                                    size: AppIcons.sizeToolbar,
                                  ),
                                  const SizedBox(width: NeoTokens.space12),
                                  Expanded(
                                    child: Text(
                                      auth.errorMessage!,
                                      style: const TextStyle(
                                        fontSize: 13,
                                        fontWeight: FontWeight.w800,
                                        color: NeoTokens.white,
                                        height: 1.3,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          )
                        : const SizedBox.shrink(
                            key: ValueKey('no_error_banner'),
                          ),
                  ),

                  // Standard Identity Login Card
                  _buildStandardLoginCard(auth),

                  // Registration CTA Card
                  Padding(
                    key: const ValueKey('registration_cta_card'),
                    padding: const EdgeInsets.only(top: NeoTokens.space24),
                    child: NeoCard(
                      backgroundColor: NeoTokens.surfaceMuted,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 12,
                      ),
                      shadowOffset: NeoTokens.shadowOffsetSmall,
                      onTap: () {
                        Navigator.pushNamed(context, AppRoutes.register);
                      },
                      child: const Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(
                            'Belum punya akun? ',
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                              color: NeoTokens.textMuted,
                            ),
                          ),
                          Text(
                            'Daftar Sekarang',
                            style: TextStyle(
                              fontSize: 14,
                              color: NeoTokens.black,
                              fontWeight: FontWeight.w900,
                              decoration: TextDecoration.underline,
                            ),
                          ),
                          SizedBox(width: 4),
                          Icon(
                            AppIcons.arrowForward,
                            size: AppIcons.sizeMedium,
                            color: NeoTokens.black,
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  /// Card displayed for standard identity login (Email/Password or Google).
  Widget _buildStandardLoginCard(AuthProvider auth) {
    return NeoCard(
      key: const Key('standard_login_card'),
      backgroundColor: NeoTokens.white,
      padding: const EdgeInsets.all(NeoTokens.space20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Text(
            'Masuk ke Akun',
            style: TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.w900,
              color: NeoTokens.black,
              letterSpacing: -0.5,
            ),
          ),
          const SizedBox(height: NeoTokens.space4),
          const Text(
            'Gunakan akun OopsieEats Anda untuk melanjutkan',
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w500,
              color: NeoTokens.textMuted,
            ),
          ),
          const SizedBox(height: NeoTokens.space20),

          // Email Field
          TextFormField(
            controller: _emailController,
            keyboardType: TextInputType.emailAddress,
            textInputAction: TextInputAction.next,
            decoration: InputDecoration(
              labelText: 'Email',
              hintText: 'nama@email.com',
              prefixIcon: const Icon(
                AppIcons.email,
                size: AppIcons.sizeControl,
              ),
              filled: true,
              fillColor: NeoTokens.canvas,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(NeoTokens.radiusMedium),
                borderSide: const BorderSide(
                  color: NeoTokens.black,
                  width: NeoTokens.borderWidth,
                ),
              ),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(NeoTokens.radiusMedium),
                borderSide: const BorderSide(
                  color: NeoTokens.black,
                  width: NeoTokens.borderWidth,
                ),
              ),
              focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(NeoTokens.radiusMedium),
                borderSide: const BorderSide(
                  color: NeoTokens.black,
                  width: NeoTokens.borderWidthThick,
                ),
              ),
            ),
            validator: (v) {
              final val = v?.trim() ?? '';
              if (val.isEmpty) return 'Email wajib diisi.';
              if (!val.contains('@') || !val.contains('.')) {
                return 'Format email tidak valid.';
              }
              return null;
            },
          ),
          const SizedBox(height: NeoTokens.space16),

          // Password Field
          TextFormField(
            controller: _passwordController,
            obscureText: _obscurePassword,
            textInputAction: TextInputAction.done,
            onFieldSubmitted: (_) => _handleLogin(),
            decoration: InputDecoration(
              labelText: 'Kata Sandi',
              hintText: 'Masukkan kata sandi',
              prefixIcon: const Icon(AppIcons.lock, size: AppIcons.sizeControl),
              suffixIcon: IconButton(
                icon: Icon(
                  _obscurePassword
                      ? AppIcons.visibilityOff
                      : AppIcons.visibility,
                  size: AppIcons.sizeControl,
                ),
                tooltip: _obscurePassword
                    ? 'Tampilkan kata sandi'
                    : 'Sembunyikan kata sandi',
                onPressed: () {
                  setState(() => _obscurePassword = !_obscurePassword);
                },
              ),
              filled: true,
              fillColor: NeoTokens.canvas,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(NeoTokens.radiusMedium),
                borderSide: const BorderSide(
                  color: NeoTokens.black,
                  width: NeoTokens.borderWidth,
                ),
              ),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(NeoTokens.radiusMedium),
                borderSide: const BorderSide(
                  color: NeoTokens.black,
                  width: NeoTokens.borderWidth,
                ),
              ),
              focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(NeoTokens.radiusMedium),
                borderSide: const BorderSide(
                  color: NeoTokens.black,
                  width: NeoTokens.borderWidthThick,
                ),
              ),
            ),
            validator: (v) {
              if (v == null || v.isEmpty) return 'Kata sandi wajib diisi.';
              return null;
            },
          ),
          const SizedBox(height: NeoTokens.space12),

          // Forgot Password
          Align(
            alignment: Alignment.centerRight,
            child: GestureDetector(
              key: const Key('forgot_password_link'),
              onTap: _showForgotPasswordModal,
              child: const Text(
                'Lupa Password?',
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w800,
                  color: NeoTokens.black,
                  decoration: TextDecoration.underline,
                ),
              ),
            ),
          ),
          const SizedBox(height: NeoTokens.space20),

          // Primary Submit Button
          NeoButton(
            text: 'Masuk',
            isLoading: auth.isEmailLoading,
            customBackgroundColor: NeoTokens.vividYellow,
            onPressed: auth.isLoading ? null : _handleLogin,
          ),
          const SizedBox(height: NeoTokens.space16),

          // Divider
          const Row(
            children: [
              Expanded(
                child: Divider(
                  color: NeoTokens.recess,
                  thickness: NeoTokens.borderWidthThin,
                ),
              ),
              Padding(
                padding: EdgeInsets.symmetric(horizontal: NeoTokens.space12),
                child: Text(
                  'ATAU',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w800,
                    color: NeoTokens.textMuted,
                    letterSpacing: 0.5,
                  ),
                ),
              ),
              Expanded(
                child: Divider(
                  color: NeoTokens.recess,
                  thickness: NeoTokens.borderWidthThin,
                ),
              ),
            ],
          ),
          const SizedBox(height: NeoTokens.space16),

          // Google Login Button
          NeoButton(
            text: 'Lanjutkan dengan Google',
            isLoading: auth.isGoogleLoading,
            prefixWidget: Image.asset(
              'assets/images/google_logo.png',
              width: AppIcons.sizeControl,
              height: AppIcons.sizeControl,
            ),
            variant: NeoButtonVariant.secondary,
            onPressed: auth.isLoading ? null : _handleGoogleLogin,
          ),
        ],
      ),
    );
  }
}
