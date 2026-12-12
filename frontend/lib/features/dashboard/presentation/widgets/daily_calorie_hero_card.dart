import 'dart:math';

import 'package:flutter/material.dart';
import 'package:oopsieeats/core/app_icons.dart';
import 'package:oopsieeats/core/neo_tokens.dart';
import 'package:oopsieeats/features/dashboard/domain/entities/dashboard_entities.dart';
import 'package:oopsieeats/shared/neo/neo_badge.dart';
import 'package:oopsieeats/shared/neo/neo_card.dart';
import 'package:oopsieeats/shared/neo/neo_progress_bar.dart';

/// Customer-First Daily Calorie Hero Card for OopsieEats.
/// Displays daily energy target, current intake, and remaining balance
/// with high-contrast Neo-Brutalist numbers, badges, and progress bar.
class DailyCalorieHeroCard extends StatelessWidget {
  final NutrientProgress progress;
  final bool isProfileIncomplete;
  final VoidCallback onCompleteProfile;

  const DailyCalorieHeroCard({
    super.key,
    required this.progress,
    this.isProfileIncomplete = false,
    required this.onCompleteProfile,
  });

  @override
  Widget build(BuildContext context) {
    if (isProfileIncomplete || progress.target <= 0) {
      return NeoCard(
        backgroundColor: NeoTokens.hazard,
        padding: const EdgeInsets.all(NeoTokens.space16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(
                    color: NeoTokens.ink,
                    borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
                  ),
                  child: const Icon(
                    AppIcons.warningAmber,
                    color: NeoTokens.hazard,
                    size: AppIcons.sizeControl,
                  ),
                ),
                const SizedBox(width: 10),
                const Text(
                  'TARGET BELUM DIATUR',
                  style: TextStyle(
                    fontFamily: 'monospace',
                    fontSize: 14,
                    fontWeight: FontWeight.w900,
                    color: NeoTokens.ink,
                    letterSpacing: -0.2,
                  ),
                ),
              ],
            ),
            const SizedBox(height: NeoTokens.space10),
            const Text(
              'Target kalori belum dapat dihitung secara akurat karena data fisik profil Anda belum lengkap. Lengkapi profil untuk mendapatkan rekomendasi gizi harian yang tepat.',
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: NeoTokens.ink,
                height: 1.4,
              ),
            ),
            const SizedBox(height: NeoTokens.space12),
            GestureDetector(
              onTap: onCompleteProfile,
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(vertical: 12),
                decoration: BoxDecoration(
                  color: NeoTokens.paper,
                  borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
                  border: Border.all(
                    color: NeoTokens.ink,
                    width: NeoTokens.borderWidth,
                  ),
                  boxShadow: const [
                    BoxShadow(
                      color: NeoTokens.ink,
                      offset: NeoTokens.shadowOffsetSmall,
                      blurRadius: NeoTokens.shadowBlurRadius,
                    ),
                  ],
                ),
                child: const Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(
                      AppIcons.personAddAlt,
                      size: AppIcons.sizeLarge,
                      color: NeoTokens.ink,
                    ),
                    SizedBox(width: 8),
                    Text(
                      'LENGKAPI PROFIL SEKARANG',
                      style: TextStyle(
                        fontFamily: 'monospace',
                        fontWeight: FontWeight.w900,
                        fontSize: 12,
                        color: NeoTokens.ink,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      );
    }

    final target = progress.target;
    final consumed = progress.consumed;
    final isOver = consumed > target;
    final remaining = max(0.0, target - consumed);
    final excess = max(0.0, consumed - target);
    final percentage = progress.percentage;

    // Status label and colors
    String statusLabel;
    Color statusBg;
    Color statusTextColor;
    if (consumed == 0) {
      statusLabel = 'BELUM MULAI';
      statusBg = NeoTokens.recess;
      statusTextColor = NeoTokens.ink;
    } else if (!isOver && percentage < 90) {
      statusLabel = 'SEDANG BERJALAN';
      statusBg = NeoTokens.lime;
      statusTextColor = NeoTokens.ink;
    } else if (!isOver && percentage >= 90) {
      statusLabel = 'TARGET TERCAPAI';
      statusBg = NeoTokens.lime;
      statusTextColor = NeoTokens.ink;
    } else {
      statusLabel = 'MELEBIHI TARGET';
      statusBg = NeoTokens.alert;
      statusTextColor = NeoTokens.paper;
    }

    final double visualFraction = target > 0
        ? min(1.0, consumed / target)
        : 0.0;

    return NeoCard(
      backgroundColor: NeoTokens.paper,
      borderWidth: NeoTokens.borderWidth,
      shadowOffset: NeoTokens.shadowOffsetMedium,
      padding: const EdgeInsets.all(NeoTokens.space16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Header: Title & Status Chip
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Expanded(
                child: Row(
                  children: [
                    Icon(
                      AppIcons.localFire,
                      color: NeoTokens.ink,
                      size: AppIcons.sizeControl,
                    ),
                    SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        'Ringkasan Hari Ini',
                        style: TextStyle(
                          fontWeight: FontWeight.w900,
                          fontSize: 16,
                          color: NeoTokens.ink,
                          letterSpacing: -0.3,
                        ),
                        overflow: TextOverflow.ellipsis,
                        maxLines: 1,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              NeoBadge(
                label: statusLabel,
                customBackgroundColor: statusBg,
                customTextColor: statusTextColor,
                fontSize: 10,
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              ),
            ],
          ),
          const SizedBox(height: NeoTokens.space16),

          // Primary Focal Metric (Sudah Masuk) + Supporting Target / Sisa Row
          Container(
            padding: const EdgeInsets.symmetric(
              horizontal: NeoTokens.space14,
              vertical: NeoTokens.space12,
            ),
            decoration: BoxDecoration(
              color: isOver
                  ? NeoTokens.alert.withValues(alpha: 0.08)
                  : NeoTokens.recess,
              borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
              border: Border.all(
                color: isOver ? NeoTokens.alert : NeoTokens.ink,
                width: NeoTokens.borderWidthThin,
              ),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                // Focal Consumed Calorie
                Expanded(
                  flex: 5,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'SUDAH MASUK',
                        style: TextStyle(
                          fontFamily: 'monospace',
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                          color: NeoTokens.inkMuted,
                          letterSpacing: 0.2,
                        ),
                      ),
                      const SizedBox(height: 2),
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerLeft,
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.baseline,
                          textBaseline: TextBaseline.alphabetic,
                          children: [
                            Text(
                              consumed.toStringAsFixed(0),
                              style: TextStyle(
                                fontFamily: 'monospace',
                                fontFeatures: const [
                                  FontFeature.tabularFigures(),
                                ],
                                fontSize: 34,
                                fontWeight: FontWeight.w900,
                                height: 1.0,
                                color: isOver ? NeoTokens.alert : NeoTokens.ink,
                                letterSpacing: -1.0,
                              ),
                            ),
                            const SizedBox(width: 4),
                            const Text(
                              'kkal',
                              style: TextStyle(
                                fontFamily: 'monospace',
                                fontSize: 12,
                                fontWeight: FontWeight.w800,
                                color: NeoTokens.inkSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                Container(
                  width: 1.5,
                  height: 44,
                  margin: const EdgeInsets.symmetric(horizontal: 10),
                  color: NeoTokens.ink.withValues(alpha: 0.16),
                ),
                // Supporting Stats: Target & Sisa/Kelebihan
                Expanded(
                  flex: 6,
                  child: Row(
                    children: [
                      Expanded(
                        child: _buildStatColumn(
                          label: 'TARGET HARIAN',
                          value: target.toStringAsFixed(0),
                          unit: 'kkal',
                          color: NeoTokens.ink,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _buildStatColumn(
                          label: isOver ? 'KELEBIHAN' : 'SISA TARGET',
                          value: isOver
                              ? '+${excess.toStringAsFixed(0)}'
                              : remaining.toStringAsFixed(0),
                          unit: 'kkal',
                          color: isOver
                              ? NeoTokens.alert
                              : NeoTokens.primaryGreen,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: NeoTokens.space14),

          // Brutalist Progress Bar
          NeoProgressBar(
            value: visualFraction,
            height: 14,
            fillColor: isOver ? NeoTokens.alert : NeoTokens.lime,
            backgroundColor: NeoTokens.recess,
            borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
          ),
          const SizedBox(height: NeoTokens.space10),

          // Progress Footer
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Text(
                  isOver
                      ? 'Konsumsi melampaui batas harian (+${excess.toStringAsFixed(0)} kkal)'
                      : 'Tersisa ${remaining.toStringAsFixed(0)} kkal untuk mencapai target',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: isOver ? NeoTokens.alert : NeoTokens.inkSecondary,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: isOver ? NeoTokens.alert : NeoTokens.lime,
                  borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
                  border: Border.all(
                    color: NeoTokens.ink,
                    width: NeoTokens.borderWidthThin,
                  ),
                ),
                child: Text(
                  '${percentage.toStringAsFixed(1)}%',
                  style: TextStyle(
                    fontFamily: 'monospace',
                    fontFeatures: const [FontFeature.tabularFigures()],
                    fontWeight: FontWeight.w900,
                    fontSize: 11,
                    color: isOver ? NeoTokens.paper : NeoTokens.ink,
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildStatColumn({
    required String label,
    required String value,
    required String unit,
    required Color color,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(
            fontFamily: 'monospace',
            fontSize: 9,
            fontWeight: FontWeight.w800,
            color: NeoTokens.inkMuted,
            letterSpacing: 0.1,
          ),
        ),
        const SizedBox(height: 3),
        FittedBox(
          fit: BoxFit.scaleDown,
          alignment: Alignment.centerLeft,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              Text(
                value,
                style: TextStyle(
                  fontFamily: 'monospace',
                  fontFeatures: const [FontFeature.tabularFigures()],
                  fontSize: 18,
                  fontWeight: FontWeight.w900,
                  color: color,
                  letterSpacing: -0.4,
                ),
              ),
              const SizedBox(width: 2),
              Text(
                unit,
                style: const TextStyle(
                  fontFamily: 'monospace',
                  fontSize: 10,
                  fontWeight: FontWeight.w700,
                  color: NeoTokens.inkSecondary,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
