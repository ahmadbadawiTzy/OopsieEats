import 'package:flutter/material.dart';

/// Central design tokens for the OopsieEats Neo-Brutalism Design System.
/// Follows mature Editorial Neo-Brutalist principles:
/// - Crisp, thick near-black borders (2.0px default)
/// - Hard offset shadows without blur (Offset(3, 3) default)
/// - Flat, high-contrast surfaces (Warm off-white, Lime, Hazard Yellow, Cobalt, Tangerine, Lilac)
/// - Expressive typography and tactile micro-interactions
class NeoTokens {
  NeoTokens._();

  // Backgrounds & Surfaces (Editorial Neo-Brutalism)
  static const Color canvas = Color(0xFFFBF9F4); // Warm editorial off-white
  static const Color paper = Color(0xFFFFFFFF); // Sterile white surface
  static const Color hud = Color(0xFF121212); // Deep dark HUD
  static const Color recess = Color(0xFFF0ECE1); // Recessed container
  static const Color surfaceDark = Color(0xFF1A1A1A); // Dark primary card
  static const Color surfaceDarkElevated = Color(0xFF242424); // Dark inputs/sheets
  static const Color inkOnDark = Color(0xFFF5F3EC); // Warm off-white text on dark
  static const Color inkMutedOnDark = Color(0xFFA8A69E); // Secondary text on dark
  static const Color barrierScrim = Color(0x8A000000); // Modal barrier scrim

  // Backward-compatible surface aliases
  static const Color warmBackground = canvas;
  static const Color darkBackground = hud;
  static const Color white = paper;
  static const Color surfaceMuted = recess;

  // Inks, Borders & Text
  static const Color ink = Color(
    0xFF111111,
  ); // Pitch black structural borders & text
  static const Color inkSecondary = Color(
    0xFF4A4A4A,
  ); // Sub-data and secondary copy
  static const Color inkMuted = Color(
    0xFF595959,
  ); // Telemetry microcopy and captions (WCAG AA 6.66:1 on canvas)

  // Backward-compatible ink aliases
  static const Color black = ink;
  static const Color textDark = ink;
  static const Color textMuted = inkSecondary;
  static const Color textLight = inkMuted;

  // High-Voltage Brand & Nutrition Accents
  static const Color lime = Color(
    0xFFCCFF00,
  ); // Acid Lime (Hero energy, triggers)
  static const Color hazard = Color(
    0xFFFFD600,
  ); // Hazard Yellow (Highlights, date chips)
  static const Color cobalt = Color(
    0xFF1D4ED8,
  ); // Deep Cobalt (Protein, CTA, profile)
  static const Color alert = Color(
    0xFFDC2626,
  ); // Alert Red (Danger, delete — WCAG AA 4.83:1 with white)
  static const Color tangerine = Color(
    0xFFFF6B00,
  ); // Industrial Tangerine (Carbs — pair with ink, 6.61:1)
  static const Color lilac = Color(0xFFC4B5FD); // Bio Lilac / Lavender (Fat)
  static const Color cyan = Color(0xFF06B6D4); // Cyan / Sky (Water, gallery)
  static const Color primaryGreen = Color(
    0xFF15803D,
  ); // Deep Forest Green (WCAG AA 5.02:1 with white)

  /// Returns an accessible foreground color (`ink` or `paper`) for any surface.
  /// Uses the exact WCAG 2.1 crossover luminance (~0.192) between `ink` and `paper`.
  static Color foregroundFor(Color background) =>
      background.computeLuminance() > 0.192 ? ink : paper;

  // Backward-compatible accent aliases
  static const Color acidLime = lime;
  static const Color electricLime = lime;
  static const Color mintGreen = lime;
  static const Color vividYellow = hazard;
  static const Color hazardYellow = hazard;
  static const Color electricBlue = cobalt;
  static const Color cobaltBlue = cobalt;
  static const Color skyBlue = cobalt;
  static const Color coralRed = alert;
  static const Color alertRed = alert;
  static const Color orangeCarb = tangerine;
  static const Color lavender = lilac;

  // Border & Shadow Specs (Refined Neo-Brutalist Hierarchy)
  static const double borderWidth = 2.0;
  static const double borderWidthThin = 1.5;
  static const double borderWidthThick = 2.8;

  static const Offset shadowOffset = Offset(3, 3);
  static const Offset shadowOffsetSmall = Offset(2, 2);
  static const Offset shadowOffsetMedium = Offset(4, 4);
  static const Offset shadowOffsetLarge = Offset(5, 5);
  static const Offset shadowOffsetPressed = Offset(1, 1);

  static const double shadowBlurRadius = 0.0;

  // Radii
  static const double radiusSharp = 0.0;
  static const double radiusSmall = 6.0;
  static const double radiusMedium = 10.0;
  static const double radiusLarge = 14.0;
  static const double radiusPill = 999.0;

  // BoxShadow Generators
  static List<BoxShadow> neoBoxShadow({
    Offset offset = shadowOffset,
    Color color = ink,
  }) => [BoxShadow(color: color, offset: offset, blurRadius: shadowBlurRadius)];

  static List<BoxShadow> neoBoxShadowSmall({Color color = ink}) =>
      neoBoxShadow(offset: shadowOffsetSmall, color: color);

  static List<BoxShadow> neoBoxShadowMedium({Color color = ink}) =>
      neoBoxShadow(offset: shadowOffsetMedium, color: color);

