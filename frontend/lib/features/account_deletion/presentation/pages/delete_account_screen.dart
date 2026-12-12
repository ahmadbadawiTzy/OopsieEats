import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:oopsieeats/core/app_icons.dart';
import 'package:oopsieeats/core/neo_tokens.dart';
import 'package:oopsieeats/core/routes.dart';
import 'package:oopsieeats/features/authentication/presentation/providers/auth_provider.dart';
import 'package:oopsieeats/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:oopsieeats/features/meal_history/presentation/providers/meal_history_provider.dart';
import 'package:oopsieeats/features/profile/presentation/providers/profile_provider.dart';
import 'package:oopsieeats/features/food_scanning/presentation/providers/scan_flow_provider.dart';
import 'package:oopsieeats/shared/neo/neo.dart';

/// Halaman konfirmasi penghapusan akun mandiri (Self-Service Account Deletion).
/// Menjelaskan konsekuensi permanen, daftar data yang dihapus, konfirmasi eksplisit,
/// dan menangani re-authentication jika sesi sudah lama.
class DeleteAccountScreen extends StatefulWidget {
  const DeleteAccountScreen({super.key});

  @override
  State<DeleteAccountScreen> createState() => _DeleteAccountScreenState();
}

class _DeleteAccountScreenState extends State<DeleteAccountScreen> {
  final TextEditingController _confirmController = TextEditingController();
  bool _understoodChecked = false;
  bool _isDeleting = false;

  bool get _canDelete =>
      _understoodChecked &&
      _confirmController.text.trim().toUpperCase() == 'HAPUS' &&
      !_isDeleting;

  @override
  void dispose() {
    _confirmController.dispose();
    super.dispose();
  }

