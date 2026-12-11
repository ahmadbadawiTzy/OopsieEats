import 'package:flutter/material.dart';
import 'package:oopsieeats/core/app_icons.dart';
import 'package:oopsieeats/core/neo_tokens.dart';
import 'package:oopsieeats/data/models/meal.dart';
import 'package:oopsieeats/shared/neo/neo_icon_button.dart';

/// Normalizes any [DateTime] to a local date-only value (year, month, day)
/// to avoid hour/minute/timezone drift during calendar comparisons.
DateTime normalizeLocalDate(DateTime dt) {
  final local = dt.isUtc ? dt.toLocal() : dt;
  return DateTime(local.year, local.month, local.day);
}

/// Defines calendar behavioral and visual presets for different app contexts.
enum NeoCalendarMode {
  /// Activity calendar for Dashboard & Meal History:
  /// - Defaults active date to local today when no initial date is provided.
  /// - Shows "Hari Ini" quick-jump button, category dots, and activity details.
  activity,

  /// Birth date selector for Biodata forms:
  /// - Never defaults to today when unset (remains unselected until user taps a day).
  /// - Strictly blocks future dates (> today).
  /// - Hides "Hari Ini" button and food activity details.
  birthDate,

  /// General date picker without activity details.
  general,
}

/// Lightweight, domain-agnostic activity item rendered inside [NeoCalendar].
class NeoCalendarActivityItem {
  final DateTime date;
  final String timeLabel;
  final String title;
  final String? categoryLabel;
  final double caloriesKcal;
  final String? portionSummary;
  final String? macroSummary;
  final Color categoryColor;
  final String sortKey;

  const NeoCalendarActivityItem({
    required this.date,
    required this.timeLabel,
    required this.title,
    this.categoryLabel,
    required this.caloriesKcal,
    this.portionSummary,
    this.macroSummary,
    this.categoryColor = NeoTokens.cobalt,
    this.sortKey = '',
  });

  /// Converts an actual [MealRecord] from Firestore/repository into a calendar detail item.
  factory NeoCalendarActivityItem.fromMealRecord(MealRecord meal) {
    final parsedDate =
        DateTime.tryParse(meal.consumedDate) ??
        DateTime.tryParse(meal.consumedAt) ??
        DateTime.now();
    final normDate = normalizeLocalDate(parsedDate);

    // Format local time HH.mm from consumedAt
    String timeLabel = '--.--';
    String sortKey = meal.consumedAt;
    final parsedAt = DateTime.tryParse(meal.consumedAt);
    if (parsedAt != null) {
      final localAt = parsedAt.isUtc ? parsedAt.toLocal() : parsedAt;
      final hh = localAt.hour.toString().padLeft(2, '0');
      final mm = localAt.minute.toString().padLeft(2, '0');
      timeLabel = '$hh.$mm';
      sortKey = '$hh:$mm:${localAt.second.toString().padLeft(2, '0')}';
    }

    // Category label & NeoTokens color mapping
    final lowerType = meal.mealType.toLowerCase().trim();
    final (String catLabel, Color catColor) = switch (lowerType) {
      'breakfast' || 'sarapan' => ('Sarapan', NeoTokens.tangerine),
      'lunch' || 'makan_siang' || 'makan siang' => ('Makan Siang', NeoTokens.cobalt),
      'dinner' || 'makan_malam' || 'makan malam' => ('Makan Malam', NeoTokens.lilac),
      'snack' || 'camilan' => ('Camilan', NeoTokens.lime),
      _ => (
        meal.mealType.isNotEmpty ? meal.mealType : 'Makan',
        NeoTokens.cobalt,
      ),
    };

    // Title from actual meal items
    final foodNames = meal.items
        .map((i) => i.foodName.trim())
        .where((n) => n.isNotEmpty)
        .toList();
    final title = foodNames.isEmpty
        ? catLabel
        : (foodNames.length <= 2
              ? foodNames.join(', ')
              : '${foodNames.take(2).join(', ')} +${foodNames.length - 2}');

    // Portion summary if available
    final totalGrams = meal.items.fold<double>(
      0,
      (sum, item) => sum + item.portionGrams,
    );
    final String? portionSummary = meal.items.isEmpty
        ? null
        : (totalGrams > 0
              ? '${meal.items.length} item · ${totalGrams.round()} g'
              : '${meal.items.length} item');

    final p = meal.totals.proteinG.round();
    final c = meal.totals.carbsG.round();
    final f = meal.totals.fatG.round();
    final macroSummary = 'P ${p}g · K ${c}g · L ${f}g';

    return NeoCalendarActivityItem(
      date: normDate,
      timeLabel: timeLabel,
      title: title,
      categoryLabel: catLabel,
      caloriesKcal: meal.totals.caloriesKcal,
      portionSummary: portionSummary,
      macroSummary: macroSummary,
      categoryColor: catColor,
      sortKey: sortKey,
    );
  }
}

/// Converts a map of [MealRecord] lists keyed by date into [NeoCalendarActivityItem] map.
Map<DateTime, List<NeoCalendarActivityItem>> mapMealsToCalendarActivities(
  Map<DateTime, List<MealRecord>> mealsByDate,
) {
  final result = <DateTime, List<NeoCalendarActivityItem>>{};
  for (final entry in mealsByDate.entries) {
    final norm = normalizeLocalDate(entry.key);
    final items = entry.value
        .map(NeoCalendarActivityItem.fromMealRecord)
        .toList()
      ..sort((a, b) => a.sortKey.compareTo(b.sortKey));
    result[norm] = items;
  }
  return result;
}

enum _CalendarViewMode { days, months, years }

