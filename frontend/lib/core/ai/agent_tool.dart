import 'package:oopsieeats/core/ai/agent_contracts.dart';

/// Base abstraction for all modular AI tools in OopsieEats.
abstract class AgentTool<I extends ToolInput, O> {
  String get name;
  ToolPermission get permission;

  Future<ToolResult<O>> execute(I input);
}

/// Central registry for discovering and invoking registered AI tools.
class ToolRegistry {
  final Map<String, AgentTool<ToolInput, dynamic>> _tools = {};

  void register<I extends ToolInput, O>(AgentTool<I, O> tool) {
    _tools[tool.name] = tool as AgentTool<ToolInput, dynamic>;
  }

  AgentTool<ToolInput, dynamic>? get(String name) => _tools[name];

  bool hasTool(String name) => _tools.containsKey(name);

  List<String> get registeredToolNames =>
      List<String>.unmodifiable(_tools.keys);
}