  void _showLoadingDialog(String message) {
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (_) => PopScope(
        canPop: false,
        child: Dialog(
          backgroundColor: Colors.transparent,
          elevation: 0,
          child: Container(
            padding: const EdgeInsets.all(NeoTokens.space24),
            decoration: BoxDecoration(
              color: NeoTokens.paper,
              borderRadius: BorderRadius.circular(NeoTokens.radiusLarge),
              border: Border.all(
                color: NeoTokens.black,
                width: NeoTokens.borderWidth,
              ),
              boxShadow: const [
                BoxShadow(
                  color: NeoTokens.black,
                  offset: NeoTokens.shadowOffsetMedium,
                  blurRadius: 0,
                ),
              ],
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const SizedBox(
                  width: 36,
                  height: 36,
                  child: CircularProgressIndicator(
                    strokeWidth: 3.5,
                    valueColor: AlwaysStoppedAnimation<Color>(NeoTokens.black),
                  ),
                ),
                const SizedBox(height: NeoTokens.space16),
                Text(
                  message,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: NeoTokens.black,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<String?> _showReauthPasswordDialog() {
    final controller = TextEditingController();
    var obscure = true;
    return showDialog<String>(
      context: context,
      barrierDismissible: false,
      builder: (dialogCtx) => StatefulBuilder(
        builder: (ctx, setDialogState) => Dialog(
          backgroundColor: Colors.transparent,
          elevation: 0,
          child: Container(
            padding: const EdgeInsets.all(NeoTokens.space20),
            decoration: BoxDecoration(
              color: NeoTokens.paper,
              borderRadius: BorderRadius.circular(NeoTokens.radiusLarge),
              border: Border.all(
                color: NeoTokens.black,
                width: NeoTokens.borderWidth,
              ),
              boxShadow: const [
                BoxShadow(
                  color: NeoTokens.black,
                  offset: NeoTokens.shadowOffsetMedium,
                  blurRadius: 0,
                ),
              ],
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'Verifikasi Ulang Kata Sandi',
                  style: TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w900,
                    color: NeoTokens.black,
                  ),
                ),
                const SizedBox(height: 8),
                const Text(
                  'Demi keamanan, masukkan kata sandi akun Anda untuk mengonfirmasi penghapusan permanen.',
                  style: TextStyle(fontSize: 13, color: NeoTokens.textMuted),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: controller,
                  obscureText: obscure,
                  autofocus: true,
                  decoration: InputDecoration(
                    labelText: 'Kata Sandi',
                    border: const OutlineInputBorder(),
                    suffixIcon: IconButton(
                      icon: Icon(obscure ? AppIcons.visibility : AppIcons.visibilityOff),
                      onPressed: () => setDialogState(() => obscure = !obscure),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: NeoButton(
                        text: 'Batal',
                        variant: NeoButtonVariant.secondary,
                        onPressed: () => Navigator.of(dialogCtx).pop(null),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: NeoButton(
                        text: 'Konfirmasi',
                        variant: NeoButtonVariant.danger,
                        onPressed: () =>
                            Navigator.of(dialogCtx).pop(controller.text),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _executeDeletion() async {
    if (!_canDelete) return;

    setState(() => _isDeleting = true);
    final auth = context.read<AuthProvider>();
    final nav = Navigator.of(context);

    _showLoadingDialog('Menghapus akun dan seluruh data...');
    var success = await auth.deleteAccount();

    if (!mounted) return;

    if (!success && auth.errorCode == 'REQUIRES_RECENT_LOGIN') {
      Navigator.of(context, rootNavigator: true).pop();

      final isGoogleOnly = auth.hasGoogleProvider && !auth.hasPasswordProvider;
      if (isGoogleOnly) {
        _showLoadingDialog('Memverifikasi akun Google & menghapus data...');
        success = await auth.deleteAccount(useGoogleReauth: true);
        if (!mounted) return;
        Navigator.of(context, rootNavigator: true).pop();
      } else {
        final password = await _showReauthPasswordDialog();
        if (!mounted) return;
        if (password != null && password.isNotEmpty) {
          _showLoadingDialog('Memverifikasi sandi & menghapus akun...');
          success = await auth.deleteAccount(password: password);
          if (!mounted) return;
          Navigator.of(context, rootNavigator: true).pop();
        } else {
          setState(() => _isDeleting = false);
          return;
        }
      }
    } else {
      Navigator.of(context, rootNavigator: true).pop();
    }

    if (!mounted) return;
    setState(() => _isDeleting = false);

    if (success) {
      context.read<ProfileProvider>().clear();
      context.read<MealHistoryProvider>().clear();
      context.read<DashboardProvider>().clear();
      context.read<ScanFlowProvider>().reset();

      NeoSnackBars.success(context, 'Akun dan seluruh data Anda telah dihapus.');
      nav.pushNamedAndRemoveUntil(AppRoutes.login, (route) => false);
    } else if (auth.errorMessage != null) {
      NeoSnackBars.error(context, auth.errorMessage!);
    }
  }

  @override
  Widget build(BuildContext context) {
    const deletedItems = [
      'Akun autentikasi (Email / Google Sign-In & UID)',
      'Profil pengguna, biodata fisik, dan target nutrisi harian',
      'Foto profil tersimpan di cloud storage',
      'Seluruh riwayat pemindaian & pencatatan makanan beserta foto',
      'Sesi lokal dan cache pada perangkat ini',
    ];

    return Scaffold(
      backgroundColor: NeoTokens.warmBackground,
      appBar: AppBar(
        leading: NeoBackButton.leading(context),
        elevation: 0,
        backgroundColor: NeoTokens.warmBackground,
        title: const Text(
          'Hapus Akun & Data',
          style: TextStyle(
            fontWeight: FontWeight.w900,
            fontSize: 20,
            letterSpacing: -0.4,
            color: NeoTokens.ink,
          ),
        ),
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(1.5),
          child: Container(color: NeoTokens.ink, height: 1.5),
        ),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(NeoTokens.space16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            NeoCard(
              backgroundColor: NeoTokens.alert,
              padding: const EdgeInsets.all(NeoTokens.space16),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(
                    AppIcons.warning,
                    color: NeoTokens.foregroundFor(NeoTokens.alert),
                    size: AppIcons.sizeLarge,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      'PERINGATAN PERMANEN: Tindakan ini tidak dapat dibatalkan. Setelah akun dihapus, seluruh data Anda tidak dapat dipulihkan kembali.',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w800,
                        color: NeoTokens.foregroundFor(NeoTokens.alert),
                        height: 1.4,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: NeoTokens.space16),
            NeoCard(
              backgroundColor: NeoTokens.white,
              padding: const EdgeInsets.all(NeoTokens.space16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Data yang Akan Dihapus Permanen',
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w900,
                      color: NeoTokens.black,
                    ),
                  ),
                  const SizedBox(height: 10),
                  ...deletedItems.map(
                    (item) => Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Icon(
                            AppIcons.delete,
                            size: AppIcons.sizeSmall,
                            color: NeoTokens.alert,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              item,
                              style: const TextStyle(
                                fontSize: 13,
                                color: NeoTokens.black,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: NeoTokens.space16),
            NeoCard(
              backgroundColor: NeoTokens.white,
              padding: const EdgeInsets.all(NeoTokens.space16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Material(
                    color: Colors.transparent,
                    child: CheckboxListTile(
                      value: _understoodChecked,
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      activeColor: NeoTokens.alert,
                      onChanged: _isDeleting
                          ? null
                          : (val) => setState(() => _understoodChecked = val ?? false),
                      title: const Text(
                        'Saya memahami bahwa penghapusan akun bersifat permanen dan seluruh data saya akan dihapus.',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                          color: NeoTokens.black,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  const Text(
                    'Ketik "HAPUS" untuk mengonfirmasi:',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w800,
                      color: NeoTokens.black,
                    ),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: _confirmController,
                    enabled: !_isDeleting,
                    textCapitalization: TextCapitalization.characters,
                    onChanged: (_) => setState(() {}),
                    decoration: const InputDecoration(
                      hintText: 'Ketik HAPUS',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: NeoTokens.space20),
                  NeoButton(
                    text: 'Hapus Akun Secara Permanen',
                    variant: NeoButtonVariant.danger,
                    prefixIcon: AppIcons.deleteForever,
                    height: 48,
                    onPressed: _canDelete ? _executeDeletion : null,
                  ),
                  const SizedBox(height: NeoTokens.space12),
                  NeoButton(
                    text: 'Batal',
                    variant: NeoButtonVariant.secondary,
                    height: 44,
                    onPressed: _isDeleting ? null : () => Navigator.pop(context),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
