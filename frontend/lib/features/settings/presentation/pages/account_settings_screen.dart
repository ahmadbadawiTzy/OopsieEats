import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:oopsieeats/core/app_icons.dart';
import 'package:oopsieeats/core/neo_tokens.dart';
import 'package:oopsieeats/core/routes.dart';
import 'package:oopsieeats/features/authentication/presentation/providers/auth_provider.dart';
import 'package:oopsieeats/features/profile/presentation/providers/profile_provider.dart';
import 'package:oopsieeats/shared/neo/neo.dart';

/// Halaman Pengaturan Akun (Profile -> Settings -> Account).
class AccountSettingsScreen extends StatelessWidget {
  const AccountSettingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final profile = context.watch<ProfileProvider>();
    final auth = context.watch<AuthProvider>();
    final user = profile.user ?? auth.currentUser;
    final email = user?.email ?? '-';
    final providerLabel = auth.hasGoogleProvider && !auth.hasPasswordProvider
        ? 'Google Sign-In'
        : (auth.hasGoogleProvider ? 'Email & Google' : 'Email & Kata Sandi');

    return Scaffold(
      backgroundColor: NeoTokens.warmBackground,
      appBar: AppBar(
        leading: NeoBackButton.leading(context),
        elevation: 0,
        backgroundColor: NeoTokens.warmBackground,
        title: const Text(
          'Pengaturan Akun',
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
            const NeoSectionHeader(
              title: 'Informasi Akun',
              accentColor: NeoTokens.skyBlue,
            ),
            const SizedBox(height: NeoTokens.space8),
            NeoCard(
              backgroundColor: NeoTokens.white,
              padding: const EdgeInsets.all(NeoTokens.space16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _infoRow('Email Terdaftar', email),
                  const Divider(color: NeoTokens.black, height: 20, thickness: 1),
                  _infoRow('Metode Masuk', providerLabel),
                ],
              ),
            ),
            const SizedBox(height: NeoTokens.space24),
            const NeoSectionHeader(
              title: 'Zona Berbahaya',
              accentColor: NeoTokens.alert,
            ),
            const SizedBox(height: NeoTokens.space8),
            NeoCard(
              backgroundColor: NeoTokens.white,
              padding: const EdgeInsets.all(NeoTokens.space16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: NeoTokens.alert,
                          borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
                          border: Border.all(color: NeoTokens.black, width: 1.5),
                        ),
                        child: Icon(
                          AppIcons.deleteForever,
                          color: NeoTokens.foregroundFor(NeoTokens.alert),
                          size: AppIcons.sizeMedium,
                        ),
                      ),
                      const SizedBox(width: 12),
                      const Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Hapus Akun Secara Mandiri',
                              style: TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w900,
                                color: NeoTokens.black,
                              ),
                            ),
                            SizedBox(height: 2),
                            Text(
                              'Hapus akun autentikasi beserta seluruh data pribadi secara permanen.',
                              style: TextStyle(
                                fontSize: 12,
                                color: NeoTokens.textMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: NeoTokens.space16),
                  NeoButton(
                    text: 'Lanjutkan ke Penghapusan Akun',
                    variant: NeoButtonVariant.danger,
                    prefixIcon: AppIcons.deleteForever,
                    height: 46,
                    onPressed: () {
                      Navigator.pushNamed(context, AppRoutes.deleteAccount);
                    },
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _infoRow(String label, String value) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: const TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w700,
            color: NeoTokens.textMuted,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          value,
          style: const TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w800,
            color: NeoTokens.black,
          ),
        ),
      ],
    );
  }
}