/// Shared Neo-Brutalism Calendar Widget for OopsieEats.
///
/// Supports:
/// - Day, Month, and Year direct navigation with accurate leap-year & February handling.
/// - Distinct modes: [NeoCalendarMode.activity], [NeoCalendarMode.birthDate], [NeoCalendarMode.general].
/// - Zero stacked/overlapping highlights (single container per date state).
/// - Minimalist category activity dots and scrollable actual activity details below grid.
class NeoCalendar extends StatefulWidget {
  final NeoCalendarMode mode;
  final DateTime? initialSelectedDate;
  final DateTime? initialDisplayDate;
  final DateTime? firstDate;
  final DateTime? lastDate;
  final Set<DateTime> activeDates;
  final Map<DateTime, List<NeoCalendarActivityItem>> activitiesByDate;
  final Future<List<NeoCalendarActivityItem>> Function(DateTime date)?
      onLoadActivitiesForDate;
  final bool? showTodayButton;
  final bool? showActivityDetails;
  final ValueChanged<DateTime> onDateSelected;

  const NeoCalendar({
    super.key,
    this.mode = NeoCalendarMode.activity,
    this.initialSelectedDate,
    this.initialDisplayDate,
    this.firstDate,
    this.lastDate,
    this.activeDates = const {},
    this.activitiesByDate = const {},
    this.onLoadActivitiesForDate,
    this.showTodayButton,
    this.showActivityDetails,
    required this.onDateSelected,
  });

  @override
  State<NeoCalendar> createState() => _NeoCalendarState();
}

class _NeoCalendarState extends State<NeoCalendar> {
  static const List<String> _weekdayLabels = [
    'Sen',
    'Sel',
    'Rab',
    'Kam',
    'Jum',
    'Sab',
    'Min',
  ];

