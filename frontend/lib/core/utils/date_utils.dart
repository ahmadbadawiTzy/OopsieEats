/// Pure-Dart date normalization & formatting utilities used across Domain,
/// Data, and Presentation layers without Flutter or `intl` initialization coupling.
DateTime normalizeLocalDate(DateTime dt) {
  final local = dt.isUtc ? dt.toLocal() : dt;
  return DateTime(local.year, local.month, local.day);
}

String formatIsoDate(DateTime dt) {
  final norm = normalizeLocalDate(dt);
  final y = norm.year.toString().padLeft(4, '0');
  final m = norm.month.toString().padLeft(2, '0');
  final d = norm.day.toString().padLeft(2, '0');
  return '$y-$m-$d';
}

DateTime? parseIsoDate(String? raw) {
  if (raw == null || raw.trim().isEmpty) return null;
  final parsed = DateTime.tryParse(raw.trim());
  if (parsed == null) return null;
  return normalizeLocalDate(parsed);
}
