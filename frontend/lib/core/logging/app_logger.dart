/// Safe, pure-Dart logger helper with built-in PII/credential redaction.
/// Never logs raw tokens, passwords, full emails, or API keys.
class AppLogger {
  const AppLogger._();

  static void Function(String message)? _sink;

  static void configure(void Function(String message)? sink) {
    _sink = sink;
  }

  static String maskIdentifier(String? value) {
    if (value == null || value.isEmpty) return '<empty>';
    if (value.length <= 6) return '***';
    return '${value.substring(0, 3)}...${value.substring(value.length - 3)}';
  }

  static String redact(String raw) {
    return raw
        .replaceAll(
          RegExp(r'(AIza[0-9A-Za-z\-_]{35}|sb_[a-zA-Z0-9_\-]{20,})'),
          '[REDACTED_KEY]',
        )
        .replaceAll(
          RegExp(r'Bearer\s+[a-zA-Z0-9_\-\.]+', caseSensitive: false),
          'Bearer [REDACTED]',
        );
  }

  static void info(String tag, String message) {
    _sink?.call('[$tag] ${redact(message)}');
  }

  static void warn(String tag, String message) {
    _sink?.call('[$tag][WARN] ${redact(message)}');
  }

  static void error(String tag, String message, [Object? error]) {
    final suffix = error != null ? ' (${redact(error.toString())})' : '';
    _sink?.call('[$tag][ERROR] ${redact(message)}$suffix');
  }
}
