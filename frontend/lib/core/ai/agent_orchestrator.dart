import 'package:oopsieeats/core/ai/agent_contracts.dart';
import 'package:oopsieeats/core/ai/agent_tool.dart';
import 'package:oopsieeats/core/ai/tools/deterministic_tools.dart';

/// Deterministic intent-to-tool router.
/// Resolves core tasks directly without invoking any cloud LLM.
class DeterministicIntentRouter {
  const DeterministicIntentRouter();

  String? resolveToolName(AgentIntent intent) {
    switch (intent) {
      case AgentIntent.foodRecognition:
        return FoodRecognitionTool.toolName;
      case AgentIntent.tkpiLookup:
        return TKPIQueryTool.toolName;
      case AgentIntent.nutritionCalculation:
        return NutritionLookupTool.toolName;
      case AgentIntent.foodHistory:
      case AgentIntent.mealRecommendation:
      case AgentIntent.generalNutritionQa:
        return null;
    }
  }
}

/// Lightweight, offline-first Hybrid AI Agent Orchestrator.
/// Uses direct tool execution for deterministic tasks (food scanning, TKPI
/// lookup, nutrition calculation) and respects permission boundaries.
class AgentOrchestrator {
  final ToolRegistry registry;
  final DeterministicIntentRouter router;

  const AgentOrchestrator({
    required this.registry,
    this.router = const DeterministicIntentRouter(),
  });

  Future<AgentResponse<T>> execute<I extends ToolInput, T>(
    AgentRequest<I> request,
  ) async {
    final sw = Stopwatch()..start();

    final validationError = request.input.validate();
    if (validationError != null) {
      sw.stop();
      return AgentResponse<T>(
        status: AgentExecutionStatus.invalidInput,
        error: AgentError(code: 'INVALID_INPUT', message: validationError),
        executedTools: const [],
        latencyMs: sw.elapsedMilliseconds,
      );
    }

    final toolName = router.resolveToolName(request.intent);
    if (toolName == null || !registry.hasTool(toolName)) {
      sw.stop();
      return AgentResponse<T>(
        status: AgentExecutionStatus.modelUnavailable,
        error: AgentError(
          code: 'TOOL_NOT_REGISTERED',
          message: 'Layanan untuk permintaan ini belum tersedia secara lokal.',
        ),
        executedTools: const [],
        latencyMs: sw.elapsedMilliseconds,
      );
    }

    final tool = registry.get(toolName)!;
    if (tool.permission == ToolPermission.optionalCloud &&
        !request.allowCloud) {
      sw.stop();
      return AgentResponse<T>(
        status: AgentExecutionStatus.modelUnavailable,
        error: const AgentError(
          code: 'CLOUD_DISABLED',
          message: 'Fitur AI cloud sedang nonaktif.',
        ),
        executedTools: const [],
        latencyMs: sw.elapsedMilliseconds,
      );
    }

    final result = await tool.execute(request.input);
    sw.stop();

    return AgentResponse<T>(
      status: result.status,
      data: result.data as T?,
      error: result.error,
      executedTools: [tool.name],
      latencyMs: sw.elapsedMilliseconds,
    );
  }
}
