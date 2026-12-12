import 'package:flutter/material.dart';
import 'package:oopsieeats/app/router/app_router.dart';
import 'package:oopsieeats/core/config.dart';
import 'package:oopsieeats/core/theme.dart';

/// Root MaterialApp shell for OopsieEats.
class OopsieEatsApp extends StatelessWidget {
  const OopsieEatsApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: AppConfig.appName,
      debugShowCheckedModeBanner: false,
      themeMode: ThemeMode.light,
      navigatorKey: navigatorKey,
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      onGenerateRoute: (settings) =>
          AppRouter.onGenerateRoute(context, settings),
    );
  }
}