  static List<BoxShadow> neoBoxShadowLarge({Color color = ink}) =>
      neoBoxShadow(offset: shadowOffsetLarge, color: color);

  static List<BoxShadow> neoBoxShadowPressed({Color color = ink}) =>
      neoBoxShadow(offset: shadowOffsetPressed, color: color);

  // Border Generator
  static Border neoBorder({Color color = ink, double width = borderWidth}) =>
      Border.all(color: color, width: width);

  // Spacing System (8-point grid & half steps)
  static const double space2 = 2.0;
  static const double space4 = 4.0;
  static const double space6 = 6.0;
  static const double space8 = 8.0;
  static const double space10 = 10.0;
  static const double space12 = 12.0;
  static const double space14 = 14.0;
  static const double space16 = 16.0;
  static const double space20 = 20.0;
  static const double space24 = 24.0;
  static const double space28 = 28.0;
  static const double space32 = 32.0;
  static const double space40 = 40.0;
  static const double space48 = 48.0;
  static const double space56 = 56.0;
  static const double space64 = 64.0;

  // Responsive Breakpoints & Shell Dimensions
  static const double breakpointMobile = 768.0;
  static const double breakpointTablet = 900.0;
  static const double breakpointDesktop = 1200.0;
  static const double sidebarWidth = 260.0;
}

/// Central motion tokens and animation utilities for the OopsieEats Neo-Brutalism Design System.
/// Built according to standard animation principles:
/// - Crisp, responsive micro-interactions (fast tactile feedback for button presses)
/// - Predictable durations with distinct hierarchy (fast, short, medium, long)
/// - Asymmetric easing curves (deceleration for entrance, acceleration for exit)
/// - Strict accessibility compliance respecting system reduced-motion preferences
class NeoMotion {
  NeoMotion._();

  // Durations
  static const Duration durationInstant = Duration.zero;
  static const Duration durationFast = Duration(milliseconds: 90);
  static const Duration durationShort = Duration(milliseconds: 180);
  static const Duration durationMedium = Duration(milliseconds: 280);
  static const Duration durationLong = Duration(milliseconds: 450);

  // Curves
  static const Curve curveStandard = Curves.easeInOut;
  static const Curve curveDecelerate = Curves.easeOutCubic;
  static const Curve curveAccelerate = Curves.easeInCubic;
  static const Curve curveBounce = Curves.easeOutBack;
  static const Curve curveEmphasized = Curves.easeOutQuart;

  /// Check whether the user has requested to disable or reduce animations in OS settings.
  static bool isAnimationDisabled(BuildContext context) {
    return MediaQuery.maybeOf(context)?.disableAnimations ?? false;
  }

  /// Returns [baseDuration] if animations are enabled, or [Duration.zero] if the system
  /// has reduced-motion or disabled animations enabled.
  static Duration getDuration(BuildContext context, Duration baseDuration) {
    return isAnimationDisabled(context) ? Duration.zero : baseDuration;
  }
}

/// Centralized semantic typography scale for the OopsieEats Neo-Brutalism Design System.
/// Designed for strong editorial hierarchy, readability, and accessibility compliance.
class NeoTypography {
  NeoTypography._();

  static const TextStyle display = TextStyle(
    fontSize: 34,
    fontWeight: FontWeight.w800,
    height: 1.15,
    letterSpacing: -0.8,
  );

  static const TextStyle headline = TextStyle(
    fontSize: 24,
    fontWeight: FontWeight.w800,
    height: 1.2,
    letterSpacing: -0.5,
  );

  static const TextStyle title = TextStyle(
    fontSize: 18,
    fontWeight: FontWeight.w700,
    height: 1.3,
    letterSpacing: -0.25,
  );

  static const TextStyle titleSmall = TextStyle(
    fontSize: 16,
    fontWeight: FontWeight.w700,
    height: 1.3,
    letterSpacing: -0.15,
  );

  static const TextStyle body = TextStyle(
    fontSize: 14,
    fontWeight: FontWeight.w500,
    height: 1.45,
  );

  static const TextStyle bodyStrong = TextStyle(
    fontSize: 14,
    fontWeight: FontWeight.w700,
    height: 1.45,
  );

  static const TextStyle label = TextStyle(
    fontSize: 13,
    fontWeight: FontWeight.w700,
    height: 1.2,
    letterSpacing: -0.1,
  );

  static const TextStyle caption = TextStyle(
    fontSize: 12,
    fontWeight: FontWeight.w500,
    height: 1.3,
  );

  static TextTheme _buildTextTheme(Color primary, Color secondary) {
    return TextTheme(
      displaySmall: display.copyWith(color: primary),
      headlineMedium: headline.copyWith(color: primary),
      headlineSmall: headline.copyWith(fontSize: 20, color: primary),
      titleLarge: title.copyWith(color: primary),
      titleMedium: titleSmall.copyWith(color: primary),
      bodyLarge: body.copyWith(fontSize: 15, color: primary),
      bodyMedium: body.copyWith(color: primary),
      bodySmall: caption.copyWith(color: secondary),
      labelLarge: label.copyWith(fontSize: 14, color: primary),
      labelMedium: label.copyWith(color: primary),
      labelSmall: caption.copyWith(fontWeight: FontWeight.w700, color: secondary),
    );
  }

  static TextTheme get lightTextTheme =>
      _buildTextTheme(NeoTokens.ink, NeoTokens.inkSecondary);

  static TextTheme get darkTextTheme =>
      _buildTextTheme(NeoTokens.inkOnDark, NeoTokens.inkMutedOnDark);
}
