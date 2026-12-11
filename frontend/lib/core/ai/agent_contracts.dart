/// Strongly-typed domain contracts for the OopsieEats Hybrid AI Agent.
/// Designed for deterministic-first, offline-capable execution with zero
/// dependency on external LLM frameworks.
enum AgentIntent {
  foodRecognition,
  nutritionCalculation,
  tkpiLookup,
  foodHistory,
  mealRecommendation,
  generalNutritionQa,
}

enum AgentExecutionStatus {
  success,
  partialResult,
  invalidInput,
  lowConfidence,
  toolFailure,
  modelUnavailable,
}

enum ToolPermission {
  localOnly,
  readUserData,
  optionalCloud,
}

class AgentError {
  final String code;
  final String message;
  final bool isRecoverable;

  const AgentError({
    required this.code,
    required this.message,
    this.isRecoverable = true,
  });

  @override
  String toString() => 'AgentError($code): $message';
}

/// Base contract for validated tool inputs.
abstract class ToolInput {
  const ToolInput();

  /// Returns an error message if validation fails, or `null` when valid.
  String? validate();
}

class ToolResult<T> {
  final AgentExecutionStatus status;
  final T? data;
  final AgentError? error;

  const ToolResult._({
    required this.status,
    this.data,
    this.error,
  });

  bool get isSuccess =>
      status == AgentExecutionStatus.success ||
      status == AgentExecutionStatus.partialResult ||
      status == AgentExecutionStatus.lowConfidence;

  factory ToolResult.success(T data) => ToolResult._(
    status: AgentExecutionStatus.success,
    data: data,
  );

  factory ToolResult.partial(T data, {AgentError? error}) => ToolResult._(
    status: AgentExecutionStatus.partialResult,
    data: data,
    error: error,
  );

  factory ToolResult.lowConfidence(T data) => ToolResult._(
    status: AgentExecutionStatus.lowConfidence,
    data: data,
  );

  factory ToolResult.failure({
    required AgentExecutionStatus status,
    required AgentError error,
  }) => ToolResult._(
    status: status,
    error: error,
  );
}

class AgentTask<I extends ToolInput> {
  final AgentIntent intent;
  final String toolName;
  final I input;

  const AgentTask({
    required this.intent,
    required this.toolName,
    required this.input,
  });
}

class AgentRequest<I extends ToolInput> {
  final AgentIntent intent;
  final I input;
  final bool allowCloud;

  const AgentRequest({
    required this.intent,
    required this.input,
    this.allowCloud = false,
  });
}

class AgentResponse<T> {
  final AgentExecutionStatus status;
  final T? data;
  final AgentError? error;
  final List<String> executedTools;
  final int latencyMs;

  const AgentResponse({
    required this.status,
    this.data,
    this.error,
    required this.executedTools,
    required this.latencyMs,
  });

  bool get isSuccess =>
      status == AgentExecutionStatus.success ||
      status == AgentExecutionStatus.partialResult ||
      status == AgentExecutionStatus.lowConfidence;
}