  static const List<String> _shortMonthLabels = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agu',
    'Sep',
    'Okt',
    'Nov',
    'Des',
  ];

  static const List<String> _fullMonthLabels = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];

  static String _formatThousandsId(int value) {
    final s = value.abs().toString();
    final buf = StringBuffer();
    for (var i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 == 0) {
        buf.write('.');
      }
      buf.write(s[i]);
    }
    return value < 0 ? '-$buf' : buf.toString();
  }

  static const int _yearsPerPage = 12;

  DateTime? _selectedDate;
  late DateTime _displayedMonth;
  late int _yearPageStart;
  _CalendarViewMode _viewMode = _CalendarViewMode.days;

  late Set<DateTime> _normalizedActiveDates;
  late Map<DateTime, List<NeoCalendarActivityItem>> _activitiesCache;
  bool _isLoadingActivities = false;
  int _activityLoadSeq = 0;

  DateTime get _today => normalizeLocalDate(DateTime.now());

  DateTime get _minDate {
    if (widget.firstDate != null) return normalizeLocalDate(widget.firstDate!);
    if (widget.mode == NeoCalendarMode.birthDate) {
      return DateTime(_today.year - 120, 1, 1);
    }
    return DateTime(2020, 1, 1);
  }

  DateTime get _maxDate {
    final today = _today;
    if (widget.mode == NeoCalendarMode.birthDate) {
      if (widget.lastDate != null) {
        final normLast = normalizeLocalDate(widget.lastDate!);
        return normLast.isAfter(today) ? today : normLast;
      }
      return today;
    }
    return normalizeLocalDate(
      widget.lastDate ?? today.add(const Duration(days: 365)),
    );
  }

  bool get _effectiveShowTodayButton =>
      widget.showTodayButton ?? (widget.mode == NeoCalendarMode.activity);

  bool get _effectiveShowActivityDetails =>
      widget.showActivityDetails ?? (widget.mode == NeoCalendarMode.activity);

  @override
  void initState() {
    super.initState();
    if (widget.mode == NeoCalendarMode.birthDate) {
      _selectedDate = widget.initialSelectedDate != null
          ? normalizeLocalDate(widget.initialSelectedDate!)
          : null;
      final displayRef = _selectedDate ??
          normalizeLocalDate(
            widget.initialDisplayDate ?? DateTime(_today.year - 25, _today.month, 1),
          );
      _displayedMonth = DateTime(displayRef.year, displayRef.month, 1);
    } else {
      _selectedDate = normalizeLocalDate(
        widget.initialSelectedDate ?? DateTime.now(),
      );
      final displayRef = widget.initialDisplayDate != null
          ? normalizeLocalDate(widget.initialDisplayDate!)
          : _selectedDate!;
      _displayedMonth = DateTime(displayRef.year, displayRef.month, 1);
    }

    _yearPageStart = _alignYearPageStart(_displayedMonth.year);
    _syncActivityData();

    if (_effectiveShowActivityDetails && _selectedDate != null) {
      _maybeLoadActivitiesFor(_selectedDate!);
    }
  }

  int _alignYearPageStart(int year) {
    final clamped = year.clamp(_minDate.year, _maxDate.year);
    final offset = (clamped - _minDate.year) % _yearsPerPage;
    return clamped - offset;
  }

  void _syncActivityData() {
    _activitiesCache = <DateTime, List<NeoCalendarActivityItem>>{};
    for (final entry in widget.activitiesByDate.entries) {
      final norm = normalizeLocalDate(entry.key);
      final sorted = List<NeoCalendarActivityItem>.from(entry.value)
        ..sort((a, b) => a.sortKey.compareTo(b.sortKey));
      _activitiesCache[norm] = sorted;
    }
    _normalizedActiveDates = {
      ...widget.activeDates.map(normalizeLocalDate),
      for (final entry in _activitiesCache.entries)
        if (entry.value.isNotEmpty) entry.key,
    };
  }

  @override
  void didUpdateWidget(covariant NeoCalendar oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.activeDates != oldWidget.activeDates ||
        widget.activitiesByDate != oldWidget.activitiesByDate) {
      _syncActivityData();
    }
    if (widget.initialSelectedDate != oldWidget.initialSelectedDate &&
        widget.initialSelectedDate != null) {
      _selectedDate = normalizeLocalDate(widget.initialSelectedDate!);
    }
  }

  Future<void> _maybeLoadActivitiesFor(DateTime date) async {
    final loader = widget.onLoadActivitiesForDate;
    if (loader == null) return;
    final norm = normalizeLocalDate(date);
    if (_activitiesCache.containsKey(norm)) return;

    final seq = ++_activityLoadSeq;
    if (mounted) {
      setState(() => _isLoadingActivities = true);
    }
    try {
      final loaded = await loader(norm);
      if (!mounted || seq != _activityLoadSeq) return;
      final sorted = List<NeoCalendarActivityItem>.from(loaded)
        ..sort((a, b) => a.sortKey.compareTo(b.sortKey));
      setState(() {
        _activitiesCache[norm] = sorted;
        if (sorted.isNotEmpty) {
          _normalizedActiveDates.add(norm);
        }
        _isLoadingActivities = false;
      });
    } catch (_) {
      if (!mounted || seq != _activityLoadSeq) return;
      setState(() => _isLoadingActivities = false);
    }
  }

  void _handlePrevNav() {
    if (_viewMode == _CalendarViewMode.days) {
      final prev = DateTime(_displayedMonth.year, _displayedMonth.month - 1, 1);
      final minMonth = DateTime(_minDate.year, _minDate.month, 1);
      if (prev.isBefore(minMonth)) return;
      setState(() => _displayedMonth = prev);
    } else if (_viewMode == _CalendarViewMode.months) {
      if (_displayedMonth.year <= _minDate.year) return;
      setState(() {
        _displayedMonth = DateTime(_displayedMonth.year - 1, _displayedMonth.month, 1);
      });
    } else {
      final nextStart = _yearPageStart - _yearsPerPage;
      if (_yearPageStart <= _minDate.year) return;
      setState(() {
        _yearPageStart = nextStart < _minDate.year ? _minDate.year : nextStart;
      });
    }
  }

  void _handleNextNav() {
    if (_viewMode == _CalendarViewMode.days) {
      final next = DateTime(_displayedMonth.year, _displayedMonth.month + 1, 1);
      final maxMonth = DateTime(_maxDate.year, _maxDate.month, 1);
      if (next.isAfter(maxMonth)) return;
      setState(() => _displayedMonth = next);
    } else if (_viewMode == _CalendarViewMode.months) {
      if (_displayedMonth.year >= _maxDate.year) return;
      setState(() {
        _displayedMonth = DateTime(_displayedMonth.year + 1, _displayedMonth.month, 1);
      });
    } else {
      final nextStart = _yearPageStart + _yearsPerPage;
      if (nextStart > _maxDate.year) return;
      setState(() => _yearPageStart = nextStart);
    }
  }

  bool get _canGoPrev {
    if (_viewMode == _CalendarViewMode.days) {
      return _displayedMonth.isAfter(DateTime(_minDate.year, _minDate.month, 1));
    }
    if (_viewMode == _CalendarViewMode.months) {
      return _displayedMonth.year > _minDate.year;
    }
    return _yearPageStart > _minDate.year;
  }

  bool get _canGoNext {
    if (_viewMode == _CalendarViewMode.days) {
      return _displayedMonth.isBefore(DateTime(_maxDate.year, _maxDate.month, 1));
    }
    if (_viewMode == _CalendarViewMode.months) {
      return _displayedMonth.year < _maxDate.year;
    }
    return _yearPageStart + _yearsPerPage <= _maxDate.year;
  }

  void _jumpToToday() {
    final today = _today;
    final clampedToday = today.isBefore(_minDate)
        ? _minDate
        : (today.isAfter(_maxDate) ? _maxDate : today);
    setState(() {
      _viewMode = _CalendarViewMode.days;
      _displayedMonth = DateTime(clampedToday.year, clampedToday.month, 1);
      _yearPageStart = _alignYearPageStart(clampedToday.year);
      _selectedDate = clampedToday;
    });
    widget.onDateSelected(clampedToday);
    if (_effectiveShowActivityDetails) {
      _maybeLoadActivitiesFor(clampedToday);
    }
  }

  void _selectDate(DateTime day) {
    final normalized = normalizeLocalDate(day);
    if (normalized.isBefore(_minDate) || normalized.isAfter(_maxDate)) return;
    setState(() {
      _selectedDate = normalized;
      if (normalized.year != _displayedMonth.year ||
          normalized.month != _displayedMonth.month) {
        _displayedMonth = DateTime(normalized.year, normalized.month, 1);
      }
    });
    widget.onDateSelected(normalized);
    if (_effectiveShowActivityDetails) {
      _maybeLoadActivitiesFor(normalized);
    }
  }

  void _selectMonth(int month) {
    final candidate = DateTime(_displayedMonth.year, month, 1);
    final minMonth = DateTime(_minDate.year, _minDate.month, 1);
    final maxMonth = DateTime(_maxDate.year, _maxDate.month, 1);
    if (candidate.isBefore(minMonth) || candidate.isAfter(maxMonth)) return;
    setState(() {
      _displayedMonth = candidate;
      _viewMode = _CalendarViewMode.days;
    });
  }

  void _selectYear(int year) {
    if (year < _minDate.year || year > _maxDate.year) return;
    var month = _displayedMonth.month;
    if (year == _minDate.year && month < _minDate.month) {
      month = _minDate.month;
    } else if (year == _maxDate.year && month > _maxDate.month) {
      month = _maxDate.month;
    }
    setState(() {
      _displayedMonth = DateTime(year, month, 1);
      _yearPageStart = _alignYearPageStart(year);
      _viewMode = _CalendarViewMode.days;
    });
  }

  List<DateTime> _buildCalendarDays() {
    final firstOfMonth = DateTime(_displayedMonth.year, _displayedMonth.month, 1);
    final leadingDays = firstOfMonth.weekday - DateTime.monday;
    final start = firstOfMonth.subtract(Duration(days: leadingDays));

    // Accurate days in month including leap-year February (29 days)
    final daysInMonth =
        DateTime(_displayedMonth.year, _displayedMonth.month + 1, 0).day;
    final totalCellsNeeded = leadingDays + daysInMonth;
    final rowCount = (totalCellsNeeded / 7).ceil();
    final totalCells = rowCount * 7;

    return List<DateTime>.generate(
      totalCells,
      (i) => DateTime(start.year, start.month, start.day + i),
    );
  }

  String _formatMonthName(DateTime dt) {
    return _fullMonthLabels[dt.month - 1];
  }

  @override
  Widget build(BuildContext context) {
    final today = _today;
    final isViewingToday =
        _selectedDate == today &&
        _displayedMonth.year == today.year &&
        _displayedMonth.month == today.month;

    final prevTooltip = switch (_viewMode) {
      _CalendarViewMode.days => 'Bulan sebelumnya',
      _CalendarViewMode.months => 'Tahun sebelumnya',
      _CalendarViewMode.years => 'Rentang tahun sebelumnya',
    };
    final nextTooltip = switch (_viewMode) {
      _CalendarViewMode.days => 'Bulan berikutnya',
      _CalendarViewMode.months => 'Tahun berikutnya',
      _CalendarViewMode.years => 'Rentang tahun berikutnya',
    };

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Main Calendar Card
        Container(
          padding: const EdgeInsets.all(NeoTokens.space14),
          decoration: BoxDecoration(
            color: NeoTokens.paper,
            borderRadius: BorderRadius.circular(NeoTokens.radiusMedium),
            border: Border.all(
              color: NeoTokens.ink,
              width: NeoTokens.borderWidth,
            ),
            boxShadow: const [
              BoxShadow(
                color: NeoTokens.ink,
                offset: NeoTokens.shadowOffsetMedium,
                blurRadius: 0,
              ),
            ],
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // 1. Calendar Header (Prev | Month Pill + Year Pill | Next)
              _buildHeader(prevTooltip: prevTooltip, nextTooltip: nextTooltip),

              // 2. Quick "Hari Ini" bar (Activity mode only)
              if (_effectiveShowTodayButton &&
                  _viewMode == _CalendarViewMode.days) ...[
                const SizedBox(height: NeoTokens.space10),
                _buildTodayAndLegendBar(isViewingToday: isViewingToday),
              ],

              const SizedBox(height: NeoTokens.space12),

              // 3. Body: Days Grid OR Month Selector OR Year Selector
              if (_viewMode == _CalendarViewMode.days)
                _buildDaysGrid(today)
              else if (_viewMode == _CalendarViewMode.months)
                _buildMonthSelector()
              else
                _buildYearSelector(),
            ],
          ),
        ),

        // 4. Activity Details Section below calendar (Activity mode only)
        if (_effectiveShowActivityDetails && _selectedDate != null) ...[
          const SizedBox(height: NeoTokens.space12),
          _buildActivityDetailSection(_selectedDate!),
        ],
      ],
    );
  }

  Widget _buildHeader({
    required String prevTooltip,
    required String nextTooltip,
  }) {
    final monthName = _formatMonthName(_displayedMonth);
    final yearText = '${_displayedMonth.year}';
    final yearRangeEnd = (_yearPageStart + _yearsPerPage - 1).clamp(
      _minDate.year,
      _maxDate.year,
    );

    return Row(
      children: [
        NeoIconButton(
          icon: AppIcons.chevronLeft,
          tooltip: prevTooltip,
          size: 36,
          iconSize: AppIcons.sizeToolbar,
          shadowOffset: const Offset(2, 2),
          onPressed: _canGoPrev ? _handlePrevNav : null,
        ),
        const SizedBox(width: 6),
        Expanded(
          child: _viewMode == _CalendarViewMode.years
              ? GestureDetector(
                  onTap: () => setState(() => _viewMode = _CalendarViewMode.days),
                  child: Container(
                    height: 36,
                    alignment: Alignment.center,
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                    decoration: BoxDecoration(
                      color: NeoTokens.vividYellow,
                      borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
                      border: Border.all(color: NeoTokens.ink, width: 1.5),
                    ),
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        '$_yearPageStart – $yearRangeEnd',
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w900,
                          color: NeoTokens.ink,
                        ),
                      ),
                    ),
                  ),
                )
              : Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Flexible(
                      flex: 3,
                      child: _buildHeaderSelectorPill(
                        key: const Key('neo_calendar_month_button'),
                        label: monthName,
                        isActive: _viewMode == _CalendarViewMode.months,
                        onTap: () {
                          setState(() {
                            _viewMode = _viewMode == _CalendarViewMode.months
                                ? _CalendarViewMode.days
                                : _CalendarViewMode.months;
                          });
                        },
                      ),
                    ),
                    const SizedBox(width: 6),
                    Flexible(
                      flex: 2,
                      child: _buildHeaderSelectorPill(
                        key: const Key('neo_calendar_year_button'),
                        label: yearText,
                        isActive: _viewMode == _CalendarViewMode.years,
                        onTap: () {
                          setState(() {
                            _yearPageStart =
                                _alignYearPageStart(_displayedMonth.year);
                            _viewMode = _CalendarViewMode.years;
                          });
                        },
                      ),
                    ),
                  ],
                ),
        ),
        const SizedBox(width: 6),
        NeoIconButton(
          icon: AppIcons.chevronRight,
          tooltip: nextTooltip,
          size: 36,
          iconSize: AppIcons.sizeToolbar,
          shadowOffset: const Offset(2, 2),
          onPressed: _canGoNext ? _handleNextNav : null,
        ),
      ],
    );
  }

  Widget _buildHeaderSelectorPill({
    required Key key,
    required String label,
    required bool isActive,
    required VoidCallback onTap,
  }) {
    return GestureDetector(
      key: key,
      onTap: onTap,
      child: Container(
        height: 36,
        padding: const EdgeInsets.symmetric(horizontal: 8),
        decoration: BoxDecoration(
          color: isActive ? NeoTokens.vividYellow : NeoTokens.canvas,
          borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
          border: Border.all(color: NeoTokens.ink, width: 1.5),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Flexible(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  label,
                  maxLines: 1,
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w900,
                    color: NeoTokens.ink,
                    letterSpacing: -0.2,
                  ),
                ),
              ),
            ),
            const SizedBox(width: 2),
            const Icon(
              AppIcons.arrowDropDown,
              size: AppIcons.sizeSmall,
              color: NeoTokens.ink,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildTodayAndLegendBar({required bool isViewingToday}) {
    return Wrap(
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 8,
      runSpacing: 6,
      children: [
        GestureDetector(
          onTap: _jumpToToday,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: BoxDecoration(
              color: isViewingToday ? NeoTokens.lime : NeoTokens.vividYellow,
              borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
              border: Border.all(color: NeoTokens.ink, width: 1.5),
              boxShadow: const [
                BoxShadow(
                  color: NeoTokens.ink,
                  offset: Offset(2, 2),
                  blurRadius: 0,
                ),
              ],
            ),
            child: const Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  AppIcons.calendarToday,
                  size: AppIcons.sizeMicro,
                  color: NeoTokens.ink,
                ),
                SizedBox(width: 5),
                Text(
                  'Hari Ini',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w900,
                    color: NeoTokens.ink,
                  ),
                ),
              ],
            ),
          ),
        ),
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 7,
              height: 7,
              decoration: const BoxDecoration(
                color: NeoTokens.cobalt,
                shape: BoxShape.circle,
              ),
            ),
            const SizedBox(width: 5),
            const Text(
              'Riwayat Makan',
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w700,
                color: NeoTokens.inkSecondary,
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildDaysGrid(DateTime today) {
    final days = _buildCalendarDays();
    final rowCount = days.length ~/ 7;

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        // Weekday Header (Sen - Min)
        Row(
          children: _weekdayLabels.map((label) {
            return Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    label,
                    textAlign: TextAlign.center,
                    maxLines: 1,
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w800,
                      color: NeoTokens.inkSecondary,
                    ),
                  ),
                ),
              ),
            );
          }).toList(),
        ),
        const SizedBox(height: 4),
        Container(height: 1.5, color: NeoTokens.ink),
        const SizedBox(height: 6),

        // 7-Column Calendar Grid
        for (var r = 0; r < rowCount; r++) ...[
          if (r > 0) const SizedBox(height: 4),
          Row(
            children: [
              for (var c = 0; c < 7; c++) ...[
                if (c > 0) const SizedBox(width: 4),
                Expanded(
                  child: _buildDayCell(day: days[r * 7 + c], today: today),
                ),
              ],
            ],
          ),
        ],
      ],
    );
  }

  Widget _buildMonthSelector() {
    final minMonth = DateTime(_minDate.year, _minDate.month, 1);
    final maxMonth = DateTime(_maxDate.year, _maxDate.month, 1);

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (var r = 0; r < 4; r++) ...[
          if (r > 0) const SizedBox(height: 8),
          Row(
            children: [
              for (var c = 0; c < 3; c++) ...[
                if (c > 0) const SizedBox(width: 8),
                Expanded(
                  child: Builder(
                    builder: (_) {
                      final monthNum = r * 3 + c + 1;
                      final candidate = DateTime(_displayedMonth.year, monthNum, 1);
                      final isDisabled =
                          candidate.isBefore(minMonth) || candidate.isAfter(maxMonth);
                      final isSelected = _displayedMonth.month == monthNum;

                      return GestureDetector(
                        onTap: isDisabled ? null : () => _selectMonth(monthNum),
                        child: Container(
                          height: 44,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: isDisabled
                                ? NeoTokens.recess.withValues(alpha: 0.45)
                                : (isSelected ? NeoTokens.lime : NeoTokens.canvas),
                            borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
                            border: Border.all(
                              color: isDisabled
                                  ? Colors.transparent
                                  : NeoTokens.ink,
                              width: isSelected ? 2.0 : 1.5,
                            ),
                            boxShadow: isSelected
                                ? const [
                                    BoxShadow(
                                      color: NeoTokens.ink,
                                      offset: Offset(2, 2),
                                      blurRadius: 0,
                                    ),
                                  ]
                                : null,
                          ),
                          child: Text(
                            _shortMonthLabels[monthNum - 1],
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: isSelected
                                  ? FontWeight.w900
                                  : FontWeight.w800,
                              color: isDisabled
                                  ? NeoTokens.inkMuted.withValues(alpha: 0.45)
                                  : NeoTokens.ink,
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
              ],
            ],
          ),
        ],
      ],
    );
  }

  Widget _buildYearSelector() {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (var r = 0; r < 4; r++) ...[
          if (r > 0) const SizedBox(height: 8),
          Row(
            children: [
              for (var c = 0; c < 3; c++) ...[
                if (c > 0) const SizedBox(width: 8),
                Expanded(
                  child: Builder(
                    builder: (_) {
                      final year = _yearPageStart + r * 3 + c;
                      final isDisabled =
                          year < _minDate.year || year > _maxDate.year;
                      final isSelected = _displayedMonth.year == year;

                      return GestureDetector(
                        onTap: isDisabled ? null : () => _selectYear(year),
                        child: Container(
                          height: 44,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: isDisabled
                                ? NeoTokens.recess.withValues(alpha: 0.45)
                                : (isSelected ? NeoTokens.lime : NeoTokens.canvas),
                            borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
                            border: Border.all(
                              color: isDisabled
                                  ? Colors.transparent
                                  : NeoTokens.ink,
                              width: isSelected ? 2.0 : 1.5,
                            ),
                            boxShadow: isSelected
                                ? const [
                                    BoxShadow(
                                      color: NeoTokens.ink,
                                      offset: Offset(2, 2),
                                      blurRadius: 0,
                                    ),
                                  ]
                                : null,
                          ),
                          child: Text(
                            '$year',
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: isSelected
                                  ? FontWeight.w900
                                  : FontWeight.w800,
                              color: isDisabled
                                  ? NeoTokens.inkMuted.withValues(alpha: 0.45)
                                  : NeoTokens.ink,
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
              ],
            ],
          ),
        ],
      ],
    );
  }

  Widget _buildDayCell({
    required DateTime day,
    required DateTime today,
  }) {
    final isCurrentMonth =
        day.year == _displayedMonth.year && day.month == _displayedMonth.month;
    final isToday = day == today;
    final isSelected = _selectedDate != null && day == _selectedDate;
    final isDisabled = day.isBefore(_minDate) || day.isAfter(_maxDate);

    // Collect distinct category indicator dots (max 3) in activity mode
    final dayItems = widget.mode == NeoCalendarMode.activity
        ? (_activitiesCache[day] ?? const <NeoCalendarActivityItem>[])
        : const <NeoCalendarActivityItem>[];
    final hasActivity =
        widget.mode == NeoCalendarMode.activity &&
        (dayItems.isNotEmpty || _normalizedActiveDates.contains(day));

    final List<Color> dotColors = [];
    if (hasActivity && !isDisabled) {
      if (dayItems.isNotEmpty) {
        for (final item in dayItems) {
          final resolvedColor = (isSelected && !isToday && item.categoryColor == NeoTokens.ink)
              ? NeoTokens.lime
              : item.categoryColor;
          if (!dotColors.contains(resolvedColor)) {
            dotColors.add(resolvedColor);
          }
          if (dotColors.length == 3) break;
        }
      } else {
        dotColors.add((isSelected && !isToday) ? NeoTokens.lime : NeoTokens.cobalt);
      }
    }

    // Distinct, non-overlapping visual states
    final Color bgColor;
    final Color textColor;
    final Color borderColor;
    final double borderWidth;
    final List<BoxShadow>? shadows;

    if (isDisabled) {
      bgColor = NeoTokens.recess.withValues(alpha: 0.45);
      textColor = NeoTokens.inkMuted.withValues(alpha: 0.45);
      borderColor = Colors.transparent;
      borderWidth = 1.0;
      shadows = null;
    } else if (isSelected && isToday) {
      bgColor = NeoTokens.lime;
      textColor = NeoTokens.ink;
      borderColor = NeoTokens.ink;
      borderWidth = 2.5;
      shadows = const [
        BoxShadow(
          color: NeoTokens.ink,
          offset: Offset(2, 2),
          blurRadius: 0,
        ),
      ];
    } else if (isSelected) {
      bgColor = NeoTokens.ink;
      textColor = NeoTokens.paper;
      borderColor = NeoTokens.ink;
      borderWidth = 2.0;
      shadows = const [
        BoxShadow(
          color: NeoTokens.ink,
          offset: Offset(2, 2),
          blurRadius: 0,
        ),
      ];
    } else if (isToday && widget.mode != NeoCalendarMode.birthDate) {
      bgColor = NeoTokens.vividYellow;
      textColor = NeoTokens.ink;
      borderColor = NeoTokens.ink;
      borderWidth = 2.0;
      shadows = null;
    } else if (!isCurrentMonth) {
      bgColor = NeoTokens.recess.withValues(alpha: 0.5);
      textColor = NeoTokens.inkMuted;
      borderColor = Colors.transparent;
      borderWidth = 1.0;
      shadows = null;
    } else {
      bgColor = NeoTokens.paper;
      textColor = NeoTokens.ink;
      borderColor = NeoTokens.ink.withValues(alpha: 0.18);
      borderWidth = 1.0;
      shadows = null;
    }

    return GestureDetector(
      onTap: isDisabled ? null : () => _selectDate(day),
      child: Container(
        height: 44,
        decoration: BoxDecoration(
          color: bgColor,
          borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
          border: Border.all(color: borderColor, width: borderWidth),
          boxShadow: shadows,
        ),
        padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 2),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Flexible(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  '${day.day}',
                  maxLines: 1,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: (isSelected || isToday)
                        ? FontWeight.w900
                        : FontWeight.w700,
                    color: textColor,
                    height: 1.1,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 3),
            SizedBox(
              height: 5,
              child: dotColors.isEmpty
                  ? const SizedBox.shrink()
                  : Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        for (var i = 0; i < dotColors.length; i++) ...[
                          if (i > 0) const SizedBox(width: 2),
                          Container(
                            width: 5,
                            height: 5,
                            decoration: BoxDecoration(
                              color: dotColors[i],
                              shape: BoxShape.circle,
                            ),
                          ),
                        ],
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildActivityDetailSection(DateTime selectedDate) {
    final norm = normalizeLocalDate(selectedDate);
    final items = _activitiesCache[norm] ?? const <NeoCalendarActivityItem>[];
    final dateTitle =
        '${norm.day} ${_fullMonthLabels[norm.month - 1]} ${norm.year}';
    final totalCalories = items.fold<double>(
      0,
      (sum, item) => sum + item.caloriesKcal,
    );
    final formattedTotalKcal = _formatThousandsId(totalCalories.round());

    return Container(
      key: const Key('neo_calendar_activity_section'),
      padding: const EdgeInsets.all(NeoTokens.space12),
      decoration: BoxDecoration(
        color: NeoTokens.paper,
        borderRadius: BorderRadius.circular(NeoTokens.radiusMedium),
        border: Border.all(color: NeoTokens.ink, width: NeoTokens.borderWidthThin),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Header + Summary
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            runSpacing: 4,
            children: [
              Text(
                'Catatan $dateTitle',
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w900,
                  color: NeoTokens.ink,
                ),
              ),
              if (items.isNotEmpty)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: NeoTokens.lime,
                    borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
                    border: Border.all(color: NeoTokens.ink, width: 1.2),
                  ),
                  child: Text(
                    '${items.length} catatan · $formattedTotalKcal kkal',
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w900,
                      color: NeoTokens.ink,
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: NeoTokens.space10),

          if (_isLoadingActivities)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 14),
              child: Center(
                child: SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(
                    strokeWidth: 2.5,
                    color: NeoTokens.ink,
                  ),
                ),
              ),
            )
          else if (items.isEmpty)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
              decoration: BoxDecoration(
                color: NeoTokens.canvas,
                borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
                border: Border.all(
                  color: NeoTokens.ink.withValues(alpha: 0.25),
                  width: 1,
                ),
              ),
              child: const Row(
                children: [
                  Icon(
                    AppIcons.restaurant,
                    size: AppIcons.sizeMedium,
                    color: NeoTokens.inkSecondary,
                  ),
                  SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Belum ada catatan makan',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w800,
                            color: NeoTokens.ink,
                          ),
                        ),
                        SizedBox(height: 2),
                        Text(
                          'Belum ada riwayat konsumsi makanan yang tercatat pada tanggal ini.',
                          style: TextStyle(
                            fontSize: 11,
                            color: NeoTokens.inkSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            )
          else
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 176),
              child: ListView.separated(
                shrinkWrap: true,
                itemCount: items.length,
                separatorBuilder: (_, __) => const SizedBox(height: 6),
                itemBuilder: (_, index) {
                  final item = items[index];
                  final kcalStr = _formatThousandsId(item.caloriesKcal.round());
                  return Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: NeoTokens.canvas,
                      borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
                      border: Border.all(color: NeoTokens.ink, width: 1.2),
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // Time column
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Icon(
                                  AppIcons.accessTime,
                                  size: AppIcons.sizeMicro,
                                  color: NeoTokens.inkSecondary,
                                ),
                                const SizedBox(width: 3),
                                Text(
                                  item.timeLabel,
                                  style: const TextStyle(
                                    fontFamily: 'monospace',
                                    fontSize: 11,
                                    fontWeight: FontWeight.w800,
                                    color: NeoTokens.ink,
                                  ),
                                ),
                              ],
                            ),
                            if (item.categoryLabel != null) ...[
                              const SizedBox(height: 4),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 5,
                                  vertical: 1.5,
                                ),
                                decoration: BoxDecoration(
                                  color: item.categoryColor,
                                  borderRadius: BorderRadius.circular(4),
                                  border: Border.all(
                                    color: NeoTokens.ink,
                                    width: 1,
                                  ),
                                ),
                                child: Text(
                                  item.categoryLabel!,
                                  style: TextStyle(
                                    fontSize: 9,
                                    fontWeight: FontWeight.w900,
                                    color: NeoTokens.foregroundFor(
                                      item.categoryColor,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                        const SizedBox(width: 10),
                        // Food name + portion/macros
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                item.title,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w800,
                                  color: NeoTokens.ink,
                                ),
                              ),
                              if (item.portionSummary != null ||
                                  item.macroSummary != null) ...[
                                const SizedBox(height: 2),
                                Text(
                                  [
                                    if (item.portionSummary != null)
                                      item.portionSummary!,
                                    if (item.macroSummary != null)
                                      item.macroSummary!,
                                  ].join(' · '),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w600,
                                    color: NeoTokens.inkSecondary,
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                        const SizedBox(width: 8),
                        // Calories
                        Text(
                          '$kcalStr kkal',
                          style: const TextStyle(
                            fontFamily: 'monospace',
                            fontSize: 12,
                            fontWeight: FontWeight.w900,
                            color: NeoTokens.ink,
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
            ),
        ],
      ),
    );
  }
}

/// Modal dialog wrapper for [NeoCalendar] matching OopsieEats Neo-Brutalism style.
class NeoCalendarModal extends StatefulWidget {
  final String title;
  final NeoCalendarMode mode;
  final DateTime? initialSelectedDate;
  final DateTime? initialDisplayDate;
  final DateTime? firstDate;
  final DateTime? lastDate;
  final Set<DateTime> activeDates;
  final Map<DateTime, List<NeoCalendarActivityItem>> activitiesByDate;
  final Future<List<NeoCalendarActivityItem>> Function(DateTime date)?
      onLoadActivitiesForDate;
  final String confirmText;
  final String cancelText;

  const NeoCalendarModal({
    super.key,
    this.title = 'Pilih Tanggal',
    this.mode = NeoCalendarMode.activity,
    this.initialSelectedDate,
    this.initialDisplayDate,
    this.firstDate,
    this.lastDate,
    this.activeDates = const {},
    this.activitiesByDate = const {},
    this.onLoadActivitiesForDate,
    this.confirmText = 'Pilih Tanggal',
    this.cancelText = 'Batal',
  });

  static Future<DateTime?> show(
    BuildContext context, {
    String title = 'Pilih Tanggal',
    NeoCalendarMode mode = NeoCalendarMode.activity,
    DateTime? initialSelectedDate,
    DateTime? initialDisplayDate,
    DateTime? firstDate,
    DateTime? lastDate,
    Set<DateTime> activeDates = const {},
    Map<DateTime, List<NeoCalendarActivityItem>> activitiesByDate = const {},
    Future<List<NeoCalendarActivityItem>> Function(DateTime date)?
        onLoadActivitiesForDate,
    String confirmText = 'Pilih Tanggal',
    String cancelText = 'Batal',
  }) {
    return showDialog<DateTime>(
      context: context,
      builder: (_) => NeoCalendarModal(
        title: title,
        mode: mode,
        initialSelectedDate: initialSelectedDate,
        initialDisplayDate: initialDisplayDate,
        firstDate: firstDate,
        lastDate: lastDate,
        activeDates: activeDates,
        activitiesByDate: activitiesByDate,
        onLoadActivitiesForDate: onLoadActivitiesForDate,
        confirmText: confirmText,
        cancelText: cancelText,
      ),
    );
  }

  @override
  State<NeoCalendarModal> createState() => _NeoCalendarModalState();
}

class _NeoCalendarModalState extends State<NeoCalendarModal> {
  DateTime? _pendingDate;

  @override
  void initState() {
    super.initState();
    if (widget.mode == NeoCalendarMode.birthDate) {
      _pendingDate = widget.initialSelectedDate != null
          ? normalizeLocalDate(widget.initialSelectedDate!)
          : null;
    } else {
      _pendingDate = normalizeLocalDate(
        widget.initialSelectedDate ?? DateTime.now(),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final canConfirm = _pendingDate != null;

    return Dialog(
      backgroundColor: Colors.transparent,
      elevation: 0,
      insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 20),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 440),
        child: Container(
          padding: const EdgeInsets.all(NeoTokens.space16),
          decoration: BoxDecoration(
            color: NeoTokens.canvas,
            borderRadius: BorderRadius.circular(NeoTokens.radiusLarge),
            border: Border.all(
              color: NeoTokens.ink,
              width: NeoTokens.borderWidth,
            ),
            boxShadow: const [
              BoxShadow(
                color: NeoTokens.ink,
                offset: NeoTokens.shadowOffsetLarge,
                blurRadius: 0,
              ),
            ],
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(7),
                    decoration: BoxDecoration(
                      color: NeoTokens.lime,
                      borderRadius: BorderRadius.circular(NeoTokens.radiusSmall),
                      border: Border.all(color: NeoTokens.ink, width: 1.5),
                    ),
                    child: const Icon(
                      AppIcons.calendarMonth,
                      size: AppIcons.sizeMedium,
                      color: NeoTokens.ink,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      widget.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w900,
                        color: NeoTokens.ink,
                      ),
                    ),
                  ),
                  IconButton(
                    icon: const Icon(AppIcons.close, color: NeoTokens.ink),
                    tooltip: 'Tutup kalender',
                    onPressed: () => Navigator.of(context).pop(null),
                  ),
                ],
              ),
              const SizedBox(height: NeoTokens.space12),
              Flexible(
                child: SingleChildScrollView(
                  child: NeoCalendar(
                    mode: widget.mode,
                    initialSelectedDate: _pendingDate,
                    initialDisplayDate: widget.initialDisplayDate,
                    firstDate: widget.firstDate,
                    lastDate: widget.lastDate,
                    activeDates: widget.activeDates,
                    activitiesByDate: widget.activitiesByDate,
                    onLoadActivitiesForDate: widget.onLoadActivitiesForDate,
                    onDateSelected: (date) {
                      setState(() {
                        _pendingDate = date;
                      });
                    },
                  ),
                ),
              ),
              const SizedBox(height: NeoTokens.space16),
              Row(
                children: [
                  Expanded(
                    child: GestureDetector(
                      onTap: () => Navigator.of(context).pop(null),
                      child: Container(
                        height: 44,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: NeoTokens.paper,
                          borderRadius: BorderRadius.circular(
                            NeoTokens.radiusSmall,
                          ),
                          border: Border.all(color: NeoTokens.ink, width: 2),
                        ),
                        child: Text(
                          widget.cancelText,
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w800,
                            color: NeoTokens.ink,
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: NeoTokens.space12),
                  Expanded(
                    child: GestureDetector(
                      onTap: canConfirm
                          ? () => Navigator.of(context).pop(_pendingDate)
                          : null,
                      child: Container(
                        height: 44,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: canConfirm
                              ? NeoTokens.lime
                              : NeoTokens.recess,
                          borderRadius: BorderRadius.circular(
                            NeoTokens.radiusSmall,
                          ),
                          border: Border.all(
                            color: canConfirm
                                ? NeoTokens.ink
                                : NeoTokens.inkMuted,
                            width: 2,
                          ),
                          boxShadow: canConfirm
                              ? const [
                                  BoxShadow(
                                    color: NeoTokens.ink,
                                    offset: Offset(2, 2),
                                    blurRadius: 0,
                                  ),
                                ]
                              : null,
                        ),
                        child: Text(
                          widget.confirmText,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w900,
                            color: canConfirm
                                ? NeoTokens.ink
                                : NeoTokens.inkMuted,
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
